import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, ObjectId } from 'mongodb';
import { AdminColourInventoryService } from '../src/access/admin-colour-inventory.service';
import { BusinessService } from '../src/business/business.service';
import { AppDatabaseService } from '../src/database/app-database.service';
import { ConnectionRegistryService } from '../src/database/connection-registry.service';
import type { OrderDoc } from '../src/order/order.types';
import { B2bStockService } from '../src/stock/b2b-stock.service';
import { ColourStockService } from '../src/stock/colour-stock.service';
import { StorefrontService } from '../src/storefront/storefront.service';

describe('multi-database business service', () => {
  let server: MongoMemoryServer;
  let registry: ConnectionRegistryService;
  let service: BusinessService;
  let storefront: StorefrontService;
  let stock: B2bStockService;
  let colourStock: ColourStockService;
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
    colourStock = new ColourStockService(appDb);
    stock = new B2bStockService(registry, appDb, colourStock);
    storefront = new StorefrontService(registry, {} as never, {} as never, stock, colourStock);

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
    const warehouseStock = new B2bStockService(warehouseRegistry, appDb, colourStock);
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

  it('posts bundled order stock to central as quantity × pcsPerBundle pieces', async () => {
    const db = await registry.database('one');
    const productId = new ObjectId();
    await db.collection('products').insertOne({
      _id: productId,
      sku: 'SKU-BND',
      itemName: 'Bundled Suit',
      sellingPrice: 100,
      bundlePieces: 6,
      isActive: true,
      isAddedInB2B: true,
    });
    await db.collection('inventoryledgerentries').insertOne({
      sku: 'SKU-BND',
      qtyDelta: 60,
      locationKind: 'store',
      storeId: 'store-001',
      sourceType: 'Seed',
      sourceId: 'seed-sku-bnd',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const orders = appClient.db().collection('orders');
    const now = new Date();
    // 2 bundles × 6 pcs/bundle must post 12 pieces to the central ledger and bill.
    const inserted = await orders.insertOne({
      orderNo: 'ORD-2612-0200',
      invoiceNo: '',
      status: 'paid',
      customer: {
        name: 'Bundle Buyer',
        email: 'bundle-buyer@example.com',
        phone: '9555555555',
        address: '5 Market Road',
        city: 'Hyderabad',
        state: 'Telangana',
        stateCode: '36',
        pincode: '500001',
      },
      lines: [
        {
          productId: String(productId),
          databaseKey: 'one',
          name: 'Bundled Suit',
          sku: 'SKU-BND',
          hsn: '6204',
          quantity: 2,
          bundlePieces: 6,
          totalPieces: 12,
          unitPrice: 100,
          mrp: 100,
          amount: 1200,
        },
      ],
      subtotal: 1200,
      isInterState: false,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      taxTotal: 0,
      grandTotal: 1200,
      payment: { gateway: 'razorpay', orderId: 'rzp_order_b', paymentId: 'pay_b', amountPaid: 1200, status: 'paid', paidAt: now },
      customerEmailSent: false,
      adminEmailSent: false,
      createdAt: now,
      updatedAt: now,
    });
    const load = async () => (await orders.findOne({ _id: inserted.insertedId })) as unknown as OrderDoc;

    assert.deepEqual(await stock.deductForOrder(await load()), { ok: true, skipped: false, failed: [] });
    assert.equal(await stock.availableBySku('one', ['SKU-BND']).then((map) => map.get('SKU-BND')), 48);

    const invoice = await db.collection('store_invoices').findOne({ sourceEventId: 'b2b-order:ORD-2612-0200:one' });
    assert.ok(invoice);
    const payload = invoice!.payload as { lines: Array<{ qty: number; sku: string }> };
    assert.equal(payload.lines[0].sku, 'SKU-BND');
    assert.equal(payload.lines[0].qty, 12);

    const ledger = await db
      .collection('inventoryledgerentries')
      .findOne({ sourceType: 'StoreInvoicePosted', sourceId: 'b2b-order:ORD-2612-0200:one', sku: 'SKU-BND' });
    assert.equal(ledger?.qtyDelta, -12);

    // Restock still converts bundles → pieces from the product, even if totalPieces on the order is wrong.
    await orders.updateOne(
      { _id: inserted.insertedId },
      { $set: { status: 'cancelled', 'lines.0.totalPieces': 2 } },
    );
    assert.deepEqual(await stock.restockForOrder(await load()), { ok: true, skipped: false, failed: [] });
    assert.equal(await stock.availableBySku('one', ['SKU-BND']).then((map) => map.get('SKU-BND')), 60);
    const restored = await db
      .collection('inventoryledgerentries')
      .findOne({ sourceType: 'StoreInvoiceDeleted', sourceId: 'b2b-order-cancel:ORD-2612-0200:one', sku: 'SKU-BND' });
    assert.equal(restored?.qtyDelta, 12);
  });

  it('keeps colour-wise stock per colour through set, import, order and cancel', async () => {
    // The app database creates these indexes at startup; this stand-in does not.
    const app = appClient.db();
    await app
      .collection('b2b_colour_stock')
      .createIndex({ databaseKey: 1, sku: 1, colourId: 1 }, { unique: true });
    await app
      .collection('b2b_colour_stock_movements')
      .createIndex({ eventKey: 1 }, { unique: true, partialFilterExpression: { eventKey: { $type: 'string' } } });
    await app.collection('b2b_colours').createIndex({ databaseKey: 1, nameKey: 1 }, { unique: true });

    const db = await registry.database('one');
    const red = new ObjectId();
    const blue = new ObjectId();
    await db.collection('colours').insertMany([
      { _id: red, code: 'clr-red', name: 'Red', hexCode: '#ff0000', isActive: true },
      { _id: blue, code: 'clr-blue', name: 'Blue', hexCode: '#0000ff', isActive: true },
    ]);
    const productId = new ObjectId();
    await db.collection('products').insertOne({
      _id: productId,
      sku: 'SKU-C',
      itemName: 'Colour Saree',
      sellingPrice: 10,
      bundlePieces: 6,
      colourIds: [red, blue],
      mediaItems: [{ url: '/api/media/files/products/sku-c.webp' }],
      isActive: true,
      isAddedInB2B: true,
    });
    await db.collection('inventoryledgerentries').insertOne({
      sku: 'SKU-C',
      qtyDelta: 100,
      locationKind: 'store',
      storeId: 'store-001',
      sourceType: 'Seed',
      sourceId: 'seed-sku-c',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const qty = async (colourId: ObjectId) =>
      (await colourStock.rowsForSku('one', 'SKU-C')).find((row) => row.colourId === String(colourId))?.qtyPieces;
    const ledger = async () => (await stock.availableBySku('one', ['SKU-C'])).get('SKU-C');

    // Not tracked yet: SKU-level behaviour only.
    assert.equal((await colourStock.rowsForSku('one', 'SKU-C')).length, 0);
    assert.deepEqual((await storefront.detail('one', String(productId))).colours, []);

    // Set quantities per colour; repeating the same values changes nothing.
    const product = await colourStock.loadProduct(db, String(productId), 'one');
    assert.deepEqual(product.colours.map((colour) => colour.name).sort(), ['Blue', 'Red']);
    const first = await colourStock.setQuantities('one', product, [
      { colourId: String(red), qtyPieces: 48 },
      { colourId: String(blue), qtyPieces: 24 },
    ]);
    assert.deepEqual(first, { updated: 2, unchanged: 0 });
    const again = await colourStock.setQuantities('one', product, [{ colourId: String(red), qtyPieces: 48 }]);
    assert.deepEqual(again, { updated: 0, unchanged: 1 });
    await assert.rejects(
      colourStock.setQuantities('one', product, [{ colourId: String(new ObjectId()), qtyPieces: 1 }]),
      /does not belong/,
    );

    // Add / remove never goes below zero.
    const redRef = product.colours.find((colour) => colour.name === 'Red')!;
    await colourStock.adjust('one', product, redRef, -8, { note: 'damaged' });
    assert.equal(await qty(red), 40);
    await assert.rejects(colourStock.adjust('one', product, redRef, -1000), /Not enough Red stock/);
    assert.equal(await qty(red), 40);

    // The storefront shows per-colour bundles, capped by the SKU stock.
    const offer = await storefront.detail('one', String(productId));
    assert.equal(offer.colours.length, 2);
    assert.equal(offer.colours.find((colour) => colour.name === 'Red')?.availableBundles, 6);
    assert.equal(offer.colours.find((colour) => colour.name === 'Blue')?.availableBundles, 4);
    assert.equal(offer.availableBundles, 10);

    // A paid order for one colour takes pieces from that colour and from the SKU.
    const orders = app.collection('orders');
    const now = new Date();
    const inserted = await orders.insertOne({
      orderNo: 'ORD-2612-0100',
      invoiceNo: '',
      status: 'paid',
      customer: {
        name: 'Colour Buyer',
        email: 'colour-buyer@example.com',
        phone: '9444444444',
        address: '4 Market Road',
        city: 'Hyderabad',
        state: 'Telangana',
        stateCode: '36',
        pincode: '500001',
      },
      lines: [
        {
          productId: String(productId),
          databaseKey: 'one',
          name: 'Colour Saree - Red',
          sku: 'SKU-C',
          colourId: String(red),
          colourName: 'Red',
          hsn: '6204',
          quantity: 2,
          bundlePieces: 6,
          totalPieces: 12,
          unitPrice: 60,
          mrp: 60,
          amount: 120,
        },
      ],
      subtotal: 120,
      isInterState: false,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      taxTotal: 0,
      grandTotal: 120,
      payment: { gateway: 'razorpay', orderId: 'rzp_order_c', paymentId: 'pay_c', amountPaid: 120, status: 'paid', paidAt: now },
      customerEmailSent: false,
      adminEmailSent: false,
      createdAt: now,
      updatedAt: now,
    });
    const load = async () => (await orders.findOne({ _id: inserted.insertedId })) as unknown as OrderDoc;

    assert.deepEqual(await stock.deductForOrder(await load()), { ok: true, skipped: false, failed: [] });
    assert.equal(await ledger(), 88);
    assert.equal(await qty(red), 28);
    assert.equal(await qty(blue), 24);

    // Replaying the colour deduction directly is a no-op.
    await colourStock.deductForOrder('one', 'ORD-2612-0100', (await load()).lines);
    assert.equal(await qty(red), 28);
    assert.equal(await app.collection('b2b_colour_stock_movements').countDocuments({ type: 'order' }), 1);

    // Cancelling gives the pieces back to the same colour, once.
    await orders.updateOne({ _id: inserted.insertedId }, { $set: { status: 'cancelled' } });
    assert.deepEqual(await stock.restockForOrder(await load()), { ok: true, skipped: false, failed: [] });
    assert.equal(await ledger(), 100);
    assert.equal(await qty(red), 40);
    await colourStock.restockForOrder('one', 'ORD-2612-0100', (await load()).lines);
    assert.equal(await qty(red), 40);
    assert.equal(await app.collection('b2b_colour_stock_movements').countDocuments({ type: 'restock' }), 1);

    // Import: colour + quantity rows, unknown colours / SKUs are skipped with a reason.
    const admin = new AdminColourInventoryService(registry, stock, colourStock);
    const imported = await admin.import({
      databaseKey: 'one',
      items: [
        { sku: 'SKU-C', colour: 'red', quantity: 60, pcsPerBundle: 12 },
        { sku: 'SKU-C', colour: 'Purple', quantity: 5 },
        { sku: 'NOPE', colour: 'Red', quantity: 1 },
      ],
    });
    // "Purple" does not exist yet: it is created in the B2B colour list and mapped.
    assert.equal(imported.updated.length, 2);
    assert.deepEqual(imported.updated[0], { sku: 'SKU-C', colour: 'Red', quantity: 60, previous: 40 });
    assert.deepEqual(imported.updated[1], { sku: 'SKU-C', colour: 'Purple', quantity: 5, previous: 0 });
    assert.deepEqual(imported.createdColours, ['Purple']);
    assert.deepEqual(imported.skipped.map((item) => item.reason), ['SKU not found']);
    assert.equal(imported.bundleUpdated, 1);
    assert.equal(await qty(red), 60);
    // It lives in the B2B collection only; the central colours collection is untouched.
    assert.equal(await app.collection('b2b_colours').countDocuments({ name: 'Purple', databaseKey: 'one' }), 1);
    assert.equal(await db.collection('colours').countDocuments({ name: 'Purple' }), 0);

    // Creating an existing colour (any case) returns it instead of making a duplicate.
    const repeatColour = await admin.createColour({ databaseKey: 'one', name: ' purple ' });
    assert.equal(repeatColour.created, false);
    assert.equal(repeatColour.colour.name, 'Purple');
    const centralColour = await admin.createColour({ databaseKey: 'one', name: 'RED' });
    assert.equal(centralColour.created, false);
    assert.equal(centralColour.colour.colourId, String(red));
    const teal = await admin.createColour({ databaseKey: 'one', name: 'Teal', hexCode: '#008080' });
    assert.equal(teal.created, true);
    assert.equal(teal.colour.hexCode, '#008080');
    await assert.rejects(admin.createColour({ databaseKey: 'one', name: 'Bad', hexCode: 'teal' }), /#aabbcc/);

    const listed = await admin.list({ databaseKey: 'one', search: 'SKU-C', page: 1, limit: 40 });
    assert.equal(listed.data.length, 1);
    assert.equal(listed.data[0].bundlePieces, 12);
    assert.equal(listed.data[0].allocatedPieces, 89);
    assert.equal(listed.data[0].stockPieces, 100);
    assert.equal(listed.data[0].unallocatedPieces, 11);
    assert.ok(listed.colourOptions.some((colour) => colour.name === 'Teal'));

    // "Replace all colours": listed SKUs have every colour not in the file set to 0.
    const replaced = await admin.import({
      databaseKey: 'one',
      replaceMissing: true,
      items: [{ sku: 'SKU-C', colour: 'Blue', quantity: 30 }],
    });
    assert.equal(replaced.skipped.length, 0);
    assert.equal(await qty(blue), 30);
    assert.equal(await qty(red), 0);

    // Real inventory with no colours yet is listed and can be mapped to any colour in the list.
    await db.collection('products').insertOne({
      sku: 'SKU-PLAIN',
      itemName: 'Plain Saree',
      bundlePieces: 1,
      isActive: true,
    });
    await db.collection('inventoryledgerentries').insertOne({
      sku: 'SKU-PLAIN',
      qtyDelta: 20,
      locationKind: 'store',
      storeId: 'store-001',
      sourceType: 'Seed',
      sourceId: 'seed-sku-plain',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const unmapped = await admin.list({
      databaseKey: 'one',
      mapping: 'unmapped',
      stock: 'in_stock',
      page: 1,
      limit: 40,
    });
    const plain = unmapped.data.find((item) => item.sku === 'SKU-PLAIN');
    assert.ok(plain);
    assert.equal(plain.stockPieces, 20);
    assert.equal(plain.tracked, false);
    assert.ok(!unmapped.data.some((item) => item.sku === 'SKU-C'));
    assert.ok(unmapped.colourOptions.some((colour) => colour.name === 'Red'));
    await admin.setProduct(plain.id, {
      databaseKey: 'one',
      items: [{ colourId: String(blue), qtyPieces: 15 }],
    });
    const mapped = await admin.list({ databaseKey: 'one', mapping: 'mapped', page: 1, limit: 40 });
    assert.deepEqual(
      mapped.data.map((item) => item.sku).sort(),
      ['SKU-C', 'SKU-PLAIN'],
    );
    assert.equal(mapped.data.find((item) => item.sku === 'SKU-PLAIN')?.unallocatedPieces, 5);

    const exported = await admin.export('one');
    assert.deepEqual(
      exported.data.filter((row) => row.sku === 'SKU-C').map((row) => [row.colour, row.quantity]).sort(),
      [['Blue', 30], ['Purple', 0], ['Red', 0]],
    );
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
    stock = new B2bStockService(registry, appDb, colourStock);
    storefront = new StorefrontService(registry, {} as never, {} as never, stock, colourStock);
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
