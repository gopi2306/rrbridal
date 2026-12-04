import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Db, Document, ObjectId } from 'mongodb';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { DatabaseSource, requireWriteDatabaseKey } from '../config/database-config';
import {
  AdminCatalogueQueryDto,
  BulkUpdateBundlePiecesDto,
  CatalogueDatabaseKeyDto,
  ToggleB2bDto,
  UpdateBundlePiecesDto,
} from './access.dto';

@Injectable()
export class AdminCatalogueService {
  constructor(private readonly registry: ConnectionRegistryService) {}

  async list(query: AdminCatalogueQueryDto) {
    const databaseKey = requireWriteDatabaseKey(query.databaseKey);
    const db = await this.registry.database(databaseKey);
    const source = this.registry.source(databaseKey);
    const filter: Document = { isActive: { $ne: false } };
    const needle = query.search?.trim();
    if (needle) {
      const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = ['sku', 'itemName', 'shortName', 'alias'].map((field) => ({
        [field]: { $regex: escaped, $options: 'i' },
      }));
    }
    if (query.published === 'published') filter.isAddedInB2B = true;
    if (query.published === 'unpublished') filter.isAddedInB2B = { $ne: true };

    const collection = db.collection('products');
    const total = await collection.countDocuments(filter);
    const page = query.page;
    const limit = query.limit;
    const pipeline: Document[] = [
      { $match: filter },
      {
        $addFields: {
          imageSortPriority: imagePresenceExpr(),
          itemNameSort: {
            $toLower: {
              $ifNull: ['$itemName', { $ifNull: ['$shortName', { $ifNull: ['$sku', ''] }] }],
            },
          },
          skuSort: { $toLower: { $ifNull: ['$sku', ''] } },
        },
      },
      {
        $sort: {
          imageSortPriority: -1,
          itemNameSort: 1,
          skuSort: 1,
        },
      },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      {
        $project: {
          sku: 1,
          itemName: 1,
          shortName: 1,
          isActive: 1,
          isAddedInB2B: 1,
          bundlePieces: 1,
          storePrice: 1,
          sellingPrice: 1,
          mrp: 1,
          costPrice: 1,
          gstPercent: 1,
          categoryId: 1,
          subCategoryId: 1,
          itemProductType: 1,
          mediaItems: 1,
          mediaUrls: 1,
        },
      },
    ];
    const data = await collection.aggregate(pipeline).toArray();

    const categoryIds = [
      ...new Set(
        data
          .map((product) => refString(product.categoryId))
          .filter((id): id is string => Boolean(id) && ObjectId.isValid(id)),
      ),
    ];
    const subCategoryIds = [
      ...new Set(
        data
          .map((product) => refString(product.subCategoryId))
          .filter((id): id is string => Boolean(id) && ObjectId.isValid(id)),
      ),
    ];
    const [categories, subCategories] = await Promise.all([
      categoryIds.length
        ? db
            .collection('categories')
            .find({ _id: { $in: categoryIds.map((id) => new ObjectId(id)) } })
            .project({ name: 1 })
            .toArray()
        : Promise.resolve([]),
      subCategoryIds.length
        ? db
            .collection('sub_categories')
            .find({ _id: { $in: subCategoryIds.map((id) => new ObjectId(id)) } })
            .project({ name: 1 })
            .toArray()
        : Promise.resolve([]),
    ]);
    const categoryMap = new Map(categories.map((item) => [String(item._id), String(item.name ?? '').trim()]));
    const subCategoryMap = new Map(
      subCategories.map((item) => [String(item._id), String(item.name ?? '').trim()]),
    );

    const skus = data.map((product) => String(product.sku ?? '')).filter(Boolean);
    const stockMap = await this.stockBySku(db, skus);

    return {
      databaseKey: source.key,
      databaseLabel: source.label,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      data: data.map((product) => {
        const categoryId = refString(product.categoryId);
        const subCategoryId = refString(product.subCategoryId);
        const parentCategory = (categoryId && categoryMap.get(categoryId)) || '';
        const subCategory = (subCategoryId && subCategoryMap.get(subCategoryId)) || '';
        // Prefer subcategory — parent is often a broad label like "TEXTILE".
        const category =
          subCategory ||
          parentCategory ||
          String(product.itemProductType ?? '').trim() ||
          '—';
        const images = resolveImages(source, product);
        const imageUrl = images[0] ?? null;
        const hasImage = images.length > 0;
        const bundlePieces = normalizeBundlePieces(product.bundlePieces);
        const balance = stockMap.get(String(product.sku ?? ''));
        const stockPieces = Math.max(0, Math.round((balance?.warehouse ?? 0) + (balance?.store ?? 0)));
        return {
          id: String(product._id),
          sku: String(product.sku ?? ''),
          name: String(product.itemName ?? product.shortName ?? product.sku ?? ''),
          category,
          imageUrl,
          hasImage,
          isActive: product.isActive !== false,
          isAddedInB2B: product.isAddedInB2B === true,
          bundlePieces,
          stockPieces,
          availableBundles: availableBundlesFromStock(stockPieces, bundlePieces),
          price: Number(
            (product.storePrice && Number(product.storePrice) > 0)
              ? product.storePrice
              : (product.sellingPrice && Number(product.sellingPrice) > 0)
              ? product.sellingPrice
              : (product.mrp && Number(product.mrp) > 0)
              ? product.mrp
              : 0,
          ),
          storePrice: product.storePrice != null ? Number(product.storePrice) : null,
          sellingPrice: product.sellingPrice != null ? Number(product.sellingPrice) : null,
          mrp: product.mrp != null ? Number(product.mrp) : null,
          costPrice: product.costPrice != null ? Number(product.costPrice) : null,
          gstPercent: product.gstPercent != null ? Number(product.gstPercent) : 5,
        };
      }),
    };
  }

  async toggleB2b(id: string, dto: ToggleB2bDto) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);
    const source = this.registry.source(databaseKey);
    if (!ObjectId.isValid(id)) throw new BadRequestException('Invalid product id');

    if (dto.isAddedInB2B) {
      const existing = await db.collection('products').findOne(
        { _id: new ObjectId(id) },
        { projection: { mediaItems: 1, mediaUrls: 1 } },
      );
      if (!existing) throw new NotFoundException('Product not found');
      if (resolveImages(source, existing).length === 0) {
        throw new BadRequestException('Image needed for publish');
      }
    }

    const data = await db.collection('products').findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: { isAddedInB2B: dto.isAddedInB2B, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!data) throw new NotFoundException('Product not found');
    return {
      databaseKey,
      id: String(data._id),
      isAddedInB2B: data.isAddedInB2B === true,
      bundlePieces: normalizeBundlePieces(data.bundlePieces),
    };
  }

  async updateBundlePieces(id: string, dto: UpdateBundlePiecesDto) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);
    if (!ObjectId.isValid(id)) throw new BadRequestException('Invalid product id');
    const bundlePieces = normalizeBundlePieces(dto.bundlePieces);
    const data = await db.collection('products').findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: { bundlePieces, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!data) throw new NotFoundException('Product not found');
    return {
      databaseKey,
      id: String(data._id),
      bundlePieces: normalizeBundlePieces(data.bundlePieces),
    };
  }

  async updateAllBundlePieces(dto: UpdateBundlePiecesDto) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);
    const bundlePieces = normalizeBundlePieces(dto.bundlePieces);
    const result = await db.collection('products').updateMany(
      {},
      { $set: { bundlePieces, updatedAt: new Date() } },
    );
    return {
      databaseKey,
      bundlePieces,
      matched: result.matchedCount,
      modified: result.modifiedCount,
    };
  }

  async listBundleExport(databaseKeyRaw: string) {
    const databaseKey = requireWriteDatabaseKey(databaseKeyRaw);
    const db = await this.registry.database(databaseKey);
    const source = this.registry.source(databaseKey);
    const rows = await db
      .collection('products')
      .find({ isActive: { $ne: false } })
      .project({ sku: 1, itemName: 1, shortName: 1, bundlePieces: 1 })
      .sort({ sku: 1 })
      .toArray();

    return {
      databaseKey: source.key,
      databaseLabel: source.label,
      total: rows.length,
      data: rows
        .map((product) => {
          const sku = String(product.sku ?? '').trim();
          return {
            sku,
            name: String(product.itemName || product.shortName || '').trim(),
            pcsPerBundle: normalizeBundlePieces(product.bundlePieces),
          };
        })
        .filter((row) => row.sku.length > 0),
    };
  }

  async bulkUpdateBundlePieces(dto: BulkUpdateBundlePiecesDto) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const db = await this.registry.database(databaseKey);
    const bySku = new Map<string, number>();
    for (const item of dto.items) {
      const sku = String(item.sku ?? '').trim();
      if (!sku) continue;
      bySku.set(sku, normalizeBundlePieces(item.pcsPerBundle));
    }
    if (bySku.size === 0) {
      throw new BadRequestException('No valid SKU rows to update');
    }

    const skus = [...bySku.keys()];
    const existing = await db
      .collection('products')
      .find({ sku: { $in: skus } })
      .project({ _id: 1, sku: 1 })
      .toArray();
    const idBySku = new Map(existing.map((row) => [String(row.sku ?? '').trim(), String(row._id)]));

    const ops = [];
    const updated: { sku: string; id: string; pcsPerBundle: number }[] = [];
    const skipped: { sku: string; reason: string }[] = [];

    for (const [sku, pcsPerBundle] of bySku) {
      const id = idBySku.get(sku);
      if (!id || !ObjectId.isValid(id)) {
        skipped.push({ sku, reason: 'SKU not found' });
        continue;
      }
      ops.push({
        updateOne: {
          filter: { _id: new ObjectId(id) },
          update: { $set: { bundlePieces: pcsPerBundle, updatedAt: new Date() } },
        },
      });
      updated.push({ sku, id, pcsPerBundle });
    }

    let modified = 0;
    const chunkSize = 500;
    for (let i = 0; i < ops.length; i += chunkSize) {
      const chunk = ops.slice(i, i + chunkSize);
      const result = await db.collection('products').bulkWrite(chunk, { ordered: false });
      modified += result.modifiedCount + result.upsertedCount;
    }

    return {
      databaseKey,
      matched: updated.length,
      modified,
      skipped,
      updated,
    };
  }

  async publishedWithoutImageSummary(databaseKeyRaw: string) {
    const databaseKey = requireWriteDatabaseKey(databaseKeyRaw);
    const source = this.registry.source(databaseKey);
    const missing = await this.findPublishedWithoutImage(databaseKey, source);
    return {
      databaseKey: source.key,
      databaseLabel: source.label,
      count: missing.length,
    };
  }

  async unpublishPublishedWithoutImage(dto: CatalogueDatabaseKeyDto) {
    const databaseKey = requireWriteDatabaseKey(dto.databaseKey);
    const source = this.registry.source(databaseKey);
    const db = await this.registry.database(databaseKey);
    const missing = await this.findPublishedWithoutImage(databaseKey, source);
    if (!missing.length) {
      return { databaseKey, matched: 0, modified: 0, ids: [] as string[] };
    }

    const ids = missing.map((row) => row._id);
    const result = await db.collection('products').updateMany(
      { _id: { $in: ids } },
      { $set: { isAddedInB2B: false, updatedAt: new Date() } },
    );

    return {
      databaseKey,
      matched: ids.length,
      modified: result.modifiedCount,
      ids: ids.map((id) => String(id)),
    };
  }

  private async findPublishedWithoutImage(databaseKey: string, source: DatabaseSource) {
    const db = await this.registry.database(databaseKey);
    const rows = await db
      .collection('products')
      .find({ isActive: { $ne: false }, isAddedInB2B: true })
      .project({ _id: 1, mediaItems: 1, mediaUrls: 1 })
      .toArray();
    return rows.filter((product) => resolveImages(source, product).length === 0);
  }

  private async stockBySku(db: Db, skus: string[]) {
    if (!skus.length) return new Map<string, { warehouse: number; store: number }>();
    const rows = await db
      .collection('inventoryledgerentries')
      .aggregate<{
        _id: { sku: string; locationKind: string };
        quantity: number;
      }>([
        { $match: { sku: { $in: skus } } },
        { $addFields: { normalizedLocation: { $ifNull: ['$locationKind', 'warehouse'] } } },
        {
          $group: {
            _id: { sku: '$sku', locationKind: '$normalizedLocation' },
            quantity: { $sum: '$qtyDelta' },
          },
        },
      ])
      .toArray();

    const result = new Map<string, { warehouse: number; store: number }>();
    for (const row of rows) {
      const current = result.get(row._id.sku) ?? { warehouse: 0, store: 0 };
      if (row._id.locationKind === 'warehouse') current.warehouse += row.quantity;
      else if (row._id.locationKind === 'store') current.store += row.quantity;
      result.set(row._id.sku, current);
    }
    return result;
  }
}

function normalizeBundlePieces(value: unknown) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(10_000, n);
}

function availableBundlesFromStock(stockPieces: number, bundlePieces: number) {
  if (bundlePieces <= 1) return Math.max(0, Math.round(stockPieces));
  return Math.max(0, Math.round(stockPieces / bundlePieces));
}

/** 1 when the product has at least one non-empty image URL, otherwise 0. */
function imagePresenceExpr(): Document {
  const urlsFrom = (field: string, fromObject: boolean): Document => ({
    $map: {
      input: { $cond: [{ $isArray: `$${field}` }, `$${field}`, []] },
      as: 'entry',
      in: fromObject
        ? {
            $cond: [
              { $eq: [{ $type: '$$entry' }, 'string'] },
              '$$entry',
              { $ifNull: ['$$entry.url', ''] },
            ],
          }
        : {
            $cond: [{ $eq: [{ $type: '$$entry' }, 'string'] }, '$$entry', ''],
          },
    },
  });

  return {
    $cond: [
      {
        $gt: [
          {
            $size: {
              $filter: {
                input: { $concatArrays: [urlsFrom('mediaItems', true), urlsFrom('mediaUrls', false)] },
                as: 'url',
                cond: {
                  $gt: [{ $strLenCP: { $trim: { input: { $ifNull: ['$$url', ''] } } } }, 0],
                },
              },
            },
          },
          0,
        ],
      },
      1,
      0,
    ],
  };
}

function resolveImages(source: DatabaseSource, product: Document): string[] {
  const raw = Array.isArray(product.mediaItems)
    ? product.mediaItems
        .map((item: { url?: unknown }) => item?.url)
        .filter((url: unknown): url is string => typeof url === 'string' && url.trim().length > 0)
    : Array.isArray(product.mediaUrls)
      ? product.mediaUrls.filter(
          (url: unknown): url is string => typeof url === 'string' && url.trim().length > 0,
        )
      : [];
  return [...new Set(raw.map((url) => resolveMediaUrl(source.publicApiBaseUrl, url)))];
}

function resolveMediaUrl(base: string | undefined, value: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('/images/')) return value;
  if (!base) return value;
  try {
    return new URL(value, `${base}/`).toString();
  } catch {
    return value;
  }
}

function refString(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value && '$oid' in value) return String((value as { $oid: string }).$oid);
  return String(value);
}
