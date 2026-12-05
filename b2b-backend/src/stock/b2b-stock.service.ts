import { Injectable, Logger } from '@nestjs/common';
import { Db, Document, ObjectId } from 'mongodb';
import { DatabaseSource, StockLocation } from '../config/database-config';
import { AppDatabaseService } from '../database/app-database.service';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { OrderDoc, OrderLine, StockSyncEntry } from '../order/order.types';
import { DEFAULT_BILL_NUMBER_PATTERN, formatBillNumber } from './bill-number';
import { ColourStockService } from './colour-stock.service';

const PRODUCTS = 'products';
const LEDGER = 'inventoryledgerentries';
const CUSTOMERS = 'customers';
const STORES = 'stores';
const STORE_INVOICES = 'store_invoices';
const POS_COUNTERS = 'store_pos_counters';
const NUMBER_CONFIGS = 'document_number_configs';
const LOCK_STALE_MS = 60_000;

/** Same ledger source types central-backend uses for POS bills. */
export const STORE_INVOICE_POSTED = 'StoreInvoicePosted';
export const STORE_INVOICE_DELETED = 'StoreInvoiceDeleted';

/** Device / counter identity used for bills created by the B2B storefront. */
export const B2B_BILL_DEVICE_ID = 'b2b-online';
const B2B_BILL_POS_COUNTER = '99';
const DEFAULT_B2B_BILL_SEQ_START = 900_001;

export type StockSyncResult = {
  /** True when every database in the order is now deducted (or restocked). */
  ok: boolean;
  /** True when another sync was already running, or the work was already done. */
  skipped: boolean;
  failed: string[];
};

type BillPosted = { invoiceNo: string; created: boolean };

/**
 * B2B stock is the real stock of the store configured as `stockLocation` for each database: the sum
 * of `qtyDelta` in that database's `inventoryledgerentries` for that location. Nothing is entered
 * for B2B; publishing a product only controls whether customers can see it.
 *
 * A paid B2B order is posted like a POS bill: one `store_invoices` document plus
 * `StoreInvoicePosted` ledger rows at the store. A cancelled order removes the bill and posts
 * `StoreInvoiceDeleted` rows, exactly as central-backend does for a deleted POS invoice.
 */
@Injectable()
export class B2bStockService {
  private readonly logger = new Logger(B2bStockService.name);

  constructor(
    private readonly registry: ConnectionRegistryService,
    private readonly appDb: AppDatabaseService,
    private readonly colourStock: ColourStockService,
  ) {}

  /** Ledger quantity (pieces) at one stock location per SKU; SKUs without rows are absent. */
  async ledgerPiecesBySku(db: Db, location: StockLocation, skus: string[]): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    if (!skus.length) return result;
    const rows = await db
      .collection(LEDGER)
      .aggregate<{ _id: string; quantity: number }>([
        { $match: { sku: { $in: skus } } },
        { $addFields: { normalizedLocation: { $ifNull: ['$locationKind', 'warehouse'] } } },
        { $match: this.locationMatch(location) },
        { $group: { _id: '$sku', quantity: { $sum: '$qtyDelta' } } },
      ])
      .toArray();
    for (const row of rows) result.set(row._id, Number(row.quantity) || 0);
    return result;
  }

  /** Sellable pieces per SKU: the real stock at the database's configured location, never below 0. */
  async availableBySku(databaseKey: string, skus: string[], db?: Db): Promise<Map<string, number>> {
    const source = this.registry.source(databaseKey);
    const database = db ?? (await this.registry.database(databaseKey));
    const ledger = await this.ledgerPiecesBySku(database, source.stockLocation, skus);
    return new Map(skus.map((sku) => [sku, Math.max(0, Math.round(ledger.get(sku) ?? 0))]));
  }

  /** Post a paid order as a bill + ledger rows in each respective database, and flag it on the order. */
  async deductForOrder(order: OrderDoc): Promise<StockSyncResult> {
    if (!order._id) throw new Error('Order has no id');
    const orderId = order._id;
    const locked = await this.acquireLock(orderId);
    if (!locked) return { ok: false, skipped: true, failed: [] };

    const set: Partial<OrderDoc> = {};
    try {
      if (locked.stockDeductedAt) return { ok: true, skipped: true, failed: [] };

      const sync: Record<string, StockSyncEntry> = { ...(locked.stockSync ?? {}) };
      const failed: string[] = [];
      for (const [databaseKey, lines] of this.groupByDatabase(locked.lines)) {
        if (sync[databaseKey]?.status === 'done') continue;
        try {
          await this.deductDatabase(locked, databaseKey, lines);
          sync[databaseKey] = { status: 'done', updatedAt: new Date() };
        } catch (error) {
          this.logger.error(`Stock deduction failed for ${locked.orderNo} in ${databaseKey}`, error as Error);
          sync[databaseKey] = { status: 'failed', error: errorMessage(error), updatedAt: new Date() };
          failed.push(databaseKey);
        }
      }
      set.stockSync = sync;
      if (failed.length === 0) set.stockDeductedAt = new Date();
      return { ok: failed.length === 0, skipped: false, failed };
    } finally {
      await this.releaseLock(orderId, set);
    }
  }

  /** Return a cancelled, previously deducted order to stock by reversing its bill. */
  async restockForOrder(order: OrderDoc): Promise<StockSyncResult> {
    if (!order._id) throw new Error('Order has no id');
    const orderId = order._id;
    const locked = await this.acquireLock(orderId);
    if (!locked) return { ok: false, skipped: true, failed: [] };

    const set: Partial<OrderDoc> = {};
    try {
      if (!locked.stockDeductedAt || locked.stockRestockedAt) return { ok: true, skipped: true, failed: [] };

      const failed: string[] = [];
      for (const [databaseKey, lines] of this.groupByDatabase(locked.lines)) {
        if (locked.stockSync?.[databaseKey]?.status !== 'done') continue;
        try {
          await this.restockDatabase(locked, databaseKey, lines);
        } catch (error) {
          this.logger.error(`Restock failed for ${locked.orderNo} in ${databaseKey}`, error as Error);
          failed.push(databaseKey);
        }
      }
      if (failed.length === 0) set.stockRestockedAt = new Date();
      return { ok: failed.length === 0, skipped: false, failed };
    } finally {
      await this.releaseLock(orderId, set);
    }
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  private locationMatch(location: StockLocation): Document {
    const code = new RegExp(`^${escapeRegExp(location.code)}$`, 'i');
    if (location.kind === 'store') return { normalizedLocation: 'store', storeId: code };
    return { normalizedLocation: location.kind, locationCode: code };
  }

  private orders() {
    return this.appDb.collection<OrderDoc>('orders');
  }

  private async acquireLock(orderId: ObjectId): Promise<OrderDoc | null> {
    const staleBefore = new Date(Date.now() - LOCK_STALE_MS);
    return this.orders().findOneAndUpdate(
      {
        _id: orderId,
        $or: [{ stockSyncStartedAt: { $exists: false } }, { stockSyncStartedAt: { $lt: staleBefore } }],
      },
      { $set: { stockSyncStartedAt: new Date() } },
      { returnDocument: 'after' },
    ) as Promise<OrderDoc | null>;
  }

  private async releaseLock(orderId: ObjectId, set: Partial<OrderDoc>) {
    await this.orders().updateOne(
      { _id: orderId },
      { $set: { ...set, updatedAt: new Date() }, $unset: { stockSyncStartedAt: '' } },
    );
  }

  private groupByDatabase(lines: OrderLine[]): Map<string, OrderLine[]> {
    const groups = new Map<string, OrderLine[]>();
    for (const line of lines ?? []) {
      const databaseKey = String(line.databaseKey ?? '').trim().toLowerCase();
      const sku = String(line.sku ?? '').trim();
      if (!databaseKey || !sku) continue;
      try {
        this.registry.source(databaseKey);
      } catch {
        this.logger.warn(`Skipping stock for ${sku}: unknown databaseKey '${databaseKey}'`);
        continue;
      }
      groups.set(databaseKey, [...(groups.get(databaseKey) ?? []), line]);
    }
    return groups;
  }

  /**
   * Pieces to post for each order line. Bundled lines are `quantity (bundles) × product.bundlePieces`;
   * piece-based lines (quotations use bundlePieces = 1) stay as quantity / totalPieces.
   */
  private async linesWithPostedPieces(db: Db, lines: OrderLine[]): Promise<Array<OrderLine & { postedPieces: number }>> {
    const ids = lines
      .map((line) => line.productId)
      .filter((id): id is string => Boolean(id) && ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    const products = ids.length
      ? await db.collection(PRODUCTS).find({ _id: { $in: ids } }).project({ sku: 1, bundlePieces: 1 }).toArray()
      : [];
    const byId = new Map(products.map((product) => [String(product._id), product]));
    const bySku = new Map(
      products.map((product) => [String(product.sku ?? '').trim().toLowerCase(), product]),
    );

    return lines.map((line) => {
      const product =
        (line.productId && byId.get(line.productId)) ||
        bySku.get(String(line.sku ?? '').trim().toLowerCase());
      const productBundle = normalizeBundlePieces(product?.bundlePieces);
      const lineBundle = normalizeBundlePieces(line.bundlePieces);
      const units = Math.max(0, Math.round(Number(line.quantity) || 0));
      const storedPieces = Math.max(0, Math.round(Number(line.totalPieces) || 0));

      // Storefront orders keep the product's pcs/bundle. Quotation checkouts force bundlePieces = 1
      // and store quantity already in pieces — do not multiply those again.
      const bundledOrder = lineBundle > 1 || (productBundle > 1 && lineBundle === productBundle);
      const postedPieces = bundledOrder
        ? units * productBundle
        : storedPieces > 0
          ? storedPieces
          : units;

      if (storedPieces > 0 && storedPieces !== postedPieces) {
        this.logger.warn(
          `Posting ${postedPieces} pcs for ${line.sku} (order had totalPieces=${storedPieces}, ` +
            `${units} units × ${productBundle} pcs/bundle)`,
        );
      }

      return {
        ...line,
        bundlePieces: bundledOrder ? productBundle : lineBundle,
        totalPieces: postedPieces,
        postedPieces,
      };
    });
  }

  private piecesBySku(lines: Array<OrderLine & { postedPieces: number }>): Map<string, number> {
    const bySku = new Map<string, number>();
    for (const line of lines) {
      const pieces = Math.max(0, Math.round(Number(line.postedPieces) || 0));
      if (pieces < 1) continue;
      const sku = String(line.sku).trim();
      bySku.set(sku, (bySku.get(sku) ?? 0) + pieces);
    }
    return bySku;
  }

  /** The store a database's B2B stock and bills belong to (`stockLocation` must be a store). */
  private async resolveStore(db: Db, source: DatabaseSource): Promise<string> {
    if (source.stockLocation.kind !== 'store') {
      throw new Error(
        `stockLocation of database '${source.key}' must be a store ({"kind":"store","code":"<store code>"}) to post B2B bills`,
      );
    }
    const store = await db
      .collection(STORES)
      .findOne({ code: new RegExp(`^${escapeRegExp(source.stockLocation.code)}$`, 'i') }, { projection: { code: 1 } });
    if (!store) {
      throw new Error(`Store '${source.stockLocation.code}' was not found in database '${source.key}'`);
    }
    return String(store.code);
  }

  private billEventId(order: OrderDoc, databaseKey: string) {
    return `b2b-order:${order.orderNo}:${databaseKey}`;
  }

  private async deductDatabase(order: OrderDoc, databaseKey: string, lines: OrderLine[]) {
    const source = this.registry.source(databaseKey);
    const db = await this.registry.database(databaseKey);
    const storeId = await this.resolveStore(db, source);
    const postedLines = await this.linesWithPostedPieces(db, lines);

    const customer = await this.upsertCustomer(db, order);
    const bill = await this.postBill(db, storeId, order, databaseKey, postedLines, customer);

    const note = bill.invoiceNo;
    const eventId = this.billEventId(order, databaseKey);
    for (const [sku, pieces] of this.piecesBySku(postedLines)) {
      await this.appendLedger(db, this.storeLedgerIdentity(STORE_INVOICE_POSTED, eventId, sku, storeId), -pieces, note);
    }
    // Colour-tracked lines also come out of their colour's stock (idempotent per order, SKU and colour).
    await this.colourStock.deductForOrder(databaseKey, order.orderNo, postedLines);
  }

  private async restockDatabase(order: OrderDoc, databaseKey: string, lines: OrderLine[]) {
    const source = this.registry.source(databaseKey);
    const db = await this.registry.database(databaseKey);
    const storeId = await this.resolveStore(db, source);
    const postedLines = await this.linesWithPostedPieces(db, lines);
    const eventId = this.billEventId(order, databaseKey);

    const invoices = db.collection(STORE_INVOICES);
    const existing = await invoices.findOne({ sourceEventId: eventId }, { projection: { invoiceNo: 1 } });
    const note = String(existing?.invoiceNo ?? order.orderNo);

    const deleteEventId = `b2b-order-cancel:${order.orderNo}:${databaseKey}`;
    for (const [sku, pieces] of this.piecesBySku(postedLines)) {
      await this.appendLedger(
        db,
        this.storeLedgerIdentity(STORE_INVOICE_DELETED, deleteEventId, sku, storeId),
        pieces,
        note,
      );
    }
    if (existing) await invoices.deleteOne({ sourceEventId: eventId });
    await this.colourStock.restockForOrder(databaseKey, order.orderNo, postedLines);
  }

  private storeLedgerIdentity(sourceType: string, sourceId: string, sku: string, storeId: string): Document {
    return { sourceType, sourceId, sku, locationKind: 'store', storeId };
  }

  /** Insert a ledger row unless one with the same identity exists. Returns true when inserted. */
  private async appendLedger(db: Db, identity: Document, qtyDelta: number, note?: string): Promise<boolean> {
    const collection = db.collection(LEDGER);
    if (await collection.findOne(identity)) return false;
    const now = new Date();
    await collection.insertOne({ ...identity, qtyDelta, ...(note ? { note } : {}), createdAt: now, updatedAt: now });
    return true;
  }

  private async upsertCustomer(db: Db, order: OrderDoc): Promise<Document | null> {
    const now = new Date();
    const buyer = order.customer;
    return db.collection(CUSTOMERS).findOneAndUpdate(
      { $or: [{ email: buyer.email }, { phone: buyer.phone }] },
      {
        $set: {
          name: buyer.businessName?.trim() || buyer.name,
          email: buyer.email,
          phone: buyer.phone,
          addressLine1: buyer.address,
          city: buyer.city,
          state: buyer.state,
          pincode: buyer.pincode,
          ...(buyer.gstin ? { gstin: buyer.gstin } : {}),
          isActive: true,
          isCreditCustomer: false,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }

  /** Next bill number from the store's bill_no config, in a reserved range so it never collides with POS counters. */
  private async allocateBillNo(db: Db, storeId: string): Promise<string> {
    const config = await db.collection(NUMBER_CONFIGS).findOne({ configKey: 'bill_no' });
    const pattern = String(config?.pattern || DEFAULT_BILL_NUMBER_PATTERN);
    const prefix = String(config?.prefix ?? '');
    const padLength = Math.max(1, Math.round(Number(config?.padLength ?? 4)) || 4);
    const start = Math.max(1, Math.round(Number(process.env.B2B_BILL_SEQ_START)) || DEFAULT_B2B_BILL_SEQ_START);

    const counters = db.collection(POS_COUNTERS);
    const key = `billNo:${storeId}:${B2B_BILL_DEVICE_ID}`;
    await counters.updateOne({ key }, { $max: { seq: start - 1 }, $setOnInsert: { key } }, { upsert: true });

    const invoices = db.collection(STORE_INVOICES);
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const updated = await counters.findOneAndUpdate(
        { key },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after' },
      );
      const seq = Number(updated?.seq) || start;
      const invoiceNo = formatBillNumber(pattern, {
        prefix,
        padLength,
        storeId,
        posCounter: B2B_BILL_POS_COUNTER,
        seq,
      });
      if (!(await invoices.findOne({ storeId, invoiceNo }, { projection: { _id: 1 } }))) return invoiceNo;
    }
    throw new Error('Unable to allocate a free bill number');
  }

  /** Create (once) the store_invoices bill for this order's lines in one database. */
  private async postBill(
    db: Db,
    storeId: string,
    order: OrderDoc,
    databaseKey: string,
    lines: OrderLine[],
    customer: Document | null,
  ): Promise<BillPosted> {
    const invoices = db.collection(STORE_INVOICES);
    const sourceEventId = this.billEventId(order, databaseKey);
    const existing = await invoices.findOne({ sourceEventId }, { projection: { invoiceNo: 1 } });
    if (existing) return { invoiceNo: String(existing.invoiceNo), created: false };

    const invoiceNo = await this.allocateBillNo(db, storeId);
    const payload = await this.buildBillPayload(db, storeId, order, lines, customer, invoiceNo);
    try {
      await invoices.insertOne({
        storeId,
        invoiceNo,
        sourceEventId,
        deviceId: B2B_BILL_DEVICE_ID,
        posCounter: B2B_BILL_POS_COUNTER,
        payload,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const again = await invoices.findOne({ sourceEventId }, { projection: { invoiceNo: 1 } });
      if (!again) throw error;
      return { invoiceNo: String(again.invoiceNo), created: false };
    }
    return { invoiceNo, created: true };
  }

  private async buildBillPayload(
    db: Db,
    storeId: string,
    order: OrderDoc,
    lines: OrderLine[],
    customer: Document | null,
    invoiceNo: string,
  ): Promise<Record<string, unknown>> {
    const buyer = order.customer;
    const taxPercent =
      order.subtotal > 0 && order.taxTotal > 0 ? round2((order.taxTotal / order.subtotal) * 100) : 0;
    const interState = order.isInterState === true;
    const cgstPercent = interState ? 0 : round2(taxPercent / 2);
    const sgstPercent = cgstPercent;
    const igstPercent = interState ? taxPercent : 0;

    const productIds = lines.filter((line) => ObjectId.isValid(line.productId)).map((line) => new ObjectId(line.productId));
    const products = productIds.length
      ? await db.collection(PRODUCTS).find({ _id: { $in: productIds } }).project({ costPrice: 1 }).toArray()
      : [];
    const costById = new Map(products.map((product) => [String(product._id), Number(product.costPrice) || 0]));

    let subTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    const billLines = lines.map((line, index) => {
      // Central bills are always in pieces (bundles already converted on the order line).
      const pieces = Math.max(
        1,
        Math.round(Number((line as OrderLine & { postedPieces?: number }).postedPieces) || Number(line.totalPieces) || 1),
      );
      const amount = round2(Number(line.amount) || 0);
      const cgstAmount = round2((amount * cgstPercent) / 100);
      const sgstAmount = round2((amount * sgstPercent) / 100);
      const igstAmount = round2((amount * igstPercent) / 100);
      const taxAmount = round2(cgstAmount + sgstAmount + igstAmount);
      subTotal += amount;
      cgstTotal += cgstAmount;
      sgstTotal += sgstAmount;
      igstTotal += igstAmount;
      return {
        lineNo: index + 1,
        centralProductId: String(line.productId),
        sku: line.sku,
        description: line.name,
        hsn: line.hsn,
        qty: pieces,
        rate: Math.round((amount / pieces) * 10_000) / 10_000,
        amount,
        alterationAmount: 0,
        discountAmount: 0,
        cashDiscountAmount: 0,
        schemeDiscountAmount: 0,
        originalTaxAmount: taxAmount,
        revisedAmount: amount,
        revisedInclusiveAmount: round2(amount + taxAmount),
        revisedTaxAmount: taxAmount,
        mrp: Number(line.mrp) || 0,
        costPrice: costById.get(String(line.productId)) ?? 0,
        marginPercent: 0,
        taxPercent,
        cgstPercent,
        sgstPercent,
        igstPercent,
        cgstAmount,
        sgstAmount,
        igstAmount,
        taxAmount,
      };
    });
    subTotal = round2(subTotal);
    cgstTotal = round2(cgstTotal);
    sgstTotal = round2(sgstTotal);
    igstTotal = round2(igstTotal);
    const taxTotal = round2(cgstTotal + sgstTotal + igstTotal);
    const payable = round2(subTotal + taxTotal);
    const paidAt = order.payment.paidAt ?? new Date();
    const customerCode = typeof customer?.customerCode === 'string' ? customer.customerCode : undefined;

    return {
      billNo: invoiceNo,
      billDate: formatBillDate(paidAt),
      storeId,
      deviceId: B2B_BILL_DEVICE_ID,
      posCounter: B2B_BILL_POS_COUNTER,
      ...(customerCode ? { customerCode } : {}),
      customerName: buyer.businessName?.trim() || buyer.name,
      customerPhone: buyer.phone,
      customerGstin: buyer.gstin ?? '',
      doorNo: '',
      street: '',
      fullAddress: [buyer.address, buyer.city, buyer.state, buyer.pincode].filter(Boolean).join(', '),
      holdBills: false,
      doorDelivery: false,
      stitching: false,
      deliveryDate: '',
      printInvoice: false,
      isInterState: interState,
      itemDiscountPercent: 0,
      itemDiscount: 0,
      cashDiscAmount: 0,
      schemeLineDiscount: 0,
      schemeBillDiscount: 0,
      appliedSchemes: [],
      roundOff: 0,
      subTotal,
      originalInclusiveTotal: subTotal,
      originalTaxTotal: taxTotal,
      revisedSubTotal: subTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      taxTotal,
      alterationTotal: 0,
      alterationGstIncluded: false,
      priceGstMode: 'WithoutGst',
      cardCharge: 0,
      cardChargePercent: 0,
      cardChargeFlatAmount: 0,
      payable,
      lines: billLines,
      payments: [
        {
          provider: 'Razorpay',
          amount: payable,
          reference: order.payment.paymentId ?? order.payment.orderId,
          status: 'Success',
        },
      ],
      paymentMode: 'Online',
      status: 'posted',
      createdAtUtc: paidAt.toISOString(),
      salesChannel: 'online',
      salesman: 'Online Store',
      b2bOrderNo: order.orderNo,
      source: 'b2b-storefront',
    };
  }
}

function normalizeBundlePieces(value: unknown) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(10_000, n);
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** POS style bill date, e.g. 04-DEC-2026. */
function formatBillDate(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}-${MONTHS[date.getMonth()]}-${date.getFullYear()}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 300);
}
