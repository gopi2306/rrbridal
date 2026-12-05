import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Collection, Db, Document, MongoClient } from 'mongodb';

const DEFAULT_URI = 'mongodb://localhost:27017/b2b_app';

@Injectable()
export class AppDatabaseService implements OnModuleInit, OnApplicationShutdown {
  private client?: MongoClient;
  private db?: Db;

  async onModuleInit() {
    const uri = process.env.B2B_APP_MONGO_URI?.trim() || DEFAULT_URI;
    this.client = await MongoClient.connect(uri, {
      appName: 'rr-bridal-b2b-app',
      maxPoolSize: Number(process.env.B2B_MONGO_MAX_POOL_SIZE ?? 10),
      serverSelectionTimeoutMS: Number(process.env.B2B_MONGO_TIMEOUT_MS ?? 5_000),
    });
    this.db = this.client.db();
    await this.ensureIndexes();
  }

  async onApplicationShutdown() {
    await this.client?.close();
  }

  collection<T extends Document>(name: string): Collection<T> {
    if (!this.db) throw new Error('B2B application database is not connected');
    return this.db.collection<T>(name);
  }

  private async ensureIndexes() {
    if (!this.db) return;
    await Promise.all([
      this.db.collection('access_requests').createIndex({ email: 1 }, { unique: true }),
      this.db.collection('access_requests').createIndex({ status: 1, createdAt: -1 }),
      this.db.collection('access_sessions').createIndex({ tokenHash: 1 }, { unique: true }),
      this.db.collection('access_sessions').createIndex({ email: 1 }),
      this.db.collection('access_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db.collection('admin_sessions').createIndex({ tokenHash: 1 }, { unique: true }),
      this.db.collection('admin_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db.collection('rate_limits').createIndex({ key: 1 }, { unique: true }),
      this.db.collection('enquiry_logs').createIndex({ createdAt: -1 }),
      this.db.collection('enquiry_logs').createIndex({ requestId: 1 }),
      this.db.collection('storefront_users').createIndex({ email: 1 }, { unique: true }),
      this.db.collection('storefront_users').createIndex({ phone: 1 }, { unique: true }),
      this.db.collection('auth_otps').createIndex({ email: 1, purpose: 1 }),
      this.db.collection('auth_otps').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.db.collection('admin_staff').createIndex({ email: 1 }, { unique: true }),
      this.db
        .collection('b2b_colour_stock')
        .createIndex({ databaseKey: 1, sku: 1, colourId: 1 }, { unique: true }),
      this.db.collection('b2b_colour_stock').createIndex({ databaseKey: 1, productId: 1 }),
      this.db
        .collection('b2b_colour_stock_movements')
        .createIndex({ eventKey: 1 }, { unique: true, partialFilterExpression: { eventKey: { $type: 'string' } } }),
      this.db
        .collection('b2b_colour_stock_movements')
        .createIndex({ databaseKey: 1, sku: 1, colourId: 1, createdAt: -1 }),
      this.db.collection('b2b_colours').createIndex({ databaseKey: 1, nameKey: 1 }, { unique: true }),
    ]);
  }
}
