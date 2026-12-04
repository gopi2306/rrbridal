/**
 * Self-test: GSTR-1 classification and workbook shape (no Nest / Mongo).
 * Run: npx ts-node -r reflect-metadata src/modules/reports/gstr1.selftest.ts
 */
import * as XLSX from 'xlsx';
import {
  buildGstr1ExcelAoa,
  classifyGstr1Workbook,
  type Gstr1CustomerMaster,
  resolveCompanyContext,
  resolveGstr1Recipient,
  resolvePlaceOfSupply,
} from './gstr1.classify.util';
import { Gstr1ExportService } from './gstr1-export.service';
import {
  B2CL_INVOICE_VALUE_THRESHOLD,
  GSTR1_COLUMNS,
  GSTR1_EMPTY_SOURCE_SHEETS,
  GSTR1_SHEET_NAMES,
} from './gstr1.sheets';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const company = resolveCompanyContext({ gstin: '36DHPPM4427L2ZP', state: 'Telangana' });

const GSTIN_A = '06AACCG0527D1Z8';
const GSTIN_B = '29AAACI1681G1Z0';

/** Customer master snapshot used for live status lookup (keyed by customerCode). */
const customers = new Map<string, Gstr1CustomerMaster>([
  ['CUST-VALID', { customerType: 'registered', gstin: GSTIN_A, gstinValidated: true }],
  ['CUST-UNVALID', { customerType: 'registered', gstin: GSTIN_A, gstinValidated: false }],
  ['CUST-UNREG', { customerType: 'unregistered', gstin: GSTIN_A, gstinValidated: true }],
  // Legacy row: no customerType stored, GSTIN present -> derived as registered.
  ['CUST-LEGACY', { gstin: GSTIN_B, gstinValidated: true }],
]);

function invoice(opts: {
  no: string;
  date: string;
  gstin?: string;
  customerCode?: string;
  name?: string;
  inter?: boolean;
  taxable: number;
  rate: number;
  payable?: number;
  hsn?: string;
  status?: string;
}) {
  const tax = Math.round((opts.taxable * opts.rate) / 100);
  const half = Math.round(tax / 2);
  const inclusive = opts.taxable + tax;
  const isIgst = !!opts.inter;
  return {
    _id: opts.no,
    invoiceNo: opts.no,
    storeId: 'store-1',
    payload: {
      billNo: opts.no,
      billDate: opts.date,
      createdAtUtc: `${opts.date}T10:00:00.000Z`,
      ...(opts.gstin ? { customerGstin: opts.gstin } : {}),
      ...(opts.customerCode ? { customerCode: opts.customerCode } : {}),
      customerName: opts.name ?? 'Customer',
      isInterState: !!opts.inter,
      payable: opts.payable ?? inclusive,
      status: opts.status,
      lines: [
        {
          sku: 'SKU-1',
          hsn: opts.hsn ?? '6204',
          qty: 1,
          taxPercent: opts.rate,
          taxableAmount: opts.taxable,
          taxAmount: tax,
          cgstPercent: isIgst ? 0 : opts.rate / 2,
          sgstPercent: isIgst ? 0 : opts.rate / 2,
          igstPercent: isIgst ? opts.rate : 0,
          cgstAmount: isIgst ? 0 : half,
          sgstAmount: isIgst ? 0 : tax - half,
          igstAmount: isIgst ? tax : 0,
          amount: opts.taxable,
        },
      ],
    },
  };
}

function saleReturn(opts: {
  no: string;
  date: string;
  originalBillNo: string;
  gstin?: string;
  customerCode?: string;
  name?: string;
  inter?: boolean;
  taxable: number;
  rate: number;
}) {
  const tax = Math.round((opts.taxable * opts.rate) / 100);
  const half = Math.round(tax / 2);
  const inclusive = opts.taxable + tax;
  const isIgst = !!opts.inter;
  return {
    _id: opts.no,
    returnNo: opts.no,
    storeId: 'store-1',
    kind: 'return',
    payload: {
      returnNo: opts.no,
      returnDate: opts.date,
      createdAtUtc: `${opts.date}T12:00:00.000Z`,
      originalBillNo: opts.originalBillNo,
      ...(opts.gstin ? { customerGstin: opts.gstin } : {}),
      ...(opts.customerCode ? { customerCode: opts.customerCode } : {}),
      customerName: opts.name,
      isInterState: !!opts.inter,
      returnLines: [
        {
          sku: 'SKU-1',
          hsn: '6204',
          qty: 1,
          taxPercent: opts.rate,
          taxableAmount: opts.taxable,
          taxAmount: tax,
          cgstPercent: isIgst ? 0 : opts.rate / 2,
          sgstPercent: isIgst ? 0 : opts.rate / 2,
          igstPercent: isIgst ? opts.rate : 0,
          cgstAmount: isIgst ? 0 : half,
          sgstAmount: isIgst ? 0 : tax - half,
          igstAmount: isIgst ? tax : 0,
          amount: opts.taxable,
        },
      ],
    },
  };
}

function testRecipientResolution() {
  const withGstin = (code?: string) => ({
    customerGstin: GSTIN_A,
    ...(code ? { customerCode: code } : {}),
  });

  assert(
    resolveGstr1Recipient(withGstin('CUST-VALID'), customers).customerGstin === GSTIN_A,
    'validated registered keeps GSTIN',
  );
  assert(
    resolveGstr1Recipient(withGstin('CUST-LEGACY'), customers).customerGstin === GSTIN_A,
    'legacy row with GSTIN derives registered and keeps GSTIN',
  );
  assert(
    resolveGstr1Recipient(withGstin('CUST-UNVALID'), customers).customerGstin === undefined,
    'registered but not validated drops GSTIN',
  );
  assert(
    resolveGstr1Recipient(withGstin('CUST-UNREG'), customers).customerGstin === undefined,
    'unregistered type wins over old GSTIN',
  );
  assert(
    resolveGstr1Recipient(withGstin('CUST-404'), customers).customerGstin === undefined,
    'missing master drops GSTIN',
  );
  assert(
    resolveGstr1Recipient(withGstin(), customers).customerGstin === undefined,
    'no customerCode drops GSTIN',
  );
  assert(
    resolveGstr1Recipient({ customerName: 'Walk-in' }, customers).customerGstin === undefined,
    'no GSTIN stays without GSTIN',
  );
}

function testWorkbook() {
  const invoices = [
    // Validated registered -> B2B.
    invoice({
      no: 'INV-B2B-1',
      date: '2026-11-05',
      gstin: GSTIN_A,
      customerCode: 'CUST-VALID',
      name: 'Google',
      taxable: 10000,
      rate: 18,
    }),
    // Registered GSTIN but not validated -> B2CS (intrastate, company PoS).
    invoice({
      no: 'INV-UNVAL-1',
      date: '2026-11-05',
      gstin: GSTIN_A,
      customerCode: 'CUST-UNVALID',
      name: 'Unverified Co',
      taxable: 4000,
      rate: 18,
    }),
    // Unregistered type with an old GSTIN -> B2CS.
    invoice({
      no: 'INV-UNREG-1',
      date: '2026-11-06',
      gstin: GSTIN_A,
      customerCode: 'CUST-UNREG',
      taxable: 3000,
      rate: 5,
    }),
    // Customer code with no master record -> unregistered; interstate high value -> B2CL.
    invoice({
      no: 'INV-NOMASTER-1',
      date: '2026-11-07',
      gstin: GSTIN_B,
      customerCode: 'CUST-404',
      inter: true,
      taxable: 300000,
      payable: B2CL_INVOICE_VALUE_THRESHOLD + 1000,
      rate: 12,
    }),
    // No GSTIN, interstate, high value -> B2CL.
    invoice({
      no: 'INV-B2CL-1',
      date: '2026-11-06',
      inter: true,
      taxable: 300000,
      payable: B2CL_INVOICE_VALUE_THRESHOLD + 1000,
      rate: 12,
    }),
    // No GSTIN, small -> B2CS.
    invoice({
      no: 'INV-B2CS-1',
      date: '2026-11-07',
      taxable: 5000,
      rate: 5,
    }),
    // Zero-rate -> exemp.
    invoice({
      no: 'INV-NIL-1',
      date: '2026-11-08',
      taxable: 2000,
      rate: 0,
    }),
    // Void -> excluded from outward sheets, counted in docs.
    invoice({
      no: 'INV-VOID-1',
      date: '2026-11-09',
      taxable: 100,
      rate: 5,
      status: 'void',
    }),
  ];

  const returns = [
    // Validated registered customer -> CDNR.
    saleReturn({
      no: 'RET-CDNR-1',
      date: '2026-11-10',
      originalBillNo: 'INV-B2B-1',
      gstin: GSTIN_A,
      customerCode: 'CUST-VALID',
      name: 'Google',
      taxable: 1000,
      rate: 18,
    }),
    // No GSTIN, original has no GSTIN -> CDNUR.
    saleReturn({
      no: 'RET-CDNUR-1',
      date: '2026-11-11',
      originalBillNo: 'INV-B2CS-1',
      taxable: 500,
      rate: 5,
    }),
    // Return carries GSTIN of an unvalidated customer -> CDNUR.
    saleReturn({
      no: 'RET-CDNUR-UNVAL-1',
      date: '2026-11-11',
      originalBillNo: 'INV-UNVAL-1',
      gstin: GSTIN_A,
      customerCode: 'CUST-UNVALID',
      taxable: 500,
      rate: 18,
    }),
    // Return without own code: code and GSTIN fall back to the validated original bill -> CDNR.
    saleReturn({
      no: 'RET-FALLBACK-1',
      date: '2026-11-12',
      originalBillNo: 'INV-B2B-1',
      taxable: 200,
      rate: 18,
    }),
  ];

  const wb = classifyGstr1Workbook({
    invoices,
    returns,
    company,
    from: '2026-11-01',
    to: '2026-11-30',
    customers,
  });

  for (const name of GSTR1_SHEET_NAMES) {
    assert(Array.isArray(wb.sheets[name]), `sheet ${name} present`);
  }
  for (const name of GSTR1_EMPTY_SOURCE_SHEETS) {
    assert(wb.sheets[name].length === 0, `${name} must be empty`);
  }

  // B2B: only the validated customer's invoice.
  const b2b = wb.sheets['b2b,sez,de'];
  assert(b2b.length === 1, `b2b rows=${b2b.length}`);
  assert(b2b[0]?.['Invoice Number'] === 'INV-B2B-1', 'b2b is INV-B2B-1');
  assert(b2b[0]?.['GSTIN/UIN of Recipient'] === GSTIN_A, 'b2b gstin');

  // B2CL: both interstate high-value bills without a validated GSTIN.
  const b2cl = wb.sheets.b2cl.map((r) => r['Invoice Number']);
  assert(b2cl.includes('INV-NOMASTER-1'), 'unmastered customer goes to b2cl');
  assert(b2cl.includes('INV-B2CL-1'), 'no-GSTIN interstate goes to b2cl');
  assert(b2cl.length === 2, `b2cl rows=${b2cl.length}`);

  // B2CS: unvalidated 18% (4000) and unregistered 5% (3000 + 5000) aggregated by rate.
  const b2csByRate = new Map(wb.sheets.b2cs.map((r) => [Number(r.Rate), Number(r['Taxable Value'])]));
  assert(b2csByRate.get(18) === 4000, `b2cs 18% taxable=${b2csByRate.get(18)}`);
  assert(b2csByRate.get(5) === 8000, `b2cs 5% taxable=${b2csByRate.get(5)}`);

  // CDNR: validated return + fallback return.
  const cdnrNotes = wb.sheets.cdnr.map((r) => r['Note Number']);
  assert(cdnrNotes.includes('RET-CDNR-1'), 'cdnr from validated return');
  assert(cdnrNotes.includes('RET-FALLBACK-1'), 'cdnr from fallback return');
  assert(!cdnrNotes.includes('RET-CDNUR-UNVAL-1'), 'unvalidated return not in cdnr');
  assert(wb.sheets.cdnr.length === 2, `cdnr rows=${wb.sheets.cdnr.length}`);

  // CDNUR: no GSTIN returns and the unvalidated-customer return.
  const cdnurNotes = wb.sheets.cdnur.map((r) => r['Note Number']);
  assert(cdnurNotes.includes('RET-CDNUR-1'), 'cdnur from no-GSTIN return');
  assert(cdnurNotes.includes('RET-CDNUR-UNVAL-1'), 'cdnur from unvalidated return');
  assert(
    wb.sheets.cdnur.every((r) => r['UR Type'] === 'B2CS'),
    'cdnur UR type B2CS for intrastate',
  );

  assert(wb.sheets.hsn.length >= 1, 'hsn populated');
  assert(wb.sheets.exemp.length === 4, 'exemp has 4 categories');
  assert(
    wb.sheets.docs.some((r) => r['Nature of Document'] === 'Invoices for outward supply'),
    'docs invoices',
  );
  assert(wb.sheets.docs.some((r) => r['Nature of Document'] === 'Credit Note'), 'docs credit notes');

  const aoa = buildGstr1ExcelAoa('b2b,sez,de', b2b, {
    gstin: company.gstin,
    from: '2026-11-01',
    to: '2026-11-30',
  });
  assert(aoa[3]?.[0] === 'GSTIN/UIN of Recipient', 'excel header on row 4');
  assert(aoa.length >= 5, 'excel has data row');

  // Excel buffer round-trip via export helper methods
  const exporter = Object.create(Gstr1ExportService.prototype) as Gstr1ExportService;
  const buffer = exporter.toExcelBuffer(wb);
  assert(buffer.length > 100, 'xlsx buffer non-empty');
  const parsed = XLSX.read(buffer, { type: 'buffer' });
  assert(parsed.SheetNames.length === 19, `xlsx sheets=${parsed.SheetNames.length}`);
  assert(parsed.SheetNames[0] === 'b2b,sez,de', `first sheet=${parsed.SheetNames[0]}`);

  const json = exporter.toJsonPayload(wb);
  assert(Object.keys(json.sheets).length === 19, 'json has 19 sheets');
  assert((json.sheets['b2b,sez,de'] as unknown[]).length === 1, 'json b2b');
}

function main() {
  assert(company.stateCode === '36', `company stateCode=${company.stateCode}`);
  assert(
    resolvePlaceOfSupply({
      customerGstin: '06AACCG0527D1Z8',
      company,
    }).startsWith('06-'),
    'PoS from recipient GSTIN',
  );

  assert(GSTR1_SHEET_NAMES.length === 19, '19 GSTR-1 sheets');
  assert(GSTR1_COLUMNS['b2b,sez,de'][0] === 'GSTIN/UIN of Recipient', 'b2b col1');
  assert(GSTR1_COLUMNS.hsn.includes('Integrated Tax Amount'), 'hsn igst col');

  testRecipientResolution();
  testWorkbook();

  console.log('gstr1.selftest: ok');
}

main();
