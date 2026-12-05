import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { AccessService } from './access/access.service';
import { AdminCatalogueService } from './access/admin-catalogue.service';
import { AdminPortalController } from './access/admin-portal.controller';
import { AdminSessionGuard } from './access/admin-session.guard';
import { StorefrontAccessController } from './access/storefront-access.controller';
import { StorefrontAccessGuard } from './access/storefront-access.guard';
import {
  AdminContentController,
  ContentMediaController,
  StorefrontContentController,
} from './content/content.controller';
import { ContentService } from './content/content.service';
import { BusinessController } from './business/business.controller';
import { BusinessService } from './business/business.service';
import { AppDatabaseService } from './database/app-database.service';
import { ConnectionRegistryService } from './database/connection-registry.service';
import { MailService } from './mail/mail.service';
import { QuotationService } from './quotation/quotation.service';
import { ADMIN_API_KEY, AdminApiKeyGuard } from './security/admin-api-key.guard';
import { StorefrontController } from './storefront/storefront.controller';
import { StorefrontService } from './storefront/storefront.service';
import { TaxInvoiceService } from './invoice/tax-invoice.service';
import { PaymentReceiptService } from './invoice/payment-receipt.service';
import { OrderService } from './order/order.service';
import { OrderController } from './order/order.controller';
import { B2bStockService } from './stock/b2b-stock.service';
import { ColourStockService } from './stock/colour-stock.service';
import { AdminColourInventoryService } from './access/admin-colour-inventory.service';
import { AdminColourInventoryController } from './access/admin-colour-inventory.controller';

const publicPath = join(process.cwd(), 'public');
const serveFrontend = existsSync(join(publicPath, 'index.html'));

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ...(serveFrontend
      ? [
          ServeStaticModule.forRoot({
            rootPath: publicPath,
            exclude: ['/api{/*path}'],
          }),
        ]
      : []),
  ],
  controllers: [
    StorefrontAccessController,
    StorefrontContentController,
    StorefrontController,
    AdminPortalController,
    AdminColourInventoryController,
    AdminContentController,
    ContentMediaController,
    BusinessController,
    OrderController,
  ],
  providers: [
    ConnectionRegistryService,
    AppDatabaseService,
    MailService,
    AccessService,
    ContentService,
    B2bStockService,
    ColourStockService,
    AdminColourInventoryService,
    AdminCatalogueService,
    BusinessService,
    QuotationService,
    StorefrontService,
    TaxInvoiceService,
    PaymentReceiptService,
    OrderService,
    AdminApiKeyGuard,
    AdminSessionGuard,
    StorefrontAccessGuard,
    {
      provide: ADMIN_API_KEY,
      useFactory: () => {
        const key = process.env.B2B_ADMIN_API_KEY?.trim() ?? '';
        if (key.length < 24) {
          throw new Error('B2B_ADMIN_API_KEY must contain at least 24 characters');
        }
        return key;
      },
    },
  ],
})
export class AppModule {}
