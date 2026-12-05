import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, ObjectId } from 'mongodb';
import { BusinessService } from '../src/business/business.service';
import { AppDatabaseService } from '../src/database/app-database.service';
import { ConnectionRegistryService } from '../src/database/connection-registry.service';
import type { OrderDoc } from '../src/order/order.types';
import { B2bStockService } from '../src/stock/b2b-stock.service';
import { StorefrontService } from '../src/storefront/storefront.service';

describe('multi-database business service', () => {
  let server: MongoMemoryServer;
  let registry: ConnectionRegistryService;
  let service: BusinessService;
  let storefront: StorefrontService;
  let stock: B2bStockService;
  let appClient: MongoClient;
  let appDb: AppDatabaseService;

  before(async () => {
    server = await MongoMemoryServer.create();
    const stockLocation = { kind: 'store', code: 'store-001' };
    process.env.B2B_DATABASES = JSON.stringify([
      { key: 'one', label: 'Database One', uri: server.getUri('one'), publicApiBaseUrl: 'https://one.example', stockLocation },
      { key: 'two', label: 'Database Two', uri: server.getUri('two'), publicApiBaseUrl: 'https://two.example', stockLocation },
      {
        key: 'three',
        label: 'Database Three',
        uri: server.getUri('three'),
        publicApiBaseUrl: 'https://three.example',
        stockLocation,
      },
    ]);
    registry = new ConnectionRegistryService();
    service = new BusinessService(registry);

    // Stand-in for b2b_app: only collection() is used by the stock service.
    appClient = await MongoClient.connect(server.getUri('b2b_app'));
    const appDatabase = appClient.db();
    appDb = { collection: (name: string) => appDatabase.collection(name) } as unknown as AppDatabaseService;
    stock = new B2bStockService(registry, appDb);
    storefront = new StorefrontService(registry, {} as never, {} as never, stock);

    const quantities = [5, 8, 13];
    for (const [index, key] of ['one', 'two', 'three'].entries()) {
      const db = await registry.database(key);
      const categoryId = new ObjectId();
      await db.collection('categories').insertOne({ _id: categoryId, code: 'cat-001', name: 'Bridal Wear', isActive: true });
      await db.collection('products').insertOne({
        sku: 'SKU-1',
        itemName: `Product ${key}`,
        costPrice: 10,
        sellingPrice: 20,
        categoryId,
        mediaItems: [{ url: '/api/media/files/products/sku-1.webp' }],
        isActive: true,
        isAddedInB2B: true,
      });
      // Real stock at the configured store.
      await db.collection('inventoryledgerentries').insertOne({
        sku: 'SKU-1',
        qtyDelta: quantities[index],
        locationKind: 'store',
        storeId: 'store-001',
        sourceType: 'Seed',
        sourceId: `seed-${key}`,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db.collection('stores').insertOne({ code: 'store-001', name: `Store ${key}` });
      await db
        .collection('document_number_configs')
        .insertOne({ configKey: 'bill_no', pattern: '{seq}', prefix: '', padLength: 6, startFrom: 1 });
    }
    await (await registry.database('one')).collection('products').insertOne({
      sku: 'HIDDEN-1',
      itemName: 'Not published',
      sellingPrice: 99,
      isActive: true,
    });
  });

  after(async () => {
    await registry.onApplicationShutdown();
    await appClient.close();
    await server.stop();
  });

  it('keeps inventory results isolated and database-labelled', async () => {
    const response = await service.inventorySummary({ databaseKey: 'all', page: 1, limit: 50 });
    assert.deepEqual(response.errors, []);
    assert.deepEqual(
      response.results
        .sort((a, b) => a.databaseKey.localeCompare(b.databaseKey))
        .map((result) => [result.databaseKey, result.data.units]),
      [
      ['one', 5],
      ['three', 13],
      ['two', 8],
      ],
    );
  });

  it('routes a write once to the selected database', async () => {
    const adjustment = {
      databaseKey: 'two',
      sku: 'SKU-1',
      qtyDelta: 2,
      locationKind: 'warehouse' as const,
      locationCode: 'main',
      sourceId: 'b2b-test-adjustment',
    };
    assert.equal((await service.adjustInventory(adjustment)).created, true);
    assert.equal((await service.adjustInventory(adjustment)).created, false);

    const one = await service.inventorySummary({ databaseKey: 'one', page: 1, limit: 50 });
    const two = await service.inventorySummary({ databaseKey: 'two', page: 1, limit: 50 });
    assert.equal(one.results[0].data.units, 5);
    assert.equal(two.results[0].data.units, 10);
  });

  it('publishes only opted-in products as separate database offers', async () => {
    const response = await storefront.catalog({ page: 1, limit: 24, sort: 'featured' });
    assert.equal(response.total, 3);
    assert.deepEqual(response.data.map((offer) => offer.databaseKey), ['one', 'three', 'two']);
    assert.equal(response.data.some((offer) => offer.sku === 'HIDDEN-1'), false);
    assert.equal(response.data[0].category.key, 'bridal-wear');
    assert.equal(response.data[0].images[0], 'https://one.example/api/media/files/products/sku-1.webp');
    const categories = await storefront.categories();
    assert.deepEqual(categories.data, [{ key: 'bridal-wear', name: 'Bridal Wear', productCount: 3 }]);
  });

  it('splits and idempotently records enquiries by source database', async () => {
    const catalog = await storefront.catalog({ page: 1, limit: 24, sort: 'featured' });
    const lines = catalog.data.slice(0, 2).map((offer) => ({
      databaseKey: offer.databaseKey,
      productId: offer.productId,
      quantity: 1,
    }));
    const payload = {
      requestId: 'storefront-request-1',
      retailer: {
        businessName: 'Test Retailer',
        contactName: 'Buyer',
        email: 'buyer@example.com',
        phone: '9000000000',
      },
      lines,
    };
    const first = await storefront.submitEnquiry(payload);
    const retry = await storefront.submitEnquiry(payload);
    assert.equal(first.results.length, 2);
    assert.equal(first.results.every((result) => result.created), true);
    assert.equal(retry.results.every((result) => !result.created), true);
    for (const line of lines) {
      const db = await registry.database(line.databaseKey);
      assert.equal(await db.collection('b2b_enquiries').countDocuments({ requestId: payload.requestId }), 1);
      assert.equal(await db.collection('customers').countDocuments({ email: payload.retailer.email }), 1);
    }
  });

  it('shows the real stock of the configured store only, with no B2B stock entry', async () => {
    // 'two' holds 8 pieces at store-001; the +2 warehouse adjustment from the earlier test must not count.
    assert.equal((await stock.availableBySku('two', ['SKU-1'])).get('SKU-1'), 8);
    const offer = (await storefront.catalog({ page: 1, limit: 24, sort: 'name' })).data.find(
      (item) => item.databaseKey === 'two',
    );
    assert.equal(offer?.stock.total, 8);
    assert.equal(offer?.stock.store, 8);
    assert.equal(offer?.stock.available, true);

    // Selling the remaining stock at the store (e.g. a POS bill) sells the product out on B2B.
    const db = await registry.database('two');
    const sale = await db.collection('inventoryledgerentries').insertOne({
      sku: 'SKU-1',
      qtyDelta: -8,
      locationKind: 'store',
      storeId: 'store-001',
      sourceType: 'StoreInvoicePosted',
      sourceId: 'pos-sale-1',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    assert.equal((await stock.availableBySku('two', ['SKU-1'])).get('SKU-1'), 0);
    const soldOut = (await storefront.catalog({ page: 1, limit: 24, sort: 'name' })).data.find(
      (item) => item.databaseKey === 'two',
    );
    assert.equal(soldOut?.stock.available, false);
    await db.collection('inventoryledgerentries').deleteOne({ _id: sale.insertedId });
  });

  it('posts a paid order as a store bill and ledger rows once, then reverses them on cancel', async () => {
    const orders = appClient.db().collection('orders');
    const now = new Date();
    const line = (databaseKey: string, productId: string, totalPieces: number) => ({
      productId,
      databaseKey,
      name: `Product ${databaseKey}`,
      sku: 'SKU-1',
      hsn: '6204',
      quantity: totalPieces,
      bundlePieces: 1,
      totalPieces,
      unitPrice: 20,
      mrp: 20,
      amount: totalPieces * 20,
    });
    const productOne = (await (await registry.database('one')).collection('products').findOne({ sku: 'SKU-1' }))!;
    const productThree = (await (await registry.database('three')).collection('products').findOne({ sku: 'SKU-1' }))!;
    const inserted = await orders.insertOne({
      orderNo: 'ORD-2612-0001',
      invoiceNo: '',
      status: 'paid',
      customer: {
        name: 'Buyer',
        businessName: 'Order Retailer',
        email: 'order-buyer@example.com',
        phone: '9111111111',
        address: '1 Market Road',
        city: 'Hyderabad',
        state: 'Telangana',
        stateCode: '36',
        pincode: '500001',
      },
      lines: [
        line('one', String(productOne._id), 2),
        line('three', String(productThree._id), 3),
        line('quote', 'SKU-1', 1),
      ],
      subtotal: 100,
      isInterState: false,
      cgstAmount: 2.5,
      sgstAmount: 2.5,
      igstAmount: 0,
      taxTotal: 5,
      grandTotal: 105,
      payment: { gateway: 'razorpay', orderId: 'rzp_order_1', paymentId: 'pay_1', amountPaid: 105, status: 'paid', paidAt: now },
      customerEmailSent: false,
      adminEmailSent: false,
      createdAt: now,
      updatedAt: now,
    });
    const load = async () => (await orders.findOne({ _id: inserted.insertedId })) as unknown as OrderDoc;
    const ledgerPieces = async (key: string) =>
      (await stock.availableBySku(key, ['SKU-1'])).get('SKU-1');

    const first = await stock.deductForOrder(await load());
    assert.deepEqual(first, { ok: true, skipped: false, failed: [] });
    assert.equal(await ledgerPieces('one'), 3);
    assert.equal(await ledgerPieces('three'), 10);

    for (const key of ['one', 'three']) {
      const db = await registry.database(key);
      const invoices = await db.collection('store_invoices').find({ storeId: 'store-001' }).toArray();
      assert.equal(invoices.length, 1);
      assert.equal(invoices[0].invoiceNo, '900001');
      assert.equal(invoices[0].sourceEventId, `b2b-order:ORD-2612-0001:${key}`);
      assert.equal(invoices[0].deviceId, 'b2b-online');
      const payload = invoices[0].payload as Record<string, unknown> & { lines: Array<Record<string, unknown>> };
      assert.equal(payload.billNo, '900001');
      assert.equal(payload.salesChannel, 'online');
      assert.equal(payload.status, 'posted');
      assert.equal(payload.b2bOrderNo, 'ORD-2612-0001');
      assert.equal(payload.lines.length, 1);
      assert.equal(payload.taxTotal, key === 'one' ? 2 : 3);
      assert.equal(payload.payable, key === 'one' ? 42 : 63);
      assert.equal(await db.collection('customers').countDocuments({ email: 'order-buyer@example.com' }), 1);
      assert.equal(await db.collection('b2b_orders').countDocuments({}), 0);

      const rows = await db
        .collection('inventoryledgerentries')
        .find({ sourceType: 'StoreInvoicePosted', sourceId: `b2b-order:ORD-2612-0001:${key}` })
        .toArray();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].qtyDelta, key === 'one' ? -2 : -3);
      assert.equal(rows[0].locationKind, 'store');
      assert.equal(rows[0].storeId, 'store-001');
      assert.equal(rows[0].note, '900001');
    }
    assert.equal(
      await (await registry.database('two')).collection('store_invoices').countDocuments({}),
      0,
    );
    const deducted = await load();
    assert.ok(deducted.stockDeductedAt);
    assert.equal(deducted.stockSync?.one?.status, 'done');
    assert.equal(deducted.stockSync?.three?.status, 'done');
    assert.equal(deducted.stockSyncStartedAt, undefined);

    // A repeated verify/retry must not post again.
    const repeat = await stock.deductForOrder(await load());
    assert.equal(repeat.skipped, true);
    assert.equal(await ledgerPieces('one'), 3);

    // Cancel removes the bill and returns the stock, once.
    await orders.updateOne({ _id: inserted.insertedId }, { $set: { status: 'cancelled' } });
    const restock = await stock.restockForOrder(await load());
    assert.deepEqual(restock, { ok: true, skipped: false, failed: [] });
    assert.equal(await ledgerPieces('one'), 5);
    assert.equal(await ledgerPieces('three'), 13);
    const dbOne = await registry.database('one');
    assert.equal(await dbOne.collection('store_invoices').countDocuments({}), 0);
    const deletedRows = await dbOne
      .collection('inventoryledgerentries')
      .find({ sourceType: 'StoreInvoiceDeleted' })
      .toArray();
    assert.equal(deletedRows.length, 1);
    assert.equal(deletedRows[0].qtyDelta, 2);
    assert.ok((await load()).stockRestockedAt);
    assert.equal((await stock.restockForOrder(await load())).skipped, true);
    assert.equal(await ledgerPieces('one'), 5);
  });

  it('records a failed database and recovers on retry without double posting', async () => {
    const orders = appClient.db().collection('orders');
    const now = new Date();
    const inserted = await orders.insertOne({
      orderNo: 'ORD-2612-0002',
      invoiceNo: '',
      status: 'paid',
      customer: {
        name: 'Buyer',
        email: 'retry-buyer@example.com',
        phone: '9222222222',
        address: '2 Market Road',
        city: 'Hyderabad',
        state: 'Telangana',
        stateCode: '36',
        pincode: '500001',
      },
      lines: [
        {
          productId: new ObjectId().toHexString(),
          databaseKey: 'one',
          name: 'Product one',
          sku: 'SKU-1',
          hsn: '6204',
          quantity: 1,
          bundlePieces: 1,
          totalPieces: 1,
          unitPrice: 20,
          mrp: 20,
          amount: 20,
        },
      ],
      subtotal: 20,
      isInterState: false,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      taxTotal: 0,
      grandTotal: 20,
      payment: { gateway: 'razorpay', orderId: 'rzp_order_2', paymentId: 'pay_2', amountPaid: 20, status: 'paid', paidAt: now },
      customerEmailSent: false,
      adminEmailSent: false,
      createdAt: now,
      updatedAt: now,
    });
    const load = async () => (await orders.findOne({ _id: inserted.insertedId })) as unknown as OrderDoc;

    // Force the customer upsert to fail: two existing customers each own one of the buyer's
    // identifiers, so merging them violates a unique index. Nothing is posted before it fails.
    const failingDb = await registry.database('one');
    await failingDb.collection('customers').createIndex({ email: 1 }, { unique: true });
    await failingDb.collection('customers').createIndex({ phone: 1 }, { unique: true });
    await failingDb
      .collection('customers')
      .insertMany([
        { email: 'retry-buyer@example.com', phone: '9000000099', name: 'Owns the email' },
        { email: 'someone-else@example.com', phone: '9222222222', name: 'Owns the phone' },
      ]);

    const failed = await stock.deductForOrder(await load());
    assert.equal(failed.ok, false);
    assert.deepEqual(failed.failed, ['one']);
    const afterFailure = await load();
    assert.equal(afterFailure.stockSync?.one?.status, 'failed');
    assert.equal(afterFailure.stockDeductedAt, undefined);
    assert.equal(await failingDb.collection('store_invoices').countDocuments({}), 0);

    // Remove the conflicting customer and retry.
    await failingDb.collection('customers').deleteOne({ email: 'someone-else@example.com' });
    const retry = await stock.deductForOrder(await load());
    assert.deepEqual(retry, { ok: true, skipped: false, failed: [] });
    assert.ok((await load()).stockDeductedAt);

    const rows = await failingDb
      .collection('inventoryledgerentries')
      .find({ sourceType: 'StoreInvoicePosted', sourceId: 'b2b-order:ORD-2612-0002:one' })
      .toArray();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].qtyDelta, -1);
    const invoices = await failingDb.collection('store_invoices').find({}).toArray();
    assert.equal(invoices.length, 1);
    assert.equal(invoices[0].invoiceNo, '900002');
    assert.equal((await stock.availableBySku('one', ['SKU-1'])).get('SKU-1'), 4);
  });

  it('fails to post a bill when the database stockLocation is not a store', async () => {
    const original = process.env.B2B_DATABASES;
    process.env.B2B_DATABASES = JSON.stringify([
      { key: 'one', label: 'Database One', uri: server.getUri('one') },
    ]);
    const warehouseRegistry = new ConnectionRegistryService();
    const warehouseStock = new B2bStockService(warehouseRegistry, appDb);
    const orders = appClient.db().collection('orders');
    const now = new Date();
    const inserted = await orders.insertOne({
      orderNo: 'ORD-2612-0003',
      invoiceNo: '',
      status: 'paid',
      customer: {
        name: 'Buyer',
        email: 'warehouse-buyer@example.com',
        phone: '9333333333',
        address: '3 Market Road',
        city: 'Hyderabad',
        state: 'Telangana',
        stateCode: '36',
        pincode: '500001',
      },
      lines: [
        {
          productId: new ObjectId().toHexString(),
          databaseKey: 'one',
          name: 'Product one',
          sku: 'SKU-1',
          hsn: '6204',
          quantity: 1,
          bundlePieces: 1,
          totalPieces: 1,
          unitPrice: 20,
          mrp: 20,
          amount: 20,
        },
      ],
      subtotal: 20,
      isInterState: false,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      taxTotal: 0,
      grandTotal: 20,
      payment: { gateway: 'razorpay', orderId: 'rzp_order_3', paymentId: 'pay_3', amountPaid: 20, status: 'paid', paidAt: now },
      customerEmailSent: false,
      adminEmailSent: false,
      createdAt: now,
      updatedAt: now,
    });
    try {
      const order = (await orders.findOne({ _id: inserted.insertedId })) as unknown as OrderDoc;
      const result = await warehouseStock.deductForOrder(order);
      assert.equal(result.ok, false);
      assert.deepEqual(result.failed, ['one']);
      const after = (await orders.findOne({ _id: inserted.insertedId })) as unknown as OrderDoc;
      assert.match(after.stockSync?.one?.error ?? '', /must be a store/);
    } finally {
      await warehouseRegistry.onApplicationShutdown();
      process.env.B2B_DATABASES = original;
    }
  });

  it('returns healthy results alongside a failed source', async () => {
    await registry.onApplicationShutdown();
    process.env.B2B_MONGO_TIMEOUT_MS = '50';
    process.env.B2B_DATABASES = JSON.stringify([
      { key: 'healthy', label: 'Healthy', uri: server.getUri('healthy') },
      { key: 'offline', label: 'Offline', uri: 'mongodb://127.0.0.1:1/offline' },
    ]);
    registry = new ConnectionRegistryService();
    service = new BusinessService(registry);
    stock = new B2bStockService(registry, appDb);
    storefront = new StorefrontService(registry, {} as never, {} as never, stock);
    await (await registry.database('healthy')).collection('inventoryledgerentries').insertOne({
      sku: 'SKU-X',
      qtyDelta: 1,
      sourceType: 'Seed',
      sourceId: 'partial',
    });
    const response = await service.inventorySummary({ databaseKey: 'all', page: 1, limit: 50 });
    assert.equal(response.results.length, 1);
    assert.deepEqual(response.errors, [
      { databaseKey: 'offline', databaseLabel: 'Offline', error: 'Database is unavailable' },
    ]);
  });
});
