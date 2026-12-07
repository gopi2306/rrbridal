import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Document, ObjectId } from 'mongodb';
import { requireWriteDatabaseKey } from '../config/database-config';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { B2bStockService } from '../stock/b2b-stock.service';
import { ColourRef, ColourStockDoc, ColourStockService } from '../stock/colour-stock.service';
import {
  AdjustColourInventoryDto,
  CreateColourDto,
  ColourInventoryMovementsQueryDto,
  ColourInventoryQueryDto,
  ImportColourInventoryDto,
  RemoveColourInventoryDto,
  SetColourInventoryDto,
} from './access.dto';

const MAX_NEW_COLOURS_PER_IMPORT = 100;

type ColourEntry = {
  colourId: string;
  code: string;
  name: string;
  hexCode: string;
  qtyPieces: number;
  availableBundles: number;
  /** True once a stock row exists for this colour (it is colour tracked). */
  hasRow: boolean;
};

type ProductColourStock = {
  id: string;
  sku: string;
  name: string;
  bundlePieces: number;
  /** Real SKU stock at the configured store (ledger). */
  stockPieces: number;
  /** Sum of the colour pieces. */
  allocatedPieces: number;
  /** stockPieces - allocatedPieces; negative means over-allocated. */
  unallocatedPieces: number;
  tracked: boolean;
  colours: ColourEntry[];
};

@Injectable()
export class AdminColourInventoryService {
  constructor(
    private readonly registry: ConnectionRegistryService,
    private readonly stock: B2bStockService,
    private readonly colourStock: ColourStockService,
  ) {}

  async list(query: ColourInventoryQueryDto) {
    const databaseKey = requireWriteDatabaseKey(query.databaseKey);
    const db = await this.registry.database(databaseKey);
    const source = this.registry.source(databaseKey);

    // The screen lists the real inventory (products and their SKU stock); colours are mapped onto it.
    const and: Document[] = [{ isActive: { $ne: false }, sku: { $type: 'string', $ne: '' } }];
    const needle = query.search?.trim();
    if (needle) {
      const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      and.push({
        $or: ['sku', 'itemName', 'shortName', 'alias'].map((field) => ({
          [field]: { $regex: escaped, $options: 'i' },
        })),
      });
    }

    const colourFilter = query.colourId?.trim();
    if (colourFilter && !ObjectId.isValid(colourFilter)) throw new BadRequestException('Invalid colour id');
    const mapping = query.mapping ?? 'all';
    if (colourFilter) {
      and.push({ sku: { $in: await this.colourStock.trackedSkus(databaseKey, colourFilter) } });
    } else if (mapping !== 'all') {
      const tracked = await this.colourStock.trackedSkus(databaseKey);
      and.push({ sku: mapping === 'mapped' ? { $in: tracked } : { $nin: tracked } });
    }

    const collection = db.collection('products');
    if (query.stock === 'in_stock') {
      const all = await collection.find({ $and: and }).project({ sku: 1 }).toArray();
      const skus = [...new Set(all.map((product) => String(product.sku ?? '').trim()).filter(Boolean))];
      const ledger = await this.stock.availableBySku(databaseKey, skus, db);
      and.push({ sku: { $in: skus.filter((sku) => (ledger.get(sku) ?? 0) > 0) } });
    }

    const filter: Document = { $and: and };
    const total = await collection.countDocuments(filter);
    const products = await collection
      .find(filter)
      .project({ sku: 1, itemName: 1, shortName: 1, bundlePieces: 1, colourIds: 1 })
      .sort({ sku: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray();

    const [data, colourOptions] = await Promise.all([
      this.buildProducts(databaseKey, products),
      this.colourStock.allColours(db, databaseKey),
    ]);
    return {
      databaseKey: source.key,
      databaseLabel: source.label,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
      colourOptions,
      data,
    };
  }

  async getProduct(id: string, databaseKeyRaw: string) {
    const databaseKey = requireWriteDatabaseKey(databaseKeyRaw);
    const db = await this.registry.database(databaseKey);
    if (!ObjectId.isValid(id)) throw new BadRequestException('Invalid product id');
    const product = await db
      .collection('products')
      .findOne(
        { _id: new ObjectId(id) },
        { projection: { sku: 1, itemName: 1, shortName: 1, bundlePieces: 1, colourIds: 1 } },
      );
    if (!product) throw new NotFoundException('Product not found');
    const [entry] = await this.buildProducts(databaseKey, [product]);
    return { databaseKey, ...entry };
  }

  async createColour(dto: CreateColourDto, actor?: string) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);
    const result = await this.colourStock.createColour(
      db,
      databaseKey,
      { name: dto.name, code: dto.code, hexCode: dto.hexCode },
      actor,
    );
    return { databaseKey, ...result };
  }

  async removeColour(dto: RemoveColourInventoryDto, actor?: string) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);
    const product = await this.colourStock.loadProduct(db, dto.productId, databaseKey);
    if (!product.sku) throw new BadRequestException('Product has no SKU');

    let colourRef = product.colours.find((candidate) => candidate.colourId === dto.colourId);
    if (!colourRef) {
      const row = (await this.colourStock.rowsForSku(databaseKey, product.sku)).find(
        (candidate) => candidate.colourId === dto.colourId,
      );
      if (!row) throw new BadRequestException('Colour is not mapped to this product');
      colourRef = {
        colourId: row.colourId,
        code: row.colourCode,
        name: row.colourName,
        hexCode: row.hexCode,
      };
    }

    await this.colourStock.removeColour(db, databaseKey, product, colourRef, { actor });
    return this.getProduct(dto.productId, databaseKey);
  }

  async setProduct(id: string, dto: SetColourInventoryDto, actor?: string) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);
    const product = await this.colourStock.loadProduct(db, id, databaseKey);
    if (!product.sku) throw new BadRequestException('Product has no SKU');
    const result = await this.colourStock.setQuantities(
      databaseKey,
      product,
      dto.items.map((item) => ({ colourId: item.colourId, qtyPieces: item.qtyPieces })),
      { note: 'Manual edit', actor },
    );
    return { ...result, product: await this.getProduct(id, databaseKey) };
  }

  async adjust(dto: AdjustColourInventoryDto, actor?: string) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);
    const product = await this.colourStock.loadProduct(db, dto.productId, databaseKey);
    const colour = product.colours.find((candidate) => candidate.colourId === dto.colourId);
    if (!colour) throw new BadRequestException('Colour does not belong to this product');
    await this.colourStock.adjust(databaseKey, product, colour, dto.delta, {
      note: dto.note?.trim() || 'Manual adjustment',
      actor,
    });
    return this.getProduct(dto.productId, databaseKey);
  }

  async movements(query: ColourInventoryMovementsQueryDto) {
    const databaseKey = requireWriteDatabaseKey(query.databaseKey);
    const rows = await this.colourStock.movements(databaseKey, {
      sku: query.sku,
      colourId: query.colourId,
    });
    return {
      databaseKey,
      data: rows.map((row) => ({
        id: String(row._id),
        sku: row.sku,
        colourId: row.colourId,
        colourName: row.colourName,
        type: row.type,
        delta: row.delta,
        balanceAfter: row.balanceAfter ?? null,
        orderNo: row.orderNo ?? null,
        note: row.note ?? '',
        actor: row.actor ?? '',
        createdAt: row.createdAt,
      })),
    };
  }

  /** One row per SKU and colour, including colours at 0, so the file works as a fill-in template. */
  async export(databaseKeyRaw: string) {
    const databaseKey = requireWriteDatabaseKey(databaseKeyRaw);
    const db = await this.registry.database(databaseKey);
    const source = this.registry.source(databaseKey);
    const products = await db
      .collection('products')
      .find({ isActive: { $ne: false }, sku: { $type: 'string', $ne: '' } })
      .project({ sku: 1, itemName: 1, shortName: 1, bundlePieces: 1, colourIds: 1 })
      .sort({ sku: 1 })
      .toArray();

    const skus = products.map((product) => String(product.sku ?? '').trim()).filter(Boolean);
    const rows = await this.colourStock.rowsBySku(databaseKey, skus);
    const entriesByProduct = await this.colourEntries(db, products, rows);

    const data: Array<{ sku: string; name: string; pcsPerBundle: number; colour: string; quantity: number }> = [];
    for (const product of products) {
      const sku = String(product.sku ?? '').trim();
      if (!sku) continue;
      const base = {
        sku,
        name: String(product.itemName || product.shortName || '').trim(),
        pcsPerBundle: normalizeBundlePieces(product.bundlePieces),
      };
      const entries = entriesByProduct.get(String(product._id)) ?? [];
      // A SKU with no colours yet still gets a row, so the file works as a fill-in template.
      if (!entries.length) data.push({ ...base, colour: '', quantity: 0 });
      for (const entry of entries) data.push({ ...base, colour: entry.name, quantity: entry.qtyPieces });
    }
    return { databaseKey: source.key, databaseLabel: source.label, total: data.length, data };
  }

  async import(dto: ImportColourInventoryDto, actor?: string) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);

    // Later rows win for the same SKU + colour.
    const items = new Map<string, { sku: string; colour: string; quantity: number; pcsPerBundle?: number }>();
    const skipped: Array<{ sku: string; colour: string; reason: string }> = [];
    for (const item of dto.items) {
      const sku = String(item.sku ?? '').trim();
      const colour = String(item.colour ?? '').trim();
      if (!sku) continue;
      if (!colour) {
        skipped.push({ sku, colour, reason: 'Colour is required' });
        continue;
      }
      items.set(`${sku.toLowerCase()}\u0000${colour.toLowerCase()}`, {
        sku,
        colour,
        quantity: item.quantity,
        pcsPerBundle: item.pcsPerBundle,
      });
    }
    if (items.size === 0 && skipped.length === 0) throw new BadRequestException('No valid rows to import');

    const skus = [...new Set([...items.values()].map((item) => item.sku))];
    const products = await db
      .collection('products')
      .find({ sku: { $in: skus } })
      .project({ sku: 1, bundlePieces: 1, colourIds: 1 })
      .toArray();
    const productBySku = new Map(products.map((product) => [String(product.sku ?? '').trim().toLowerCase(), product]));
    // Any active colour can be mapped to a SKU, so rows are matched against the whole colour list.
    const allColours = await this.colourStock.allColours(db, databaseKey);
    const createdColours: string[] = [];
    const existing = await this.colourStock.rowsBySku(
      databaseKey,
      products.map((product) => String(product.sku ?? '').trim()),
    );

    type Group = { product: Document; entries: Array<{ colour: ColourRef; quantity: number; pcsPerBundle?: number }> };
    const groups = new Map<string, Group>();
    for (const item of items.values()) {
      const product = productBySku.get(item.sku.toLowerCase());
      if (!product) {
        skipped.push({ sku: item.sku, colour: item.colour, reason: 'SKU not found' });
        continue;
      }
      let colour = this.colourStock.matchColour(allColours, item.colour);
      if (!colour) {
        // A colour that does not exist yet is created in the B2B colour list and mapped.
        if (createdColours.length >= MAX_NEW_COLOURS_PER_IMPORT) {
          skipped.push({ sku: item.sku, colour: item.colour, reason: 'Too many new colours in one import' });
          continue;
        }
        try {
          const made = await this.colourStock.createColour(db, databaseKey, { name: item.colour }, actor);
          colour = made.colour;
          allColours.push(colour);
          if (made.created) createdColours.push(colour.name);
        } catch (error) {
          skipped.push({
            sku: item.sku,
            colour: item.colour,
            reason: error instanceof Error ? error.message : 'Could not create colour',
          });
          continue;
        }
      }
      const key = String(product._id);
      const group = groups.get(key) ?? { product, entries: [] };
      group.entries.push({ colour, quantity: item.quantity, pcsPerBundle: item.pcsPerBundle });
      groups.set(key, group);
    }

    const updated: Array<{ sku: string; colour: string; quantity: number; previous: number }> = [];
    const unchanged: Array<{ sku: string; colour: string; quantity: number }> = [];
    let bundleUpdated = 0;

    for (const group of groups.values()) {
      const sku = String(group.product.sku ?? '').trim();
      const colourRefs = allColours;
      const previousByColour = new Map((existing.get(sku) ?? []).map((row) => [row.colourId, row.qtyPieces]));
      const product = { id: String(group.product._id), sku, colours: colourRefs };

      for (const entry of group.entries) {
        try {
          const result = await this.colourStock.setQuantity(databaseKey, product, entry.colour, entry.quantity, {
            note: 'import',
            actor,
          });
          if (result === 'updated') {
            updated.push({
              sku,
              colour: entry.colour.name,
              quantity: entry.quantity,
              previous: previousByColour.get(entry.colour.colourId) ?? 0,
            });
          } else {
            unchanged.push({ sku, colour: entry.colour.name, quantity: entry.quantity });
          }
        } catch (error) {
          skipped.push({
            sku,
            colour: entry.colour.name,
            reason: error instanceof Error ? error.message : 'Could not update',
          });
        }
      }

      if (dto.replaceMissing) {
        const listed = new Set(group.entries.map((entry) => entry.colour.colourId));
        for (const row of existing.get(sku) ?? []) {
          if (listed.has(row.colourId) || row.qtyPieces === 0) continue;
          const colour = colourRefs.find((candidate) => candidate.colourId === row.colourId);
          if (!colour) continue;
          await this.colourStock.setQuantity(databaseKey, product, colour, 0, {
            note: 'import (replace all colours)',
            actor,
          });
          updated.push({ sku, colour: colour.name, quantity: 0, previous: row.qtyPieces });
        }
      }

      const pcs = group.entries.find((entry) => entry.pcsPerBundle != null)?.pcsPerBundle;
      if (pcs != null && pcs !== normalizeBundlePieces(group.product.bundlePieces)) {
        await db
          .collection('products')
          .updateOne({ _id: group.product._id }, { $set: { bundlePieces: normalizeBundlePieces(pcs), updatedAt: new Date() } });
        bundleUpdated += 1;
      }
    }

    return { databaseKey, updated, unchanged, skipped, bundleUpdated, createdColours };
  }

  // ---------------------------------------------------------------------------

  /**
   * Colours shown for each product: the ones already mapped to its stock, then the colours saved on
   * the product itself that have no stock yet (shown as "not set").
   */
  private async colourEntries(
    db: Awaited<ReturnType<ConnectionRegistryService['database']>>,
    products: Document[],
    rows: Map<string, ColourStockDoc[]>,
  ) {
    const own = await this.colourStock.coloursForProducts(db, products);
    const result = new Map<string, Array<Omit<ColourEntry, 'availableBundles'>>>();
    for (const product of products) {
      const sku = String(product.sku ?? '').trim();
      const entries: Array<Omit<ColourEntry, 'availableBundles'>> = (rows.get(sku) ?? []).map((row) => ({
        colourId: row.colourId,
        code: row.colourCode,
        name: row.colourName,
        hexCode: row.hexCode,
        qtyPieces: row.qtyPieces,
        hasRow: true,
      }));
      const seen = new Set(entries.map((entry) => entry.colourId));
      for (const colour of own.get(String(product._id)) ?? []) {
        if (seen.has(colour.colourId)) continue;
        entries.push({ ...colour, qtyPieces: 0, hasRow: false });
      }
      result.set(String(product._id), entries);
    }
    return result;
  }

  private async buildProducts(databaseKey: string, products: Document[]): Promise<ProductColourStock[]> {
    const db = await this.registry.database(databaseKey);
    const skus = products.map((product) => String(product.sku ?? '').trim()).filter(Boolean);
    const [rows, ledger] = await Promise.all([
      this.colourStock.rowsBySku(databaseKey, skus),
      this.stock.availableBySku(databaseKey, skus, db),
    ]);
    const colours = await this.colourEntries(db, products, rows);

    return products.map((product) => {
      const sku = String(product.sku ?? '').trim();
      const bundlePieces = normalizeBundlePieces(product.bundlePieces);
      const entries: ColourEntry[] = (colours.get(String(product._id)) ?? []).map((entry) => ({
        ...entry,
        availableBundles: bundlesFrom(entry.qtyPieces, bundlePieces),
      }));
      const stockPieces = Math.max(0, Math.round(ledger.get(sku) ?? 0));
      const allocatedPieces = entries.reduce((sum, entry) => sum + entry.qtyPieces, 0);
      return {
        id: String(product._id),
        sku,
        name: String(product.itemName ?? product.shortName ?? sku),
        bundlePieces,
        stockPieces,
        allocatedPieces,
        unallocatedPieces: stockPieces - allocatedPieces,
        tracked: entries.some((entry) => entry.hasRow),
        colours: entries,
      };
    });
  }
}

function normalizeBundlePieces(value: unknown) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(10_000, n);
}

function bundlesFrom(pieces: number, bundlePieces: number) {
  if (bundlePieces <= 1) return Math.max(0, Math.round(pieces));
  return Math.max(0, Math.floor(pieces / bundlePieces));
}
