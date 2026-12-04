import { roundMoney } from '../../common/money.util';
import { readNumber, readString } from '../dashboard/store-sales-payload.util';
import { stateCodeFromGstin } from '../gst-lookup/gst-lookup.mapper';
import { deriveCustomerType } from '../customers/customer-compliance.util';
import {
  formatDocumentDateYmd,
  GstDocumentContext,
  GstLineContribution,
  parseInvoiceGstLines,
  parseReturnGstLines,
  readSalesCustomerDetails,
  SalesCustomerDetails,
} from './gst-report.util';
import { B2CL_INVOICE_VALUE_THRESHOLD, GSTR1_COLUMNS, GSTR1_SHEET_NAMES } from './gstr1.sheets';
import type { Gstr1CompanyContext, Gstr1Row, Gstr1Workbook } from './gstr1.types';

const STATE_BY_CODE: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

export function stateNameFromCode(code: string | undefined | null): string {
  const c = (code ?? '').trim();
  if (/^\d{2}$/.test(c)) return STATE_BY_CODE[c] ?? '';
  return '';
}

export function formatPlaceOfSupply(code: string, name: string): string {
  const c = (code ?? '').trim();
  const n = (name ?? '').trim();
  if (c && n) return `${c}-${n}`;
  if (c) return c;
  return n;
}

export function resolveCompanyContext(profile: {
  gstin?: string | null;
  state?: string | null;
}): Gstr1CompanyContext {
  const gstin = (profile.gstin ?? '').trim().toUpperCase();
  const stateCode = stateCodeFromGstin(gstin);
  const fromGstin = stateNameFromCode(stateCode);
  const stateName = (profile.state ?? '').trim() || fromGstin;
  return {
    gstin,
    stateName,
    stateCode: stateCode || Object.entries(STATE_BY_CODE).find(([, n]) => n === stateName)?.[0] || '',
  };
}

export function resolvePlaceOfSupply(opts: {
  customerGstin?: string;
  isInterState?: boolean;
  company: Gstr1CompanyContext;
}): string {
  const fromRecipient = stateCodeFromGstin(opts.customerGstin);
  if (fromRecipient) {
    return formatPlaceOfSupply(fromRecipient, stateNameFromCode(fromRecipient));
  }
  if (!opts.isInterState) {
    return formatPlaceOfSupply(opts.company.stateCode, opts.company.stateName);
  }
  // Interstate without recipient GSTIN: PoS is outside the supplier state — leave code blank, label Other.
  return formatPlaceOfSupply('', 'Other Territory');
}

function buildDocumentContext(opts: {
  documentKey: string;
  documentType: GstDocumentContext['documentType'];
  documentNo: string;
  documentDate: string;
  storeId?: string;
  customerCode?: string;
  customerName?: string;
  customerPhone?: string;
  customerGstin?: string;
  isInterState?: boolean;
}): GstDocumentContext {
  const context: GstDocumentContext = {
    documentKey: opts.documentKey,
    documentType: opts.documentType,
    documentNo: opts.documentNo,
    documentDate: opts.documentDate,
  };
  if (opts.storeId) context.storeId = opts.storeId;
  if (opts.customerCode) context.customerCode = opts.customerCode;
  if (opts.customerName) context.customerName = opts.customerName;
  if (opts.customerPhone) context.customerPhone = opts.customerPhone;
  if (opts.customerGstin) context.customerGstin = opts.customerGstin;
  if (opts.isInterState) context.isInterState = true;
  return context;
}

function money(n: number): number {
  return roundMoney(n);
}

function excelDate(ymd: string): string {
  // Keep ISO yyyy-mm-dd; Excel export can leave as text for portal tools.
  return ymd;
}

type RateBucket = {
  rate: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  qty: number;
  totalInclusive: number;
  hsn: string;
};

function groupLinesByRate(lines: GstLineContribution[]): RateBucket[] {
  const map = new Map<number, RateBucket>();
  for (const line of lines) {
    const rate = line.gstPercent;
    const existing = map.get(rate);
    if (!existing) {
      map.set(rate, {
        rate,
        taxableValue: money(Math.abs(line.taxableAmount)),
        cgstAmount: money(Math.abs(line.cgstAmount)),
        sgstAmount: money(Math.abs(line.sgstAmount)),
        igstAmount: money(Math.abs(line.igstAmount)),
        qty: money(Math.abs(line.qty)),
        totalInclusive: money(Math.abs(line.totalInclusive)),
        hsn: line.hsn && line.hsn !== 'UNKNOWN' ? line.hsn : '',
      });
      continue;
    }
    existing.taxableValue = money(existing.taxableValue + Math.abs(line.taxableAmount));
    existing.cgstAmount = money(existing.cgstAmount + Math.abs(line.cgstAmount));
    existing.sgstAmount = money(existing.sgstAmount + Math.abs(line.sgstAmount));
    existing.igstAmount = money(existing.igstAmount + Math.abs(line.igstAmount));
    existing.qty = money(existing.qty + Math.abs(line.qty));
    existing.totalInclusive = money(existing.totalInclusive + Math.abs(line.totalInclusive));
    if (!existing.hsn && line.hsn && line.hsn !== 'UNKNOWN') existing.hsn = line.hsn;
  }
  return [...map.values()].sort((a, b) => a.rate - b.rate);
}

function invoiceValueFromPayload(payload: Record<string, unknown>, lines: GstLineContribution[]): number {
  const payable = readNumber(payload.payable);
  if (payable > 0) return money(payable);
  const grand = readNumber(payload.grandTotal);
  if (grand > 0) return money(grand);
  return money(lines.reduce((s, l) => s + Math.abs(l.totalInclusive), 0));
}

function isCancelledPayload(payload: Record<string, unknown>): boolean {
  const status = (readString(payload.status) ?? '').toLowerCase();
  return status === 'void' || status === 'cancelled' || status === 'canceled';
}

export type InvoiceSourceDoc = {
  _id?: unknown;
  invoiceNo?: string;
  storeId?: string;
  payload?: unknown;
  createdAt?: Date;
};

export type ReturnSourceDoc = {
  _id?: unknown;
  returnNo?: string;
  storeId?: string;
  kind?: string;
  payload?: unknown;
  createdAt?: Date;
};

export type Gstr1CustomerMaster = {
  customerType?: string | null;
  gstin?: string | null;
  gstinValidated?: boolean | null;
};

/**
 * A GSTIN on a bill is only reported as a registered recipient (B2B / CDNR) when the
 * customer master confirms it: registered type and GSTIN validated. Otherwise the bill is
 * treated as unregistered (B2CS / B2CL / CDNUR) and the GSTIN is dropped from the row.
 * Missing master record or no customerCode also counts as unregistered.
 */
export function resolveGstr1Recipient(
  details: SalesCustomerDetails,
  customers: ReadonlyMap<string, Gstr1CustomerMaster>,
): SalesCustomerDetails {
  if (!details.customerGstin) return details;
  const code = (details.customerCode ?? '').trim();
  const master = code ? customers.get(code) : undefined;
  const validatedRegistered =
    !!master &&
    deriveCustomerType({
      ...(master.customerType != null ? { customerType: master.customerType } : {}),
      ...(master.gstin != null ? { gstin: master.gstin } : {}),
    }) === 'registered' &&
    master.gstinValidated === true;
  if (validatedRegistered) return details;
  const out: SalesCustomerDetails = { ...details };
  delete out.customerGstin;
  return out;
}

export function classifyGstr1Workbook(input: {
  invoices: InvoiceSourceDoc[];
  returns: ReturnSourceDoc[];
  company: Gstr1CompanyContext;
  from: string;
  to: string;
  customers?: ReadonlyMap<string, Gstr1CustomerMaster>;
  storeId?: string;
}): Gstr1Workbook {
  const customers: ReadonlyMap<string, Gstr1CustomerMaster> = input.customers ?? new Map();
  const sheets = emptySheets();
  const invoiceByNo = new Map<string, InvoiceSourceDoc>();
  const b2csAccumulator = new Map<
    string,
    { placeOfSupply: string; rate: number; taxableValue: number }
  >();
  const hsnAccumulator = new Map<string, HsnAcc>();
  const exempAccumulator = {
    interstateRegisteredNil: 0,
    intrastateRegisteredNil: 0,
    interstateUnregisteredNil: 0,
    intrastateUnregisteredNil: 0,
  };

  for (const inv of input.invoices) {
    const payload =
      inv.payload && typeof inv.payload === 'object' ? (inv.payload as Record<string, unknown>) : {};
    const invoiceNo = (inv.invoiceNo || readString(payload.billNo) || '').trim();
    if (invoiceNo) invoiceByNo.set(invoiceNo.toUpperCase(), inv);

    if (isCancelledPayload(payload)) continue;

    const customer = resolveGstr1Recipient(readSalesCustomerDetails(payload), customers);
    const isInterState = payload.isInterState === true;
    const documentDate = formatDocumentDateYmd(
      payload.billDate ?? payload.createdAtUtc,
      inv.createdAt,
    );
    const doc = buildDocumentContext({
      documentKey: String(inv._id ?? invoiceNo),
      documentType: 'invoice',
      documentNo: invoiceNo,
      documentDate,
      ...(inv.storeId ? { storeId: inv.storeId } : {}),
      ...(customer.customerCode ? { customerCode: customer.customerCode } : {}),
      ...(customer.customerName ? { customerName: customer.customerName } : {}),
      ...(customer.customerPhone ? { customerPhone: customer.customerPhone } : {}),
      ...(customer.customerGstin ? { customerGstin: customer.customerGstin } : {}),
      ...(isInterState ? { isInterState: true } : {}),
    });
    const lines = parseInvoiceGstLines(payload, doc);
    if (lines.length === 0) continue;

    const invoiceValue = invoiceValueFromPayload(payload, lines);
    const placeOfSupply = resolvePlaceOfSupply({
      ...(customer.customerGstin ? { customerGstin: customer.customerGstin } : {}),
      isInterState,
      company: input.company,
    });
    const buckets = groupLinesByRate(lines);

    if (customer.customerGstin) {
      for (const b of buckets) {
        sheets['b2b,sez,de'].push({
          'GSTIN/UIN of Recipient': customer.customerGstin,
          'Receiver Name': customer.customerName ?? '',
          'Invoice Number': invoiceNo,
          'Invoice date': excelDate(documentDate),
          'Invoice Value': invoiceValue,
          'Place Of Supply': placeOfSupply,
          'Reverse Charge': 'N',
          'Applicable % of Tax Rate': '',
          'Invoice Type': 'Regular B2B',
          'E-Commerce GSTIN': '',
          Rate: b.rate,
          'Taxable Value': b.taxableValue,
          'Cess Amount': 0,
        });
      }
    } else if (isInterState && invoiceValue > B2CL_INVOICE_VALUE_THRESHOLD) {
      for (const b of buckets) {
        sheets.b2cl.push({
          'Invoice Number': invoiceNo,
          'Invoice date': excelDate(documentDate),
          'Invoice Value': invoiceValue,
          'Place Of Supply': placeOfSupply,
          'Applicable % of Tax Rate': '',
          Rate: b.rate,
          'Taxable Value': b.taxableValue,
          'Cess Amount': 0,
          'E-Commerce GSTIN': '',
        });
      }
    } else {
      // B2CS: summarise later by place + rate
      for (const b of buckets) {
        const key = `${placeOfSupply}|${b.rate}`;
        const existing = b2csAccumulator.get(key);
        if (!existing) {
          b2csAccumulator.set(key, {
            placeOfSupply,
            rate: b.rate,
            taxableValue: b.taxableValue,
          });
        } else {
          existing.taxableValue = money(existing.taxableValue + b.taxableValue);
        }
      }
    }

    // HSN + exemp from invoice lines
    accumulateHsn(lines, hsnAccumulator);
    accumulateExemp(lines, exempAccumulator);
  }

  // Flush B2CS
  for (const row of [...b2csAccumulator.values()].sort(
    (a, b) => a.placeOfSupply.localeCompare(b.placeOfSupply) || a.rate - b.rate,
  )) {
    sheets.b2cs.push({
      Type: 'OE',
      'Place Of Supply': row.placeOfSupply,
      'Applicable % of Tax Rate': '',
      Rate: row.rate,
      'Taxable Value': row.taxableValue,
      'Cess Amount': 0,
      'E-Commerce GSTIN': '',
    });
  }

  for (const ret of input.returns) {
    const payload =
      ret.payload && typeof ret.payload === 'object' ? (ret.payload as Record<string, unknown>) : {};
    if ((ret.kind ?? readString(payload.kind) ?? 'return') === 'exchange') {
      // Exchange replacement lines are outward supply on the new goods; treat return leg only for CDN.
    }
    const returnNo = (ret.returnNo || readString(payload.returnNo) || '').trim();
    const originalBillNo = (readString(payload.originalBillNo) || '').trim();
    const original = originalBillNo
      ? invoiceByNo.get(originalBillNo.toUpperCase())
      : undefined;
    const originalPayload =
      original?.payload && typeof original.payload === 'object'
        ? (original.payload as Record<string, unknown>)
        : {};
    const baseCustomer =
      readSalesCustomerDetails(payload).customerGstin || readSalesCustomerDetails(payload).customerName
        ? readSalesCustomerDetails(payload)
        : readSalesCustomerDetails(originalPayload);
    // Prefer GSTIN from original invoice when return payload lacks it.
    if (!baseCustomer.customerGstin) {
      const fromOriginal = readSalesCustomerDetails(originalPayload);
      if (fromOriginal.customerGstin) baseCustomer.customerGstin = fromOriginal.customerGstin;
      if (!baseCustomer.customerName && fromOriginal.customerName) {
        baseCustomer.customerName = fromOriginal.customerName;
      }
    }
    if (!baseCustomer.customerCode) {
      const originalCode = readSalesCustomerDetails(originalPayload).customerCode;
      if (originalCode) baseCustomer.customerCode = originalCode;
    }
    const customer = resolveGstr1Recipient(baseCustomer, customers);

    const isInterState =
      payload.isInterState === true || originalPayload.isInterState === true;
    const documentDate = formatDocumentDateYmd(
      payload.returnDate ?? payload.createdAtUtc,
      ret.createdAt,
    );
    const doc = buildDocumentContext({
      documentKey: String(ret._id ?? returnNo),
      documentType: 'return',
      documentNo: returnNo,
      documentDate,
      ...(ret.storeId ? { storeId: ret.storeId } : {}),
      ...(customer.customerCode ? { customerCode: customer.customerCode } : {}),
      ...(customer.customerName ? { customerName: customer.customerName } : {}),
      ...(customer.customerPhone ? { customerPhone: customer.customerPhone } : {}),
      ...(customer.customerGstin ? { customerGstin: customer.customerGstin } : {}),
      ...(isInterState ? { isInterState: true } : {}),
    });
    const lines = parseReturnGstLines(payload, doc);
    if (lines.length === 0) continue;

    const noteValue = money(lines.reduce((s, l) => s + Math.abs(l.totalInclusive), 0));
    const placeOfSupply = resolvePlaceOfSupply({
      ...(customer.customerGstin ? { customerGstin: customer.customerGstin } : {}),
      isInterState,
      company: input.company,
    });
    const buckets = groupLinesByRate(lines);
    const noteSupplyType = customer.customerGstin ? 'Regular B2B' : 'B2CS';

    if (customer.customerGstin) {
      for (const b of buckets) {
        sheets.cdnr.push({
          'GSTIN/UIN of Recipient': customer.customerGstin,
          'Receiver Name': customer.customerName ?? '',
          'Note Number': returnNo,
          'Note Date': excelDate(documentDate),
          'Note Type': 'C',
          'Place Of Supply': placeOfSupply,
          'Reverse Charge': 'N',
          'Note Supply Type': noteSupplyType,
          'Note Value': noteValue,
          'Applicable % of Tax Rate': '',
          Rate: b.rate,
          'Taxable Value': b.taxableValue,
          'Cess Amount': 0,
        });
      }
    } else {
      const urType =
        isInterState && noteValue > B2CL_INVOICE_VALUE_THRESHOLD ? 'B2CL' : 'B2CS';
      for (const b of buckets) {
        sheets.cdnur.push({
          'UR Type': urType,
          'Note Number': returnNo,
          'Note Date': excelDate(documentDate),
          'Note Type': 'C',
          'Place Of Supply': placeOfSupply,
          'Note Value': noteValue,
          'Applicable % of Tax Rate': '',
          Rate: b.rate,
          'Taxable Value': b.taxableValue,
          'Cess Amount': 0,
        });
      }
    }

    accumulateHsn(lines, hsnAccumulator);
    accumulateExemp(lines, exempAccumulator);
  }

  // HSN sheet
  for (const row of [...hsnAccumulator.values()].sort(
    (a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate,
  )) {
    sheets.hsn.push({
      HSN: row.hsn || 'UNKNOWN',
      Description: '',
      UQC: 'OTH',
      'Total Quantity': row.qty,
      'Total Value': row.totalInclusive,
      Rate: row.rate,
      'Taxable Value': row.taxableValue,
      'Integrated Tax Amount': row.igstAmount,
      'Central Tax Amount': row.cgstAmount,
      'State/UT Tax Amount': row.sgstAmount,
      'Cess Amount': 0,
    });
  }

  // Exemp sheet — fixed description categories
  sheets.exemp.push(
    {
      Description: 'Inter-State supplies to registered persons',
      'Nil Rated Supplies': exempAccumulator.interstateRegisteredNil,
      'Exempted (other than nil rated/non GST supply )': 0,
      'Non-GST supplies': 0,
    },
    {
      Description: 'Intra-State supplies to registered persons',
      'Nil Rated Supplies': exempAccumulator.intrastateRegisteredNil,
      'Exempted (other than nil rated/non GST supply )': 0,
      'Non-GST supplies': 0,
    },
    {
      Description: 'Inter-State supplies to unregistered persons',
      'Nil Rated Supplies': exempAccumulator.interstateUnregisteredNil,
      'Exempted (other than nil rated/non GST supply )': 0,
      'Non-GST supplies': 0,
    },
    {
      Description: 'Intra-State supplies to unregistered persons',
      'Nil Rated Supplies': exempAccumulator.intrastateUnregisteredNil,
      'Exempted (other than nil rated/non GST supply )': 0,
      'Non-GST supplies': 0,
    },
  );

  // Docs sheet
  sheets.docs.push(...buildDocsRows(input.invoices, input.returns));

  const meta: Gstr1Workbook['meta'] = {
    from: input.from,
    to: input.to,
    gstin: input.company.gstin,
    generatedAt: new Date().toISOString(),
  };
  if (input.storeId) meta.storeId = input.storeId;
  if (input.company.stateName) meta.companyState = input.company.stateName;

  return { meta, sheets };
}

function emptySheets(): Gstr1Workbook['sheets'] {
  const out = {} as Gstr1Workbook['sheets'];
  for (const name of GSTR1_SHEET_NAMES) out[name] = [];
  return out;
}

type HsnAcc = {
  hsn: string;
  rate: number;
  qty: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalInclusive: number;
};

function accumulateHsn(lines: GstLineContribution[], map: Map<string, HsnAcc>) {
  for (const line of lines) {
    const hsn = line.hsn && line.hsn !== 'UNKNOWN' ? line.hsn : '';
    const key = `${hsn}|${line.gstPercent}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        hsn,
        rate: line.gstPercent,
        qty: money(Math.abs(line.qty)),
        taxableValue: money(Math.abs(line.taxableAmount)),
        cgstAmount: money(Math.abs(line.cgstAmount)),
        sgstAmount: money(Math.abs(line.sgstAmount)),
        igstAmount: money(Math.abs(line.igstAmount)),
        totalInclusive: money(Math.abs(line.totalInclusive)),
      });
      continue;
    }
    existing.qty = money(existing.qty + Math.abs(line.qty));
    existing.taxableValue = money(existing.taxableValue + Math.abs(line.taxableAmount));
    existing.cgstAmount = money(existing.cgstAmount + Math.abs(line.cgstAmount));
    existing.sgstAmount = money(existing.sgstAmount + Math.abs(line.sgstAmount));
    existing.igstAmount = money(existing.igstAmount + Math.abs(line.igstAmount));
    existing.totalInclusive = money(existing.totalInclusive + Math.abs(line.totalInclusive));
  }
}

function accumulateExemp(
  lines: GstLineContribution[],
  acc: {
    interstateRegisteredNil: number;
    intrastateRegisteredNil: number;
    interstateUnregisteredNil: number;
    intrastateUnregisteredNil: number;
  },
) {
  for (const line of lines) {
    if (line.gstPercent > 0) continue;
    const taxable = money(Math.abs(line.taxableAmount));
    const registered = !!line.customerGstin;
    const inter = !!line.isInterState;
    if (registered && inter) acc.interstateRegisteredNil = money(acc.interstateRegisteredNil + taxable);
    else if (registered) acc.intrastateRegisteredNil = money(acc.intrastateRegisteredNil + taxable);
    else if (inter) acc.interstateUnregisteredNil = money(acc.interstateUnregisteredNil + taxable);
    else acc.intrastateUnregisteredNil = money(acc.intrastateUnregisteredNil + taxable);
  }
}

function buildDocsRows(
  invoices: InvoiceSourceDoc[],
  returns: ReturnSourceDoc[],
): Gstr1Row[] {
  const invoiceNos: string[] = [];
  let cancelledInvoices = 0;
  for (const inv of invoices) {
    const payload =
      inv.payload && typeof inv.payload === 'object' ? (inv.payload as Record<string, unknown>) : {};
    const no = (inv.invoiceNo || readString(payload.billNo) || '').trim();
    if (!no) continue;
    if (isCancelledPayload(payload)) {
      cancelledInvoices += 1;
      continue;
    }
    invoiceNos.push(no);
  }
  invoiceNos.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const returnNos: string[] = [];
  for (const ret of returns) {
    const payload =
      ret.payload && typeof ret.payload === 'object' ? (ret.payload as Record<string, unknown>) : {};
    const no = (ret.returnNo || readString(payload.returnNo) || '').trim();
    if (no) returnNos.push(no);
  }
  returnNos.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const rows: Gstr1Row[] = [];
  if (invoiceNos.length > 0 || cancelledInvoices > 0) {
    rows.push({
      'Nature of Document': 'Invoices for outward supply',
      'Sr. No. From': invoiceNos[0] ?? '',
      'Sr. No. To': invoiceNos[invoiceNos.length - 1] ?? '',
      'Total Number': invoiceNos.length + cancelledInvoices,
      Cancelled: cancelledInvoices,
    });
  }
  if (returnNos.length > 0) {
    rows.push({
      'Nature of Document': 'Credit Note',
      'Sr. No. From': returnNos[0] ?? '',
      'Sr. No. To': returnNos[returnNos.length - 1] ?? '',
      'Total Number': returnNos.length,
      Cancelled: 0,
    });
  }
  return rows;
}

/** Ordered rows for a sheet, values aligned to column list. */
export function sheetRowsAsAoa(sheetName: keyof typeof GSTR1_COLUMNS, rows: Gstr1Row[]): unknown[][] {
  const columns = GSTR1_COLUMNS[sheetName];
  return rows.map((row) => columns.map((col) => row[col] ?? ''));
}

export function buildGstr1ExcelAoa(
  sheetName: keyof typeof GSTR1_COLUMNS,
  rows: Gstr1Row[],
  meta: { gstin: string; from: string; to: string },
): unknown[][] {
  const columns = GSTR1_COLUMNS[sheetName];
  const title = `GSTR-1 ${sheetName}`;
  return [
    [title],
    [`GSTIN: ${meta.gstin}`, `Period: ${meta.from} to ${meta.to}`],
    [],
    [...columns],
    ...sheetRowsAsAoa(sheetName, rows),
  ];
}
