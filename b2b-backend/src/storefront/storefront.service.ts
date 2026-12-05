import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Db, Document, ObjectId } from 'mongodb';
import { AccessService } from '../access/access.service';
import { DatabaseSource } from '../config/database-config';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { QuotationService } from '../quotation/quotation.service';
import { B2bStockService } from '../stock/b2b-stock.service';
import { ColourStockService } from '../stock/colour-stock.service';
import { StorefrontCatalogQueryDto, StorefrontEnquiryDto, StorefrontEnquiryLineDto } from './storefront.dto';

const PRODUCTS = 'products';
const CATEGORIES = 'categories';
const SUB_CATEGORIES = 'sub_categories';
const CUSTOMERS = 'customers';
const ENQUIRIES = 'b2b_enquiries';

export type StorefrontColourStock = {
  colourId: string;
  code: string;
  name: string;
  hexCode: string;
  qtyPieces: number;
  availableBundles: number;
};

export type StorefrontOffer = {
  id: string;
  databaseKey: string;
  databaseLabel: string;
  productId: string;
  sku: string;
  slug: string;
  name: string;
  price: number | null;
  mrp: number | null;
  moq: number;
  bundlePieces: number;
  minBundles: number;
  availableBundles: number;
  /** Colour-wise stock. Empty when the product is not colour tracked (SKU-level stock applies). */
  colours: StorefrontColourStock[];
  category: { key: string; name: string };
  subCategory: { key: string; name: string } | null;
  images: string[];
  stock: {
    total: number;
    warehouse: number;
    store: number;
    inTransit: number;
    available: boolean;
  };
  specifications: Record<string, string>;
};

@Injectable()
export class StorefrontService {
  private readonly logger = new Logger(StorefrontService.name);

  constructor(
    private readonly registry: ConnectionRegistryService,
    private readonly quotations: QuotationService,
    private readonly access: AccessService,
    private readonly stock: B2bStockService,
    private readonly colourStock: ColourStockService,
  ) {}

  sourceLabel(databaseKey: string) {
    return this.registry.source(databaseKey).label;
  }
  async catalog(query: StorefrontCatalogQueryDto) {
    const response = await this.registry.query('all', (db, source) =>
      this.loadOffers(db, source, query.search),
    );
    let data = response.results.flatMap((result) => result.data);
    if (query.category) data = data.filter((offer) => offer.category.key === query.category);
    if (query.minPrice !== undefined) data = data.filter((offer) => (offer.price ?? 0) >= query.minPrice!);
    if (query.maxPrice !== undefined) data = data.filter((offer) => (offer.price ?? 0) <= query.maxPrice!);
    data.sort(this.offerSorter(query.sort));

    const total = data.length;
    const start = (query.page - 1) * query.limit;
    return {
      data: data.slice(start, start + query.limit),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      errors: response.errors,
    };
  }

  async categories() {
    const response = await this.registry.query('all', (db, source) => this.loadOffers(db, source));
    const byKey = new Map<string, { key: string; name: string; productCount: number }>();
    for (const offer of response.results.flatMap((result) => result.data)) {
      const current = byKey.get(offer.category.key);
      if (current) current.productCount += 1;
      else byKey.set(offer.category.key, { ...offer.category, productCount: 1 });
    }
    return {
      data: [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name)),
      errors: response.errors,
    };
  }

  async detail(databaseKey: string, productIdOrSku: string): Promise<StorefrontOffer> {
    const source = this.registry.source(databaseKey);
    const db = await this.registry.database(source.key);
    const identity = ObjectId.isValid(productIdOrSku)
      ? { _id: new ObjectId(productIdOrSku) }
      : { sku: productIdOrSku };
    const product = await db.collection(PRODUCTS).findOne({
      ...identity,
      isActive: true,
      isAddedInB2B: true,
    });
    if (!product) throw new NotFoundException('Storefront product offer not found');
    const [offer] = await this.mapOffers(db, source, [product]);
    if (!offer) throw new NotFoundException('Storefront product offer not found');
    return offer;
  }

  async submitEnquiry(dto: StorefrontEnquiryDto) {
    const requestId = dto.requestId?.trim() || randomUUID();
    const groups = new Map<string, StorefrontEnquiryLineDto[]>();
    for (const line of dto.lines) {
      const key = line.databaseKey.trim().toLowerCase();
      groups.set(key, [...(groups.get(key) ?? []), line]);
    }

    const results: Array<{ databaseKey: string; databaseLabel: string; enquiryId: string; created: boolean }> = [];
    const errors: Array<{ databaseKey: string; databaseLabel: string; error: string }> = [];
    const enrichedLines: Array<{
      databaseKey: string;
      databaseLabel?: string;
      productId: string;
      quantity: number;
      name?: string;
      sku?: string;
      colourId?: string;
      colourName?: string;
      unitPrice?: number;
      amount?: number;
    }> = [];

    await Promise.all(
      [...groups.entries()].map(async ([databaseKey, lines]) => {
        let label = databaseKey;
        try {
          const source = this.registry.source(databaseKey);
          label = source.label;
          const db = await this.registry.database(databaseKey);
          const result = await this.writeEnquiry(db, source, requestId, dto, lines);
          results.push(result);
          for (const line of result.lines) {
            enrichedLines.push({
              databaseKey: source.key,
              databaseLabel: source.label,
              productId: line.productId,
              quantity: line.quantity,
              name: line.name,
              sku: line.sku,
              colourId: line.colourId,
              colourName: line.colourName,
              unitPrice: line.unitPrice,
              amount: line.amount,
            });
          }
        } catch (error) {
          errors.push({
            databaseKey,
            databaseLabel: label,
            error: error instanceof BadRequestException || error instanceof NotFoundException
              ? error.message
              : 'Unable to submit enquiry to this business',
          });
          for (const line of lines) {
            enrichedLines.push({
              databaseKey,
              productId: line.productId,
              quantity: line.quantity,
            });
          }
        }
      }),
    );
    const order = new Map([...groups.keys()].map((key, index) => [key, index]));
    results.sort((a, b) => order.get(a.databaseKey)! - order.get(b.databaseKey)!);
    errors.sort((a, b) => order.get(a.databaseKey)! - order.get(b.databaseKey)!);

    // Quotation PDF is no longer auto-emailed on enquiry submit.
    // Customers use Request Quotation (min-amount gated) → Admin reply → Convert to Order.
    return { requestId, results, errors, lines: enrichedLines, quotation: null };
  }

  async createQuotationRequest(dto: StorefrontEnquiryDto) {
    const settings = await this.access.getSettings();
    if (settings.quotationsEnabled === false) {
      throw new BadRequestException(
        'Quotation requests are turned off. Use Pay Online or WhatsApp, or ask the seller to enable quotations in settings.',
      );
    }

    const requestId = dto.requestId?.trim() || randomUUID();
    const quoteLines: Array<{
      name: string;
      sku: string;
      quantity: number;
      unitPrice: number;
      databaseLabel?: string;
      databaseKey?: string;
      productId?: string;
      colourId?: string;
      colourName?: string;
    }> = [];

    for (const line of dto.lines) {
      const source = this.registry.source(line.databaseKey);
      const db = await this.registry.database(source.key);
      if (!ObjectId.isValid(line.productId)) {
        throw new BadRequestException(`Invalid product id for ${line.databaseKey}`);
      }
      const product = await db.collection(PRODUCTS).findOne({
        _id: new ObjectId(line.productId),
        isActive: true,
        isAddedInB2B: true,
      });
      if (!product) {
        throw new BadRequestException(`Product unavailable for quotation (${line.productId})`);
      }
      const unitPrice = this.sellingUnitPrice(product);
      const quantity = Math.round(Number(line.quantity));
      const colour = await this.resolveLineColour(source.key, product, line.colourId, quantity, true);
      const baseName = String(product.itemName ?? product.shortName ?? product.sku ?? 'Item');
      quoteLines.push({
        name: colour ? `${baseName} - ${colour.colourName}` : baseName,
        sku: String(product.sku ?? ''),
        quantity,
        unitPrice,
        databaseLabel: source.label,
        databaseKey: source.key,
        productId: line.productId,
        ...(colour ? { colourId: colour.colourId, colourName: colour.colourName } : {}),
      });
    }

    const subtotal = quoteLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
    if (settings.minOrderAmount > 0 && subtotal < settings.minOrderAmount) {
      throw new BadRequestException(
        `Quotation requests require a minimum cart of ₹${settings.minOrderAmount.toLocaleString('en-IN')}`,
      );
    }

    const quotation = await this.quotations.createFromLines({
      requestId,
      channel: 'request',
      status: 'requested',
      emailCustomer: false,
      retailer: {
        businessName: dto.retailer.businessName,
        contactName: dto.retailer.contactName,
        email: dto.retailer.email,
        phone: dto.retailer.phone,
        city: dto.retailer.city,
      },
      lines: quoteLines,
      note: dto.note,
    });
    if (!quotation) throw new BadRequestException('Unable to create quotation request');
    return quotation;
  }

  myQuotations(email: string, phone?: string) {
    return this.quotations.listForCustomer(email, phone);
  }

  async createQuotation(dto: StorefrontEnquiryDto, channel: 'enquiry' | 'whatsapp' = 'whatsapp') {
    const requestId = dto.requestId?.trim() || randomUUID();
    const quoteLines: Array<{
      name: string;
      sku: string;
      quantity: number;
      unitPrice: number;
      databaseLabel?: string;
      colourId?: string;
      colourName?: string;
    }> = [];

    for (const line of dto.lines) {
      const source = this.registry.source(line.databaseKey);
      const db = await this.registry.database(source.key);
      if (!ObjectId.isValid(line.productId)) {
        throw new BadRequestException(`Invalid product id for ${line.databaseKey}`);
      }
      const product = await db.collection(PRODUCTS).findOne({
        _id: new ObjectId(line.productId),
        isActive: true,
        isAddedInB2B: true,
      });
      if (!product) {
        throw new BadRequestException(`Product unavailable for quotation (${line.productId})`);
      }
      const unitPrice = (product.storePrice && Number(product.storePrice) > 0)
        ? this.number(product.storePrice)
        : (product.sellingPrice && Number(product.sellingPrice) > 0)
        ? this.number(product.sellingPrice)
        : (product.mrp && Number(product.mrp) > 0)
        ? this.number(product.mrp)
        : 0;
      const quantity = Math.round(Number(line.quantity));
      const colour = await this.resolveLineColour(source.key, product, line.colourId, quantity, true);
      const baseName = String(product.itemName ?? product.shortName ?? product.sku ?? 'Item');
      quoteLines.push({
        name: colour ? `${baseName} - ${colour.colourName}` : baseName,
        sku: String(product.sku ?? ''),
        quantity,
        unitPrice,
        databaseLabel: source.label,
        ...(colour ? { colourId: colour.colourId, colourName: colour.colourName } : {}),
      });
    }

    return this.quotations
      .createFromLines({
        requestId,
        channel: channel === 'whatsapp' ? 'whatsapp' : 'enquiry',
        status: 'requested',
        emailCustomer: false,
        retailer: {
          businessName: dto.retailer.businessName,
          contactName: dto.retailer.contactName,
          email: dto.retailer.email,
          phone: dto.retailer.phone,
          city: dto.retailer.city,
        },
        lines: quoteLines,
        note: dto.note,
      })
      .then((quotation) => {
        if (!quotation) throw new BadRequestException('Unable to build quotation from cart lines');
        return quotation;
      });
  }

  quotationPdf(id: string) {
    return this.quotations.getPdf(id);
  }

  private async loadOffers(db: Db, source: DatabaseSource, search?: string): Promise<StorefrontOffer[]> {
    const filter: Document = { isActive: true, isAddedInB2B: true };
    const needle = search?.trim();
    if (needle) {
      const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = ['sku', 'itemName', 'shortName', 'alias', 'upcEanCode'].map((field) => ({
        [field]: { $regex: escaped, $options: 'i' },
      }));
    }
    const products = await db.collection(PRODUCTS).find(filter).limit(2_000).toArray();
    return this.mapOffers(db, source, products);
  }

  private async mapOffers(db: Db, source: DatabaseSource, products: Document[]): Promise<StorefrontOffer[]> {
    if (products.length === 0) return [];
    const skus = products.map((product) => String(product.sku ?? '')).filter(Boolean);
    const categoryIds = [...new Set(products.map((product) => this.refString(product.categoryId)).filter(Boolean))];
    const subCategoryIds = [...new Set(products.map((product) => this.refString(product.subCategoryId)).filter(Boolean))];
    const [stockPieces, categories, subCategories, colourRows] = await Promise.all([
      this.stock.ledgerPiecesBySku(db, source.stockLocation, skus),
      this.findByIds(db, CATEGORIES, categoryIds),
      this.findByIds(db, SUB_CATEGORIES, subCategoryIds),
      this.colourStock.rowsBySku(source.key, skus),
    ]);
    const categoryMap = new Map(categories.map((item) => [String(item._id), item]));
    const subCategoryMap = new Map(subCategories.map((item) => [String(item._id), item]));

    return products.map((product) => {
      const productId = String(product._id);
      const sku = String(product.sku ?? productId);
      const categoryDoc = categoryMap.get(this.refString(product.categoryId));
      const subCategoryDoc = subCategoryMap.get(this.refString(product.subCategoryId));
      const categoryName = String(categoryDoc?.name ?? product.itemProductType ?? 'Collections');
      const categoryKey = this.slugify(categoryName) || 'collections';
      const subCategoryName = subCategoryDoc?.name ? String(subCategoryDoc.name) : '';
      // Sellable stock is the real ledger stock at the database's configured store (never below 0).
      const total = Math.max(0, Math.round(stockPieces.get(sku) ?? 0));
      const kind = source.stockLocation.kind;
      const balance = {
        warehouse: kind === 'warehouse' ? total : 0,
        store: kind === 'store' ? total : 0,
        inTransit: kind === 'in_transit' ? total : 0,
      };
      const price = this.sellingUnitPrice(product);
      const mrp = product.mrp == null ? null : this.number(product.mrp);
      const name = String(product.itemName ?? product.shortName ?? sku);
      // Kept for API/compat; storefront ordering no longer uses ERP MOQ.
      const moq = Math.max(1, Math.round(this.number(product.itemPerUnit ?? product.minimumShelfFit ?? 1)));
      const bundlePieces = this.normalizeBundlePieces(product.bundlePieces);
      // MOQ-derived minimum disabled — order minimum is always 1 bundle/piece.
      // const minBundles = this.minBundlesFromMoq(moq, bundlePieces);
      const minBundles = 1;
      const colours: StorefrontColourStock[] = (colourRows.get(sku) ?? []).map((row) => ({
        colourId: row.colourId,
        code: row.colourCode,
        name: row.colourName,
        hexCode: row.hexCode,
        qtyPieces: row.qtyPieces,
        availableBundles: this.colourBundles(row.qtyPieces, bundlePieces),
      }));
      // A colour-tracked product sells what its colours hold, capped by the real SKU stock.
      let availableBundles = this.availableBundlesFromStock(total, bundlePieces);
      if (colours.length > 0) {
        const colourBundles = colours.reduce((sum, colour) => sum + colour.availableBundles, 0);
        availableBundles = Math.min(availableBundles, colourBundles);
      }
      return {
        id: `${source.key}:${productId}`,
        databaseKey: source.key,
        databaseLabel: source.label,
        productId,
        sku,
        slug: `${source.key}-${this.slugify(name)}-${productId.slice(-6)}`,
        name,
        price,
        mrp,
        moq,
        bundlePieces,
        minBundles,
        availableBundles,
        colours,
        category: { key: categoryKey, name: categoryName },
        subCategory: subCategoryName
          ? { key: this.slugify(subCategoryName), name: subCategoryName }
          : null,
        images: this.resolveImages(source, product),
        stock: {
          total,
          warehouse: balance.warehouse,
          store: balance.store,
          inTransit: balance.inTransit,
          available: availableBundles > 0,
        },
        specifications: {
          SKU: sku,
          ...(product.unit ? { Unit: String(product.unit) } : {}),
          ...(product.itemProductType ? { Type: String(product.itemProductType) } : {}),
          ...(product.upcEanCode ? { Barcode: String(product.upcEanCode) } : {}),
        },
      };
    });
  }

  private async writeEnquiry(
    db: Db,
    source: DatabaseSource,
    requestId: string,
    dto: StorefrontEnquiryDto,
    lines: StorefrontEnquiryLineDto[],
  ) {
    const collection = db.collection(ENQUIRIES);
    await collection.createIndex({ requestId: 1 }, { unique: true });
    const existing = await collection.findOne({ requestId });
    if (existing) {
      return {
        databaseKey: source.key,
        databaseLabel: source.label,
        enquiryId: String(existing._id),
        created: false,
        lines: Array.isArray(existing.lines)
          ? existing.lines.map(
              (line: {
                productId?: unknown
                sku?: unknown
                name?: unknown
                colourId?: unknown
                colourName?: unknown
                quantity?: unknown
                unitPrice?: unknown
                amount?: unknown
              }) => ({
              productId: String(line.productId ?? ''),
              sku: String(line.sku ?? ''),
              name: String(line.name ?? line.sku ?? ''),
              colourId: line.colourId ? String(line.colourId) : undefined,
              colourName: line.colourName ? String(line.colourName) : undefined,
              quantity: Number(line.quantity ?? 0),
              unitPrice: Number(line.unitPrice ?? 0),
              amount: Number(line.amount ?? 0),
            }),
            )
          : [],
      };
    }

    const ids = lines.map((line) => new ObjectId(line.productId));
    const products = await db.collection(PRODUCTS).find({
      _id: { $in: ids },
      isActive: true,
      isAddedInB2B: true,
    }).toArray();
    const byId = new Map(products.map((product) => [String(product._id), product]));
    if (byId.size !== new Set(lines.map((line) => line.productId)).size) {
      throw new BadRequestException('One or more products are unavailable for B2B');
    }
    const enquirySkus = products.map((product) => String(product.sku));
    const stockPieces = await this.stock.ledgerPiecesBySku(db, source.stockLocation, enquirySkus);
    const enquiryLines = await Promise.all(lines.map(async (line) => {
      const product = byId.get(line.productId)!;
      const sku = String(product.sku);
      // Sellable stock = real ledger stock at the database's configured store.
      const ledgerPieces = Math.max(0, Math.round(stockPieces.get(sku) ?? 0));
      // MOQ from ERP disabled for storefront enquiry validation.
      // const moq = Math.max(1, Math.round(this.number(product.itemPerUnit ?? product.minimumShelfFit ?? 1)));
      const bundlePieces = this.normalizeBundlePieces(product.bundlePieces);
      // const minBundles = this.minBundlesFromMoq(moq, bundlePieces);
      const minBundles = 1;
      const availableBundles = this.availableBundlesFromStock(ledgerPieces, bundlePieces);
      const minPieces = bundlePieces > 1 ? bundlePieces : 1;
      const maxPieces = availableBundles * bundlePieces;
      const quantity = Math.round(Number(line.quantity));

      if (!Number.isFinite(quantity) || quantity < 1) {
        throw new BadRequestException(`Invalid quantity for ${sku}`);
      }
      if (availableBundles <= 0) {
        throw new BadRequestException(`Out of stock for ${sku}`);
      }
      if (quantity < minPieces) {
        throw new BadRequestException(
          bundlePieces > 1
            ? `Minimum order for ${sku} is ${minBundles} bundle (${minPieces} pieces)`
            : `Minimum order for ${sku} is ${minPieces} piece`,
        );
      }
      if (quantity > maxPieces) {
        throw new BadRequestException(
          bundlePieces > 1
            ? `Only ${availableBundles} bundles available for ${sku}`
            : `Insufficient stock for ${sku}; ${ledgerPieces} available`,
        );
      }
      if (bundlePieces > 1 && quantity % bundlePieces !== 0) {
        throw new BadRequestException(`Quantity for ${sku} must be whole bundles of ${bundlePieces} pieces`);
      }
      const colour = await this.resolveLineColour(source.key, product, line.colourId, quantity, true);

      const unitPrice = (product.storePrice && Number(product.storePrice) > 0)
        ? this.number(product.storePrice)
        : (product.sellingPrice && Number(product.sellingPrice) > 0)
        ? this.number(product.sellingPrice)
        : (product.mrp && Number(product.mrp) > 0)
        ? this.number(product.mrp)
        : 0;
      return {
        productId: product._id,
        sku,
        name: String(product.itemName ?? sku),
        ...(colour ? { colourId: colour.colourId, colourName: colour.colourName } : {}),
        quantity,
        unitPrice,
        amount: unitPrice * quantity,
        bundlePieces,
        bundles: bundlePieces > 1 ? quantity / bundlePieces : quantity,
      };
    }));
    const now = new Date();
    const retailer = {
      name: dto.retailer.businessName.trim(),
      email: dto.retailer.email.trim().toLowerCase(),
      phone: dto.retailer.phone.trim(),
      addressLine1: dto.retailer.address?.trim(),
      city: dto.retailer.city?.trim(),
      state: dto.retailer.state?.trim(),
      pincode: dto.retailer.pincode?.trim(),
      isActive: true,
      isCreditCustomer: false,
      updatedAt: now,
    };
    const customer = await db.collection(CUSTOMERS).findOneAndUpdate(
      { $or: [{ email: retailer.email }, { phone: retailer.phone }] },
      { $set: retailer, $setOnInsert: { createdAt: now } },
      { upsert: true, returnDocument: 'after' },
    );
    const document = {
      requestId,
      status: 'new',
      source: 'b2b-storefront',
      retailer: { ...dto.retailer, customerId: customer?._id ?? null },
      lines: enquiryLines,
      totalAmount: enquiryLines.reduce((sum, line) => sum + line.amount, 0),
      ...(dto.note ? { note: dto.note.trim() } : {}),
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await collection.insertOne(document);
    return {
      databaseKey: source.key,
      databaseLabel: source.label,
      enquiryId: String(inserted.insertedId),
      created: true,
      lines: enquiryLines.map((line) => ({
        productId: String(line.productId),
        sku: line.sku,
        name: line.name,
        colourId: line.colourId,
        colourName: line.colourName,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        amount: line.amount,
      })),
    };
  }

  private async findByIds(db: Db, collection: string, ids: string[]) {
    const objectIds = ids.filter(ObjectId.isValid).map((id) => new ObjectId(id));
    return objectIds.length
      ? db.collection(collection).find({ _id: { $in: objectIds } }).toArray()
      : [];
  }

  private refString(value: unknown): string {
    if (!value) return '';
    if (value instanceof ObjectId) return value.toHexString();
    if (typeof value === 'object' && '_id' in value!) return String((value as { _id: unknown })._id);
    return String(value);
  }

  private resolveImages(source: DatabaseSource, product: Document): string[] {
    const raw = Array.isArray(product.mediaItems)
      ? product.mediaItems.map((item) => item?.url).filter((url): url is string => typeof url === 'string')
      : Array.isArray(product.mediaUrls)
        ? product.mediaUrls.filter((url): url is string => typeof url === 'string')
        : [];
    return [...new Set(raw.map((url) => this.resolveMediaUrl(source.publicApiBaseUrl, url)))];
  }

  private resolveMediaUrl(base: string | undefined, value: string): string {
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith('/images/')) return value;
    if (!base) return value;
    try {
      return new URL(value, `${base}/`).toString();
    } catch {
      return value;
    }
  }

  private slugify(value: string): string {
    return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  private number(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  /** First price that is greater than zero: storePrice, then sellingPrice, then mrp. */
  private sellingUnitPrice(product: Record<string, unknown>): number {
    for (const candidate of [product.storePrice, product.sellingPrice, product.mrp]) {
      const value = this.number(candidate);
      if (value > 0) return value;
    }
    return 0;
  }

  private normalizeBundlePieces(value: unknown): number {
    const n = Math.round(this.number(value));
    if (n < 1) return 1;
    return Math.min(10_000, n);
  }

  private minBundlesFromMoq(moqPieces: number, bundlePieces: number): number {
    if (bundlePieces <= 1) return Math.max(1, Math.round(moqPieces));
    return Math.max(1, Math.round(moqPieces / bundlePieces));
  }

  /** Whole bundles a colour can still supply. */
  private colourBundles(pieces: number, bundlePieces: number): number {
    if (bundlePieces <= 1) return Math.max(0, Math.round(pieces));
    return Math.max(0, Math.floor(pieces / bundlePieces));
  }

  /**
   * For a colour-tracked product, require a valid colour on the line and (optionally) enough pieces of it.
   * Returns null for products that are not colour tracked.
   */
  private async resolveLineColour(
    databaseKey: string,
    product: Document,
    colourId: string | undefined,
    quantityPieces: number,
    checkStock: boolean,
  ): Promise<{ colourId: string; colourName: string } | null> {
    const sku = String(product.sku ?? '').trim();
    const rows = await this.colourStock.rowsForSku(databaseKey, sku);
    if (rows.length === 0) return null;
    const id = colourId?.trim();
    if (!id) throw new BadRequestException(`Select a colour for ${sku}`);
    const row = rows.find((candidate) => candidate.colourId === id);
    if (!row) throw new BadRequestException(`That colour is not available for ${sku}`);
    if (checkStock) {
      const bundlePieces = this.normalizeBundlePieces(product.bundlePieces);
      const bundles = this.colourBundles(row.qtyPieces, bundlePieces);
      if (bundles <= 0) throw new BadRequestException(`${row.colourName} is out of stock for ${sku}`);
      if (quantityPieces > bundles * bundlePieces) {
        throw new BadRequestException(
          bundlePieces > 1
            ? `Only ${bundles} bundles of ${row.colourName} available for ${sku}`
            : `Only ${row.qtyPieces} pieces of ${row.colourName} available for ${sku}`,
        );
      }
    }
    return { colourId: row.colourId, colourName: row.colourName };
  }

  private availableBundlesFromStock(stockPieces: number, bundlePieces: number): number {
    if (bundlePieces <= 1) return Math.max(0, Math.round(stockPieces));
    return Math.max(0, Math.round(stockPieces / bundlePieces));
  }

  private offerSorter(sort: StorefrontCatalogQueryDto['sort']) {
    if (sort === 'price-asc') return (a: StorefrontOffer, b: StorefrontOffer) => (a.price ?? 0) - (b.price ?? 0);
    if (sort === 'price-desc') return (a: StorefrontOffer, b: StorefrontOffer) => (b.price ?? 0) - (a.price ?? 0);
    if (sort === 'name') return (a: StorefrontOffer, b: StorefrontOffer) => a.name.localeCompare(b.name);
    return (a: StorefrontOffer, b: StorefrontOffer) =>
      Number(b.stock.available) - Number(a.stock.available) || a.name.localeCompare(b.name);
  }
}
