import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Db, Document, ObjectId } from 'mongodb';
import { AppDatabaseService } from '../database/app-database.service';

export const COLOUR_STOCK_COLLECTION = 'b2b_colour_stock';
export const COLOUR_MOVEMENTS_COLLECTION = 'b2b_colour_stock_movements';
/** Colours created from the B2B colour inventory screen or import (the central list is untouched). */
export const B2B_COLOURS_COLLECTION = 'b2b_colours';
export const MAX_COLOUR_NAME = 60;

export type B2bColourDoc = {
  _id?: ObjectId;
  databaseKey: string;
  name: string;
  nameKey: string;
  code: string;
  hexCode: string;
  createdBy?: string;
  createdAt: Date;
};

/** A colour master (central `colours` collection) attached to a product. */
export type ColourRef = {
  colourId: string;
  code: string;
  name: string;
  hexCode: string;
};

export type ColourStockDoc = {
  _id?: ObjectId;
  databaseKey: string;
  productId: string;
  sku: string;
  colourId: string;
  colourCode: string;
  colourName: string;
  hexCode: string;
  /** Sellable pieces of this colour. */
  qtyPieces: number;
  createdAt: Date;
  updatedAt: Date;
};

export type ColourMovementType = 'adjustment' | 'order' | 'restock';

export type ColourMovementDoc = {
  _id?: ObjectId;
  /** Idempotency key for order movements; absent for manual adjustments. */
  eventKey?: string;
  databaseKey: string;
  sku: string;
  colourId: string;
  colourName: string;
  type: ColourMovementType;
  delta: number;
  balanceAfter?: number;
  orderNo?: string;
  note?: string;
  actor?: string;
  createdAt: Date;
};

/** A product reference carrying everything the service needs. */
export type ColourProduct = {
  id: string;
  sku: string;
  colours: ColourRef[];
};

export type ColourOrderLine = {
  sku: string;
  colourId?: string;
  colourName?: string;
  totalPieces: number;
};

export type ColourQuantityInput = { colourId: string; qtyPieces: number };

export type ApplyResult = 'updated' | 'unchanged';

export const MAX_COLOUR_PIECES = 10_000_000;

/**
 * Colour-wise inventory for B2B products, kept in its own collection in the B2B app database. It is
 * an allocation of a SKU's stock across the product's colours; the SKU ledger in the source database
 * stays the source of truth for the SKU total. A SKU with at least one row here is "colour tracked".
 */
@Injectable()
export class ColourStockService {
  private readonly logger = new Logger(ColourStockService.name);

  constructor(private readonly appDb: AppDatabaseService) {}

  // ---------------------------------------------------------------------------
  // Colour masters
  // ---------------------------------------------------------------------------

  /** Resolve the colours of many products with a single `colours` query. */
  async coloursForProducts(db: Db, products: Document[]): Promise<Map<string, ColourRef[]>> {
    const idsByProduct = new Map<string, string[]>();
    const all = new Set<string>();
    for (const product of products) {
      const ids = (Array.isArray(product.colourIds) ? product.colourIds : [])
        .map((value: unknown) => refString(value))
        .filter((id: string) => ObjectId.isValid(id));
      idsByProduct.set(String(product._id), ids);
      for (const id of ids) all.add(id);
    }

    const masters = all.size
      ? await db
          .collection('colours')
          .find({ _id: { $in: [...all].map((id) => new ObjectId(id)) } })
          .project({ code: 1, name: 1, hexCode: 1 })
          .toArray()
      : [];
    const byId = new Map<string, ColourRef>(
      masters.map((colour) => [
        String(colour._id),
        {
          colourId: String(colour._id),
          code: String(colour.code ?? '').trim(),
          name: String(colour.name ?? colour.code ?? '').trim(),
          hexCode: String(colour.hexCode ?? '').trim(),
        },
      ]),
    );

    const result = new Map<string, ColourRef[]>();
    for (const [productId, ids] of idsByProduct) {
      result.set(
        productId,
        ids.map((id) => byId.get(id)).filter((colour): colour is ColourRef => Boolean(colour)),
      );
    }
    return result;
  }

  /**
   * Every active colour master. Colour stock is mapped from the real SKU stock, so any colour of the
   * central colour list can be allocated to a SKU, not only the colours saved on the product.
   */
  async allColours(db: Db, databaseKey: string): Promise<ColourRef[]> {
    const [central, own] = await Promise.all([
      db
        .collection('colours')
        .find({ isActive: { $ne: false } })
        .project({ code: 1, name: 1, hexCode: 1 })
        .toArray(),
      this.colourMasters().find({ databaseKey }).toArray(),
    ]);
    const result = new Map<string, ColourRef>();
    const add = (colour: ColourRef) => {
      if (!colour.name) return;
      // A colour name is listed once; the central colour wins over a B2B-created one.
      const key = normalizeText(colour.name);
      if (!result.has(key)) result.set(key, colour);
    };
    for (const colour of central) {
      add({
        colourId: String(colour._id),
        code: String(colour.code ?? '').trim(),
        name: String(colour.name ?? colour.code ?? '').trim(),
        hexCode: String(colour.hexCode ?? '').trim(),
      });
    }
    for (const colour of own) {
      add({
        colourId: String(colour._id),
        code: colour.code,
        name: colour.name,
        hexCode: colour.hexCode,
      });
    }
    return [...result.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Create a colour in the B2B app database (the central colour list is not touched). Returns the
   * existing colour when one with the same name already exists.
   */
  async createColour(
    db: Db,
    databaseKey: string,
    input: { name: string; code?: string; hexCode?: string },
    actor?: string,
  ): Promise<{ colour: ColourRef; created: boolean }> {
    const name = String(input.name ?? '').trim().replace(/\s+/g, ' ');
    if (!name) throw new BadRequestException('Colour name is required');
    if (name.length > MAX_COLOUR_NAME) throw new BadRequestException('Colour name is too long');
    const hex = String(input.hexCode ?? '').trim();
    if (hex && !/^#[0-9a-fA-F]{6}$/.test(hex)) throw new BadRequestException('Colour must look like #aabbcc');
    const codeInput = String(input.code ?? '').trim().replace(/\s+/g, ' ');
    if (codeInput.length > 40) throw new BadRequestException('Colour code is too long');

    const existing = (await this.allColours(db, databaseKey)).find(
      (colour) => normalizeText(colour.name) === normalizeText(name),
    );
    if (existing) return { colour: existing, created: false };

    const now = new Date();
    const code =
      codeInput ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
    const doc = {
      databaseKey,
      name,
      nameKey: normalizeText(name),
      code,
      hexCode: hex.toLowerCase(),
      createdBy: actor,
      createdAt: now,
    };
    try {
      const inserted = await this.colourMasters().insertOne(doc as B2bColourDoc);
      return {
        colour: { colourId: String(inserted.insertedId), code: doc.code, name, hexCode: doc.hexCode },
        created: true,
      };
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const raced = await this.colourMasters().findOne({ databaseKey, nameKey: doc.nameKey });
      if (!raced) throw error;
      return {
        colour: { colourId: String(raced._id), code: raced.code, name: raced.name, hexCode: raced.hexCode },
        created: false,
      };
    }
  }

  /** Load a product with the colours it can be allocated to (all colours), or throw. */
  async loadProduct(db: Db, id: string, databaseKey: string): Promise<ColourProduct> {
    if (!ObjectId.isValid(id)) throw new BadRequestException('Invalid product id');
    const product = await db
      .collection('products')
      .findOne({ _id: new ObjectId(id) }, { projection: { sku: 1 } });
    if (!product) throw new BadRequestException('Product not found');
    return {
      id: String(product._id),
      sku: String(product.sku ?? '').trim(),
      colours: await this.allColours(db, databaseKey),
    };
  }

  /** Match a colour from a file or form against a product's colours by id, name or code. */
  matchColour(colours: ColourRef[], value: string): ColourRef | undefined {
    const needle = normalizeText(value);
    if (!needle) return undefined;
    return colours.find(
      (colour) =>
        colour.colourId === value.trim() ||
        normalizeText(colour.name) === needle ||
        normalizeText(colour.code) === needle,
    );
  }

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  /** Colour rows per SKU. SKUs with no rows are absent (they are not colour tracked). */
  async rowsBySku(databaseKey: string, skus: string[]): Promise<Map<string, ColourStockDoc[]>> {
    const result = new Map<string, ColourStockDoc[]>();
    const unique = [...new Set(skus.map((sku) => sku.trim()).filter(Boolean))];
    if (!unique.length) return result;
    const rows = await this.stock()
      .find({ databaseKey, sku: { $in: unique } })
      .sort({ colourName: 1 })
      .toArray();
    for (const row of rows) {
      const list = result.get(row.sku) ?? [];
      list.push(row);
      result.set(row.sku, list);
    }
    return result;
  }

  /** SKUs that have colour rows (optionally rows of one colour). */
  async trackedSkus(databaseKey: string, colourId?: string): Promise<string[]> {
    const filter: Document = { databaseKey };
    if (colourId) filter.colourId = colourId;
    return (await this.stock().distinct('sku', filter)) as string[];
  }

  async rowsForSku(databaseKey: string, sku: string): Promise<ColourStockDoc[]> {
    return (await this.rowsBySku(databaseKey, [sku])).get(sku) ?? [];
  }

  async movements(databaseKey: string, filter: { sku?: string; colourId?: string; limit?: number }) {
    const query: Document = { databaseKey };
    if (filter.sku?.trim()) query.sku = filter.sku.trim();
    if (filter.colourId?.trim()) query.colourId = filter.colourId.trim();
    const limit = Math.min(500, Math.max(1, Math.round(filter.limit ?? 100)));
    return this.movementLog().find(query).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  // ---------------------------------------------------------------------------
  // Manual changes (admin screen / import)
  // ---------------------------------------------------------------------------

  /** Set the pieces of one colour. Writes a movement for the difference. */
  async setQuantity(
    databaseKey: string,
    product: ColourProduct,
    colour: ColourRef,
    qtyPieces: number,
    meta: { note?: string; actor?: string } = {},
  ): Promise<ApplyResult> {
    const qty = normalizeQty(qtyPieces);
    if (!product.colours.some((candidate) => candidate.colourId === colour.colourId)) {
      throw new BadRequestException(`${colour.name} is not a colour of ${product.sku}`);
    }

    const now = new Date();
    const before = await this.stock().findOneAndUpdate(
      { databaseKey, sku: product.sku, colourId: colour.colourId },
      {
        $set: {
          productId: product.id,
          colourCode: colour.code,
          colourName: colour.name,
          hexCode: colour.hexCode,
          qtyPieces: qty,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true, returnDocument: 'before' },
    );

    const previous = before ? Number(before.qtyPieces) || 0 : 0;
    const delta = qty - previous;
    if (before && delta === 0) return 'unchanged';
    await this.logMovement({
      databaseKey,
      sku: product.sku,
      colourId: colour.colourId,
      colourName: colour.name,
      type: 'adjustment',
      delta,
      balanceAfter: qty,
      note: meta.note,
      actor: meta.actor,
    });
    return 'updated';
  }

  /** Set many colours of one product; optionally zero the colours that are not listed. */
  async setQuantities(
    databaseKey: string,
    product: ColourProduct,
    items: ColourQuantityInput[],
    options: { replaceMissing?: boolean; note?: string; actor?: string } = {},
  ) {
    const byColour = new Map<string, number>();
    for (const item of items) {
      if (!product.colours.some((colour) => colour.colourId === item.colourId)) {
        throw new BadRequestException(`Colour ${item.colourId} does not belong to ${product.sku}`);
      }
      byColour.set(item.colourId, normalizeQty(item.qtyPieces));
    }

    let updated = 0;
    let unchanged = 0;
    for (const colour of product.colours) {
      if (!byColour.has(colour.colourId)) continue;
      const result = await this.setQuantity(databaseKey, product, colour, byColour.get(colour.colourId)!, options);
      if (result === 'updated') updated += 1;
      else unchanged += 1;
    }

    if (options.replaceMissing) {
      const existing = await this.rowsForSku(databaseKey, product.sku);
      for (const row of existing) {
        if (byColour.has(row.colourId) || row.qtyPieces === 0) continue;
        const colour = product.colours.find((candidate) => candidate.colourId === row.colourId);
        if (!colour) continue;
        const result = await this.setQuantity(databaseKey, product, colour, 0, options);
        if (result === 'updated') updated += 1;
      }
    }
    return { updated, unchanged };
  }

  /**
   * Remove a colour mapping from a SKU: delete its colour-stock row (and log the zeroing) and drop
   * the colour id from the product document when present.
   */
  async removeColour(
    db: Db,
    databaseKey: string,
    product: ColourProduct,
    colour: ColourRef,
    meta: { actor?: string } = {},
  ) {
    const existing = await this.stock().findOne({
      databaseKey,
      sku: product.sku,
      colourId: colour.colourId,
    });
    if (existing) {
      const previous = Math.max(0, Math.round(Number(existing.qtyPieces) || 0));
      await this.stock().deleteOne({ _id: existing._id });
      if (previous > 0) {
        await this.logMovement({
          databaseKey,
          sku: product.sku,
          colourId: colour.colourId,
          colourName: colour.name,
          type: 'adjustment',
          delta: -previous,
          balanceAfter: 0,
          note: 'Removed colour mapping',
          actor: meta.actor,
        });
      }
    }

    if (ObjectId.isValid(product.id)) {
      const colourIds: Array<string | ObjectId> = [colour.colourId];
      if (ObjectId.isValid(colour.colourId)) colourIds.push(new ObjectId(colour.colourId));
      await db.collection('products').updateOne(
        { _id: new ObjectId(product.id) },
        {
          $pullAll: { colourIds } as Document,
          $set: { updatedAt: new Date() },
        },
      );
    }

    return { removed: Boolean(existing), previousPieces: existing ? Math.max(0, Math.round(Number(existing.qtyPieces) || 0)) : 0 };
  }

  /** Add (positive) or remove (negative) pieces of one colour. Never goes below zero. */
  async adjust(
    databaseKey: string,
    product: ColourProduct,
    colour: ColourRef,
    delta: number,
    meta: { note?: string; actor?: string } = {},
  ): Promise<ColourStockDoc> {
    const change = Math.round(Number(delta));
    if (!Number.isFinite(change) || change === 0) throw new BadRequestException('Adjustment must not be 0');
    if (Math.abs(change) > MAX_COLOUR_PIECES) throw new BadRequestException('Adjustment is too large');
    if (!product.colours.some((candidate) => candidate.colourId === colour.colourId)) {
      throw new BadRequestException(`${colour.name} is not a colour of ${product.sku}`);
    }

    const now = new Date();
    const filter: Document = { databaseKey, sku: product.sku, colourId: colour.colourId };
    if (change < 0) filter.qtyPieces = { $gte: -change };

    let after: ColourStockDoc | null;
    try {
      after = (await this.stock().findOneAndUpdate(
        filter,
        {
          $inc: { qtyPieces: change },
          $set: {
            productId: product.id,
            colourCode: colour.code,
            colourName: colour.name,
            hexCode: colour.hexCode,
            updatedAt: now,
          },
          $setOnInsert: { createdAt: now },
        },
        { upsert: change > 0, returnDocument: 'after' },
      )) as ColourStockDoc | null;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      after = null;
    }
    if (!after) {
      throw new BadRequestException(`Not enough ${colour.name} stock to remove ${-change} pieces`);
    }

    await this.logMovement({
      databaseKey,
      sku: product.sku,
      colourId: colour.colourId,
      colourName: colour.name,
      type: 'adjustment',
      delta: change,
      balanceAfter: after.qtyPieces,
      note: meta.note,
      actor: meta.actor,
    });
    return after;
  }

  // ---------------------------------------------------------------------------
  // Order flow
  // ---------------------------------------------------------------------------

  /** Take the ordered pieces out of each line's colour. Idempotent per order, SKU and colour. */
  async deductForOrder(databaseKey: string, orderNo: string, lines: ColourOrderLine[]) {
    for (const line of this.colourLines(lines)) {
      const colourId = line.colourId;
      const eventKey = orderEventKey('order', orderNo, databaseKey, line.sku, colourId);
      const inserted = await this.logMovement(
        {
          databaseKey,
          sku: line.sku,
          colourId,
          colourName: line.colourName ?? '',
          type: 'order',
          delta: -line.totalPieces,
          orderNo,
          note: `Order ${orderNo}`,
        },
        eventKey,
      );
      if (!inserted) continue;
      try {
        await this.applyDelta(databaseKey, line.sku, colourId, -line.totalPieces);
      } catch (error) {
        await this.movementLog().deleteOne({ eventKey });
        throw error;
      }
    }
  }

  /** Return a cancelled order's pieces to their colours. Idempotent; skips lines that were never deducted. */
  async restockForOrder(databaseKey: string, orderNo: string, lines: ColourOrderLine[]) {
    for (const line of this.colourLines(lines)) {
      const colourId = line.colourId;
      const deducted = await this.movementLog().findOne({
        eventKey: orderEventKey('order', orderNo, databaseKey, line.sku, colourId),
      });
      if (!deducted) continue;
      const pieces = Math.abs(Number(deducted.delta) || 0);
      const eventKey = orderEventKey('restock', orderNo, databaseKey, line.sku, colourId);
      const inserted = await this.logMovement(
        {
          databaseKey,
          sku: line.sku,
          colourId,
          colourName: line.colourName ?? deducted.colourName ?? '',
          type: 'restock',
          delta: pieces,
          orderNo,
          note: `Cancelled order ${orderNo}`,
        },
        eventKey,
      );
      if (!inserted) continue;
      try {
        await this.applyDelta(databaseKey, line.sku, colourId, pieces);
      } catch (error) {
        await this.movementLog().deleteOne({ eventKey });
        throw error;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  private stock() {
    return this.appDb.collection<ColourStockDoc>(COLOUR_STOCK_COLLECTION);
  }

  private colourMasters() {
    return this.appDb.collection<B2bColourDoc>(B2B_COLOURS_COLLECTION);
  }

  private movementLog() {
    return this.appDb.collection<ColourMovementDoc>(COLOUR_MOVEMENTS_COLLECTION);
  }

  /** Group order lines by SKU and colour, summing pieces. Lines without a colour are ignored. */
  private colourLines(lines: ColourOrderLine[]): Array<ColourOrderLine & { colourId: string }> {
    const grouped = new Map<string, ColourOrderLine & { colourId: string }>();
    for (const line of lines ?? []) {
      const colourId = String(line.colourId ?? '').trim();
      const sku = String(line.sku ?? '').trim();
      const pieces = Math.max(0, Math.round(Number(line.totalPieces) || 0));
      if (!colourId || !sku || pieces < 1) continue;
      const key = `${sku}\u0000${colourId}`;
      const existing = grouped.get(key);
      if (existing) existing.totalPieces += pieces;
      else grouped.set(key, { sku, colourId, colourName: line.colourName, totalPieces: pieces });
    }
    return [...grouped.values()];
  }

  /** Change a colour's pieces by `delta`, clamping at zero. */
  private async applyDelta(databaseKey: string, sku: string, colourId: string, delta: number) {
    const result = await this.stock().updateOne({ databaseKey, sku, colourId }, [
      {
        $set: {
          qtyPieces: { $max: [0, { $add: [{ $ifNull: ['$qtyPieces', 0] }, delta] }] },
          updatedAt: new Date(),
        },
      },
    ]);
    if (result.matchedCount === 0) {
      this.logger.warn(`No colour stock row for ${sku} / ${colourId} in ${databaseKey}; nothing to adjust`);
    }
  }

  /** Insert a movement. With an `eventKey` it is idempotent and returns false when already present. */
  private async logMovement(
    movement: Omit<ColourMovementDoc, '_id' | 'createdAt' | 'eventKey'>,
    eventKey?: string,
  ): Promise<boolean> {
    try {
      await this.movementLog().insertOne({
        ...movement,
        ...(eventKey ? { eventKey } : {}),
        createdAt: new Date(),
      } as ColourMovementDoc);
      return true;
    } catch (error) {
      if (eventKey && isDuplicateKey(error)) return false;
      throw error;
    }
  }
}

function orderEventKey(kind: 'order' | 'restock', orderNo: string, databaseKey: string, sku: string, colourId: string) {
  return `${kind}:${orderNo}:${databaseKey}:${sku}:${colourId}`;
}

export function normalizeQty(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0) throw new BadRequestException('Quantity must be 0 or more');
  if (n > MAX_COLOUR_PIECES) throw new BadRequestException('Quantity is too large');
  return n;
}

export function normalizeText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function refString(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && '$oid' in (value as object)) return String((value as { $oid: string }).$oid);
  return String(value);
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}
