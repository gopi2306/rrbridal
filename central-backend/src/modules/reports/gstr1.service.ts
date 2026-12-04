import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  CompanyProfile,
  CompanyProfileDocument,
  COMPANY_PROFILE_KEY,
} from '../company-profile/schemas/company-profile.schema';
import { CustomerDocument, Customer } from '../customers/schemas/customer.schema';
import { resolveBillsListDateRange } from '../dashboard/store-sales-payload.util';
import { StoreInvoice, StoreInvoiceDocument } from '../store-sales/schemas/store-invoice.schema';
import {
  StoreSaleReturn,
  StoreSaleReturnDocument,
} from '../store-sales/schemas/store-sale-return.schema';
import { Gstr1QueryDto } from './dto/gstr1-query.dto';
import {
  classifyGstr1Workbook,
  type Gstr1CustomerMaster,
  type InvoiceSourceDoc,
  resolveCompanyContext,
  type ReturnSourceDoc,
} from './gstr1.classify.util';
import { buildSalePayloadTimeFilter, readSalesCustomerDetails } from './gst-report.util';
import type { Gstr1Workbook } from './gstr1.types';

@Injectable()
export class Gstr1Service {
  constructor(
    @InjectModel(StoreInvoice.name) private readonly invoiceModel: Model<StoreInvoiceDocument>,
    @InjectModel(StoreSaleReturn.name) private readonly returnModel: Model<StoreSaleReturnDocument>,
    @InjectModel(CompanyProfile.name) private readonly companyModel: Model<CompanyProfileDocument>,
    @InjectModel(Customer.name) private readonly customerModel: Model<CustomerDocument>,
  ) {}

  async buildWorkbook(query: Gstr1QueryDto): Promise<Gstr1Workbook> {
    const range = this.resolveRange(query);
    const storeId = query.storeId?.trim() || undefined;
    const filter = buildSalePayloadTimeFilter(range, storeId);

    const [invoices, returns, companyDoc] = await Promise.all([
      this.invoiceModel.find(filter).lean(),
      this.returnModel.find(filter).lean(),
      this.companyModel.findOne({ settingsKey: COMPANY_PROFILE_KEY }).lean(),
    ]);

    const customers = await this.loadCustomerMasters(invoices, returns);

    const company = resolveCompanyContext({
      ...(companyDoc?.gstin != null ? { gstin: companyDoc.gstin } : {}),
      ...(companyDoc?.state != null ? { state: companyDoc.state } : {}),
    });

    return classifyGstr1Workbook({
      invoices: invoices as InvoiceSourceDoc[],
      returns: returns as ReturnSourceDoc[],
      company,
      from: range.fromYmd,
      to: range.toYmd,
      customers,
      ...(storeId ? { storeId } : {}),
    });
  }

  /** Live customer master status, keyed by customerCode, for every customer referenced in range. */
  private async loadCustomerMasters(
    documents: Array<{ payload?: unknown }>,
    returnDocuments: Array<{ payload?: unknown }>,
  ): Promise<Map<string, Gstr1CustomerMaster>> {
    const codes = new Set<string>();
    for (const doc of [...documents, ...returnDocuments]) {
      const payload = doc.payload;
      if (!payload || typeof payload !== 'object') continue;
      const code = readSalesCustomerDetails(payload as Record<string, unknown>).customerCode;
      if (code) codes.add(code.trim());
    }

    const out = new Map<string, Gstr1CustomerMaster>();
    if (codes.size === 0) return out;

    const rows = await this.customerModel
      .find({ customerCode: { $in: [...codes] } })
      .select('customerCode customerType gstin gstinValidated')
      .lean();
    for (const row of rows) {
      const code = (row.customerCode ?? '').trim();
      if (!code) continue;
      out.set(code, {
        customerType: row.customerType ?? null,
        gstin: row.gstin ?? null,
        gstinValidated: row.gstinValidated ?? null,
      });
    }
    return out;
  }

  private resolveRange(query: Gstr1QueryDto) {
    try {
      return resolveBillsListDateRange(query.from, query.to);
    } catch {
      throw new BadRequestException('Invalid from or to date');
    }
  }
}
