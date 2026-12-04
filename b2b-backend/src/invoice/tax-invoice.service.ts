import { Injectable, Logger } from '@nestjs/common';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import PDFDocument from 'pdfkit';
import {
  TaxInvoiceBankDetails,
  TaxInvoiceInput,
  TaxInvoiceLine,
  TaxInvoiceParty,
  TaxInvoiceResult,
  TaxInvoiceSeller,
} from './tax-invoice.types';

const INVOICE_DIR = join(process.cwd(), 'uploads', 'invoices');

function formatCurrency(val: number): string {
  const rounded = Math.round((val + Number.EPSILON) * 100) / 100;
  const parts = rounded.toFixed(2).split('.');
  let integerPart = parts[0];
  const decimalPart = parts[1];

  // Indian currency comma separation
  const lastThree = integerPart.substring(integerPart.length - 3);
  const otherNumbers = integerPart.substring(0, integerPart.length - 3);
  if (otherNumbers !== '') {
    integerPart = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree;
  } else {
    integerPart = lastThree;
  }
  return `${integerPart}.${decimalPart}`;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];

const TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
];

function convertThreeDigitGroup(num: number): string {
  let str = '';
  if (num >= 100) {
    str += ONES[Math.floor(num / 100)] + ' Hundred ';
    num %= 100;
  }
  if (num >= 20) {
    str += TENS[Math.floor(num / 10)] + (num % 10 !== 0 ? ' ' + ONES[num % 10] : '');
  } else if (num > 0) {
    str += ONES[num];
  }
  return str.trim();
}

export function numberToWordsINR(amount: number): string {
  if (!amount || amount === 0) return 'INR Zero Only';
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  const parts = rounded.toFixed(2).split('.');
  let num = parseInt(parts[0], 10);
  const paisa = parseInt(parts[1], 10);

  let result = '';

  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  const remainder = num;

  if (crore > 0) {
    result += convertThreeDigitGroup(crore) + ' Crore ';
  }
  if (lakh > 0) {
    result += convertThreeDigitGroup(lakh) + ' Lakh ';
  }
  if (thousand > 0) {
    result += convertThreeDigitGroup(thousand) + ' Thousand ';
  }
  if (remainder > 0) {
    result += convertThreeDigitGroup(remainder);
  }

  result = result.trim();
  let words = `INR ${result || 'Zero'}`;
  if (paisa > 0) {
    words += ` and ${convertThreeDigitGroup(paisa)} Paise`;
  }
  return `${words} Only`;
}

function formatDate(d: Date | string | undefined): string {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(date.getTime())) return String(d);
  const day = String(date.getDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}

function formatPrintTimestamp(): string {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[now.getMonth()];
  const year = String(now.getFullYear()).slice(-2);
  const hours = String(now.getHours()).padStart(2, '0');
  const mins = String(now.getMinutes()).padStart(2, '0');
  return `Printed on ${day}-${month}-${year} at ${hours}:${mins}`;
}

@Injectable()
export class TaxInvoiceService {
  private readonly logger = new Logger(TaxInvoiceService.name);

  constructor() {
    if (!existsSync(INVOICE_DIR)) {
      mkdirSync(INVOICE_DIR, { recursive: true });
    }
  }

  async generate(input: TaxInvoiceInput): Promise<TaxInvoiceResult> {
    const filename = `${input.invoiceNo.replace(/[^A-Za-z0-9_-]/g, '_')}-${randomUUID().slice(0, 8)}.pdf`;
    const fullPath = join(INVOICE_DIR, filename);

    // Calculate totals and GST
    const sellerStateCode = (input.seller.stateCode || '36').trim();
    const buyerStateCode = (input.buyer.stateCode || input.buyer.stateName || '36').trim();
    // Same state if stateCode matches or both indicate Telangana
    const isInterState =
      buyerStateCode !== '' &&
      buyerStateCode !== sellerStateCode &&
      !buyerStateCode.toLowerCase().includes('telangana');

    let subtotal = 0;
    let totalQuantity = 0;
    const hsnMap = new Map<string, { taxable: number; count: number }>();

    input.lines.forEach((line) => {
      const lineAmt = Math.round((line.quantity * line.rate + Number.EPSILON) * 100) / 100;
      subtotal += lineAmt;
      totalQuantity += line.quantity;
      const hsn = (line.hsn || '6204').trim();
      const current = hsnMap.get(hsn) ?? { taxable: 0, count: 0 };
      current.taxable += lineAmt;
      current.count += line.quantity;
      hsnMap.set(hsn, current);
    });

    subtotal = Math.round((subtotal + Number.EPSILON) * 100) / 100;

    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;

    const hsnBreakdown: Array<{
      hsn: string;
      taxable: number;
      cgstRate: number;
      cgstAmount: number;
      sgstRate: number;
      sgstAmount: number;
      igstRate: number;
      igstAmount: number;
      totalTax: number;
    }> = [];

    const applyGst = input.applyGst ?? input.seller.applyGst ?? true;
    const configuredGstRate = applyGst ? Number(input.gstRate ?? input.seller.gstRate ?? 5) : 0;
    const halfRate = configuredGstRate / 2;

    for (const [hsn, data] of hsnMap.entries()) {
      const taxable = Math.round((data.taxable + Number.EPSILON) * 100) / 100;
      if (!applyGst || configuredGstRate === 0) {
        hsnBreakdown.push({
          hsn,
          taxable,
          cgstRate: 0,
          cgstAmount: 0,
          sgstRate: 0,
          sgstAmount: 0,
          igstRate: 0,
          igstAmount: 0,
          totalTax: 0,
        });
      } else if (!isInterState) {
        const cgstAmount = Math.round((taxable * (halfRate / 100) + Number.EPSILON) * 100) / 100;
        const sgstAmount = Math.round((taxable * (halfRate / 100) + Number.EPSILON) * 100) / 100;
        const totalTax = Math.round((cgstAmount + sgstAmount + Number.EPSILON) * 100) / 100;
        totalCgst += cgstAmount;
        totalSgst += sgstAmount;
        hsnBreakdown.push({
          hsn,
          taxable,
          cgstRate: halfRate,
          cgstAmount,
          sgstRate: halfRate,
          sgstAmount,
          igstRate: 0,
          igstAmount: 0,
          totalTax,
        });
      } else {
        const igstAmount = Math.round((taxable * (configuredGstRate / 100) + Number.EPSILON) * 100) / 100;
        totalIgst += igstAmount;
        hsnBreakdown.push({
          hsn,
          taxable,
          cgstRate: 0,
          cgstAmount: 0,
          sgstRate: 0,
          sgstAmount: 0,
          igstRate: configuredGstRate,
          igstAmount,
          totalTax: igstAmount,
        });
      }
    }

    const taxTotal = isInterState
      ? totalIgst
      : Math.round((totalCgst + totalSgst + Number.EPSILON) * 100) / 100;
    const grandTotal = Math.round((subtotal + taxTotal + Number.EPSILON) * 100) / 100;

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 28,
        info: {
          Title: `Tax Invoice ${input.invoiceNo}`,
          Author: input.seller.companyName,
          Subject: 'Tax Invoice',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      const fileStream = createWriteStream(fullPath);
      doc.pipe(fileStream);

      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      this.renderDocument(doc, {
        input,
        subtotal,
        taxTotal,
        grandTotal,
        totalQuantity,
        isInterState,
        totalCgst,
        totalSgst,
        totalIgst,
        hsnBreakdown,
      });

      doc.end();
    });

    return {
      fileName: filename,
      filePath: fullPath,
      buffer,
      subtotal,
      taxTotal,
      grandTotal,
      isInterState,
    };
  }

  private renderDocument(
    doc: typeof PDFDocument.prototype,
    ctx: {
      input: TaxInvoiceInput;
      subtotal: number;
      taxTotal: number;
      grandTotal: number;
      totalQuantity: number;
      isInterState: boolean;
      totalCgst: number;
      totalSgst: number;
      totalIgst: number;
      hsnBreakdown: Array<{
        hsn: string;
        taxable: number;
        cgstRate: number;
        cgstAmount: number;
        sgstRate: number;
        sgstAmount: number;
        igstRate: number;
        igstAmount: number;
        totalTax: number;
      }>;
    },
  ) {
    const { input, subtotal, taxTotal, grandTotal, totalQuantity, isInterState, totalCgst, totalSgst, totalIgst, hsnBreakdown } = ctx;
    const seller = input.seller;
    const buyer = input.buyer;
    const consignee = input.consignee || buyer;

    const left = 28;
    const top = 28;
    const width = 539;
    const height = 785;
    const right = left + width;
    const bottom = top + height;

    doc.lineWidth(0.6).strokeColor('#000000');

    // 1. Outer Frame
    doc.rect(left, top, width, height).stroke();

    // 2. Title Header (y: 28 to 48)
    doc.font('Helvetica-Bold').fontSize(11).text('Tax Invoice', left, top + 5, { width, align: 'center' });
    doc.font('Helvetica').fontSize(6.5).text(formatPrintTimestamp(), right - 160, top + 6, { width: 155, align: 'right' });
    doc.moveTo(left, top + 20).lineTo(right, top + 20).stroke();

    // 3. Top Section (y: 48 to 198)
    const topSectionY = top + 20; // 48
    const splitX = left + 265; // 293
    doc.moveTo(splitX, topSectionY).lineTo(splitX, topSectionY + 152).stroke();

    // --- Left column (Seller, Consignee, Buyer) ---
    // Seller Details (y: 48 to 98)
    let curY = topSectionY + 4;
    doc.font('Helvetica-Bold').fontSize(9.5).text(seller.companyName.toUpperCase(), left + 5, curY, { width: 255 });
    curY += 12;
    doc.font('Helvetica').fontSize(6.5);
    const address = [seller.addressLine1, seller.addressLine2, seller.city, seller.pincode].filter(Boolean).join(', ');
    doc.text(address, left + 5, curY, { width: 255, lineGap: 1.5 });
    curY += 16;
    doc.text(`State Name : ${seller.stateName}, Code : ${seller.stateCode}`, left + 5, curY);
    curY += 8.5;
    const phones = [seller.phone1 ? `Mobile No. 1: ${seller.phone1}` : '', seller.phone2 ? `Mobile No. 2: ${seller.phone2}` : '']
      .filter(Boolean)
      .join('   ');
    if (phones) {
      doc.text(phones, left + 5, curY);
      curY += 8.5;
    }
    if (seller.gstin) {
      doc.text(`GSTIN/UIN: ${seller.gstin}`, left + 5, curY);
    }

    // Divider between Seller & Consignee
    doc.moveTo(left, topSectionY + 54).lineTo(splitX, topSectionY + 54).stroke();

    // Consignee (Ship to) (y: 102 to 150)
    let shipY = topSectionY + 57;
    doc.font('Helvetica-Bold').fontSize(7.5).text('Consignee (Ship to)', left + 5, shipY);
    shipY += 10;
    doc.font('Helvetica-Bold').fontSize(7).text(consignee.name || 'Walk-in Customer', left + 5, shipY);
    shipY += 9;
    doc.font('Helvetica').fontSize(6.5);
    if (consignee.address || consignee.city) {
      doc.text([consignee.address, consignee.city, consignee.stateName].filter(Boolean).join(', '), left + 5, shipY, { width: 255 });
      shipY += 9;
    }
    if (consignee.phone) {
      doc.text(`Phone: ${consignee.phone}`, left + 5, shipY);
      shipY += 8;
    }
    doc.text(`GSTIN/UIN: ${consignee.gstin || ''}`, left + 5, shipY);

    // Divider between Consignee & Buyer
    doc.moveTo(left, topSectionY + 103).lineTo(splitX, topSectionY + 103).stroke();

    // Buyer (Bill to) (y: 151 to 200)
    let billY = topSectionY + 106;
    doc.font('Helvetica-Bold').fontSize(7.5).text('Buyer (Bill to)', left + 5, billY);
    billY += 10;
    doc.font('Helvetica-Bold').fontSize(7).text(buyer.name || 'Walk-in Customer', left + 5, billY);
    billY += 9;
    doc.font('Helvetica').fontSize(6.5);
    if (buyer.address || buyer.city) {
      doc.text([buyer.address, buyer.city, buyer.stateName].filter(Boolean).join(', '), left + 5, billY, { width: 255 });
      billY += 9;
    }
    if (buyer.phone) {
      doc.text(`Phone: ${buyer.phone}`, left + 5, billY);
      billY += 8;
    }
    doc.text(`GSTIN/UIN: ${buyer.gstin || ''}`, left + 5, billY);

    // --- Right column (7 Metadata Rows) ---
    const midX = splitX + 135;
    doc.moveTo(midX, topSectionY).lineTo(midX, topSectionY + 152).stroke();

    const metaRowHeight = 152 / 7; // ~21.7pt
    const metaRows = [
      {
        c1Label: 'Invoice No.',
        c1Val: input.invoiceNo,
        c1Bold: true,
        c2Label: 'Dated',
        c2Val: formatDate(input.invoiceDate),
        c2Bold: true,
      },
      {
        c1Label: 'Delivery Note',
        c1Val: '',
        c2Label: 'Mode/Terms of Payment',
        c2Val: input.paymentMode || 'Online Pre-paid',
      },
      {
        c1Label: 'Reference No. & Date.',
        c1Val: input.referenceNo || '',
        c2Label: 'Other References',
        c2Val: '',
      },
      {
        c1Label: "Buyer's Order No.",
        c1Val: input.orderNo || '',
        c2Label: 'Dated',
        c2Val: formatDate(input.orderDate || input.invoiceDate),
      },
      {
        c1Label: 'Dispatch Doc No.',
        c1Val: '',
        c2Label: 'Delivery Note Date',
        c2Val: '',
      },
      {
        c1Label: 'Dispatched through',
        c1Val: 'Surface Cargo / Express',
        c2Label: 'Destination',
        c2Val: input.destination || buyer.city || '',
      },
      {
        c1Label: 'Salesman',
        c1Val: input.salesman || seller.salesman || 'Online Store',
        c2Label: 'Terms of Delivery',
        c2Val: input.deliveryTerms || 'Door Delivery',
      },
    ];

    metaRows.forEach((row, i) => {
      const rowY = topSectionY + i * metaRowHeight;
      if (i > 0) {
        doc.moveTo(splitX, rowY).lineTo(right, rowY).stroke();
      }
      // Cell 1
      doc.font('Helvetica').fontSize(6).text(row.c1Label, splitX + 4, rowY + 2.5);
      if (row.c1Val) {
        doc.font(row.c1Bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(6.5).text(row.c1Val, splitX + 4, rowY + 10, { width: 125 });
      }
      // Cell 2
      doc.font('Helvetica').fontSize(6).text(row.c2Label, midX + 4, rowY + 2.5);
      if (row.c2Val) {
        doc.font(row.c2Bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(6.5).text(row.c2Val, midX + 4, rowY + 10, { width: 125 });
      }
    });

    // Divider under upper section
    const tableHeaderY = topSectionY + 152; // 200
    doc.moveTo(left, tableHeaderY).lineTo(right, tableHeaderY).stroke();

    // 4. Line Items Table (y: 200 to 460)
    // Table Columns:
    // SI No: 28 to 52 (w: 24)
    // Description: 52 to 242 (w: 190)
    // HSN/SAC: 242 to 286 (w: 44)
    // Quantity: 286 to 326 (w: 40)
    // MRP: 326 to 376 (w: 50)
    // Rate: 376 to 430 (w: 54)
    // per: 430 to 464 (w: 34)
    // Amount: 464 to 567 (w: 103)
    const colX = {
      sl: left,
      desc: left + 24,
      hsn: left + 214,
      qty: left + 258,
      mrp: left + 298,
      rate: left + 348,
      per: left + 402,
      amt: left + 436,
    };

    // Header row
    doc.font('Helvetica-Bold').fontSize(7);
    doc.text('SI No.', colX.sl, tableHeaderY + 4, { width: 24, align: 'center' });
    doc.text('Description of Goods', colX.desc + 4, tableHeaderY + 4, { width: 185 });
    doc.text('HSN/SAC', colX.hsn, tableHeaderY + 4, { width: 44, align: 'center' });
    doc.text('Quantity', colX.qty, tableHeaderY + 4, { width: 40, align: 'center' });
    doc.text('MRP', colX.mrp, tableHeaderY + 4, { width: 46, align: 'right' });
    doc.text('Rate', colX.rate, tableHeaderY + 4, { width: 50, align: 'right' });
    doc.text('per', colX.per, tableHeaderY + 4, { width: 34, align: 'center' });
    doc.text('Amount', colX.amt, tableHeaderY + 4, { width: 98, align: 'right' });

    const tableItemsStartY = tableHeaderY + 14; // 214
    doc.moveTo(left, tableItemsStartY).lineTo(right, tableItemsStartY).stroke();

    const tableItemsEndY = tableHeaderY + 205; // 405

    // Draw vertical column lines down to items end
    Object.values(colX).forEach((x) => {
      if (x > left) {
        doc.moveTo(x, tableHeaderY).lineTo(x, tableItemsEndY).stroke();
      }
    });

    // Render Line Items
    let itemY = tableItemsStartY + 4;
    input.lines.forEach((line, index) => {
      if (itemY > tableItemsEndY - 15) return; // Prevent overflow
      doc.font('Helvetica').fontSize(6.5);
      doc.text(String(index + 1), colX.sl, itemY, { width: 24, align: 'center' });
      doc.text(line.description, colX.desc + 4, itemY, { width: 180, lineGap: 1 });
      doc.text(line.hsn || '6204', colX.hsn, itemY, { width: 44, align: 'center' });
      doc.text(String(line.quantity), colX.qty, itemY, { width: 40, align: 'center' });
      doc.text(formatCurrency(line.mrp || line.rate), colX.mrp, itemY, { width: 46, align: 'right' });
      doc.text(formatCurrency(line.rate), colX.rate, itemY, { width: 50, align: 'right' });
      doc.text(line.per || 'NOS', colX.per, itemY, { width: 34, align: 'center' });
      doc.text(formatCurrency(line.amount || line.quantity * line.rate), colX.amt, itemY, { width: 98, align: 'right' });
      itemY += 12;
    });

    // Summary Rows at bottom of items table
    doc.moveTo(left, tableItemsEndY).lineTo(right, tableItemsEndY).stroke();

    // Row: Subtotal
    let sumY = tableItemsEndY;
    doc.font('Helvetica-Bold').fontSize(6.5).text('Subtotal', colX.desc, sumY + 3, { width: colX.amt - colX.desc - 10, align: 'right' });
    doc.font('Helvetica').fontSize(6.5).text(formatCurrency(subtotal), colX.amt, sumY + 3, { width: 98, align: 'right' });
    doc.moveTo(colX.amt, sumY).lineTo(colX.amt, sumY + 12).stroke();

    sumY += 12;
    doc.moveTo(left, sumY).lineTo(right, sumY).stroke();

    // Tax rows
    if (!isInterState) {
      // CGST
      doc.font('Helvetica').fontSize(6.5).text('CGST', colX.desc + 4, sumY + 2.5);
      doc.text(formatCurrency(totalCgst), colX.amt, sumY + 2.5, { width: 98, align: 'right' });
      doc.moveTo(colX.amt, sumY).lineTo(colX.amt, sumY + 11).stroke();
      sumY += 11;
      doc.moveTo(left, sumY).lineTo(right, sumY).stroke();

      // SGST
      doc.font('Helvetica').fontSize(6.5).text('SGST', colX.desc + 4, sumY + 2.5);
      doc.text(formatCurrency(totalSgst), colX.amt, sumY + 2.5, { width: 98, align: 'right' });
      doc.moveTo(colX.amt, sumY).lineTo(colX.amt, sumY + 11).stroke();
      sumY += 11;
      doc.moveTo(left, sumY).lineTo(right, sumY).stroke();
    } else {
      // IGST
      doc.font('Helvetica').fontSize(6.5).text('IGST', colX.desc + 4, sumY + 2.5);
      doc.text(formatCurrency(totalIgst), colX.amt, sumY + 2.5, { width: 98, align: 'right' });
      doc.moveTo(colX.amt, sumY).lineTo(colX.amt, sumY + 11).stroke();
      sumY += 11;
      doc.moveTo(left, sumY).lineTo(right, sumY).stroke();
    }

    // Row: Total
    doc.font('Helvetica-Bold').fontSize(7).text('Total', colX.desc + 4, sumY + 3);
    doc.text(`${totalQuantity} NOS`, colX.qty, sumY + 3, { width: 40, align: 'center' });
    doc.text(formatCurrency(grandTotal), colX.amt, sumY + 3, { width: 98, align: 'right' });
    doc.moveTo(colX.qty, sumY).lineTo(colX.qty, sumY + 13).stroke();
    doc.moveTo(colX.amt, sumY).lineTo(colX.amt, sumY + 13).stroke();

    sumY += 13;
    doc.moveTo(left, sumY).lineTo(right, sumY).stroke();

    // Amount Chargeable in words
    doc.font('Helvetica-Bold').fontSize(6.5).text(`Amount Chargeable (in words): ${numberToWordsINR(grandTotal)}`, left + 5, sumY + 3);
    sumY += 13;
    doc.moveTo(left, sumY).lineTo(right, sumY).stroke();

    // 5. GST Breakup Table (y: ~470 to 570)
    const gstY = sumY;
    doc.font('Helvetica-Bold').fontSize(7).text('GST breakup', left + 5, gstY + 3);
    const gstTableHeadY = gstY + 12;
    doc.moveTo(left, gstTableHeadY).lineTo(right, gstTableHeadY).stroke();

    // Table header columns
    // HSN/SAC: 28 to 110 (w: 82)
    // Taxable Value: 110 to 200 (w: 90)
    // If intra-state:
    // Central Tax: 200 to 330 (w: 130) -> Rate: 200 to 250, Amount: 250 to 330
    // State Tax: 330 to 460 (w: 130) -> Rate: 330 to 380, Amount: 380 to 460
    // Total Tax: 460 to 567 (w: 107)
    // If inter-state:
    // Integrated Tax: 200 to 460 (w: 260) -> Rate: 200 to 310, Amount: 310 to 460
    const gstCol = {
      hsn: left,
      taxable: left + 82,
      central: left + 172,
      state: left + 302,
      total: left + 432,
    };

    doc.font('Helvetica-Bold').fontSize(6.5);
    doc.text('HSN/SAC', gstCol.hsn, gstTableHeadY + 3, { width: 82, align: 'center' });
    doc.text('Taxable Value', gstCol.taxable, gstTableHeadY + 3, { width: 86, align: 'right' });

    if (!isInterState) {
      doc.text('Central Tax', gstCol.central, gstTableHeadY + 1, { width: 130, align: 'center' });
      doc.text('State Tax', gstCol.state, gstTableHeadY + 1, { width: 130, align: 'center' });
    } else {
      doc.text('Integrated Tax', gstCol.central, gstTableHeadY + 1, { width: 260, align: 'center' });
    }
    doc.text('Total Tax Amount', gstCol.total, gstTableHeadY + 3, { width: 100, align: 'right' });

    // Subheader row for Central/State Rate & Amount
    const gstSubY = gstTableHeadY + 9;
    doc.moveTo(gstCol.central, gstSubY).lineTo(gstCol.total, gstSubY).stroke();
    doc.font('Helvetica').fontSize(6);
    if (!isInterState) {
      doc.text('Rate', gstCol.central, gstSubY + 1.5, { width: 50, align: 'center' });
      doc.text('Amount', gstCol.central + 50, gstSubY + 1.5, { width: 76, align: 'right' });
      doc.text('Rate', gstCol.state, gstSubY + 1.5, { width: 50, align: 'center' });
      doc.text('Amount', gstCol.state + 50, gstSubY + 1.5, { width: 76, align: 'right' });
    } else {
      doc.text('Rate', gstCol.central, gstSubY + 1.5, { width: 100, align: 'center' });
      doc.text('Amount', gstCol.central + 100, gstSubY + 1.5, { width: 156, align: 'right' });
    }

    const gstDataStartY = gstSubY + 10;
    doc.moveTo(left, gstDataStartY).lineTo(right, gstDataStartY).stroke();

    // Render GST Rows
    let gstRowY = gstDataStartY + 2.5;
    hsnBreakdown.forEach((item) => {
      doc.font('Helvetica').fontSize(6);
      doc.text(item.hsn, gstCol.hsn, gstRowY, { width: 82, align: 'center' });
      doc.text(formatCurrency(item.taxable), gstCol.taxable, gstRowY, { width: 86, align: 'right' });

      if (!isInterState) {
        doc.text(`${item.cgstRate}%`, gstCol.central, gstRowY, { width: 50, align: 'center' });
        doc.text(formatCurrency(item.cgstAmount), gstCol.central + 50, gstRowY, { width: 76, align: 'right' });
        doc.text(`${item.sgstRate}%`, gstCol.state, gstRowY, { width: 50, align: 'center' });
        doc.text(formatCurrency(item.sgstAmount), gstCol.state + 50, gstRowY, { width: 76, align: 'right' });
      } else {
        doc.text(`${item.igstRate}%`, gstCol.central, gstRowY, { width: 100, align: 'center' });
        doc.text(formatCurrency(item.igstAmount), gstCol.central + 100, gstRowY, { width: 156, align: 'right' });
      }
      doc.text(formatCurrency(item.totalTax), gstCol.total, gstRowY, { width: 100, align: 'right' });
      gstRowY += 10;
    });

    // GST Table total row
    doc.moveTo(left, gstRowY).lineTo(right, gstRowY).stroke();
    doc.font('Helvetica-Bold').fontSize(6.5);
    doc.text('Total', gstCol.hsn, gstRowY + 2.5, { width: 82, align: 'center' });
    doc.text(formatCurrency(subtotal), gstCol.taxable, gstRowY + 2.5, { width: 86, align: 'right' });
    if (!isInterState) {
      doc.text(formatCurrency(totalCgst), gstCol.central + 50, gstRowY + 2.5, { width: 76, align: 'right' });
      doc.text(formatCurrency(totalSgst), gstCol.state + 50, gstRowY + 2.5, { width: 76, align: 'right' });
    } else {
      doc.text(formatCurrency(totalIgst), gstCol.central + 100, gstRowY + 2.5, { width: 156, align: 'right' });
    }
    doc.text(formatCurrency(taxTotal), gstCol.total, gstRowY + 2.5, { width: 100, align: 'right' });

    // Draw vertical lines in GST Table
    doc.moveTo(gstCol.taxable, gstTableHeadY).lineTo(gstCol.taxable, gstRowY + 11).stroke();
    doc.moveTo(gstCol.central, gstTableHeadY).lineTo(gstCol.central, gstRowY + 11).stroke();
    if (!isInterState) {
      doc.moveTo(gstCol.central + 50, gstSubY).lineTo(gstCol.central + 50, gstRowY + 11).stroke();
      doc.moveTo(gstCol.state, gstTableHeadY).lineTo(gstCol.state, gstRowY + 11).stroke();
      doc.moveTo(gstCol.state + 50, gstSubY).lineTo(gstCol.state + 50, gstRowY + 11).stroke();
    } else {
      doc.moveTo(gstCol.central + 100, gstSubY).lineTo(gstCol.central + 100, gstRowY + 11).stroke();
    }
    doc.moveTo(gstCol.total, gstTableHeadY).lineTo(gstCol.total, gstRowY + 11).stroke();

    const gstEndY = gstRowY + 11;
    doc.moveTo(left, gstEndY).lineTo(right, gstEndY).stroke();

    // Tax Amount in words
    doc.font('Helvetica-Bold').fontSize(6.5).text(`Tax Amount (in words): ${numberToWordsINR(taxTotal)}`, left + 5, gstEndY + 3);
    const footerTopY = gstEndY + 13;
    doc.moveTo(left, footerTopY).lineTo(right, footerTopY).stroke();

    // 6. Footer (Declaration, Bank Details, Signature)
    const footerBottomY = bottom - 16;
    const footCol1X = left + 225;
    const footCol2X = left + 375;

    doc.moveTo(footCol1X, footerTopY).lineTo(footCol1X, footerBottomY).stroke();
    doc.moveTo(footCol2X, footerTopY).lineTo(footCol2X, footerBottomY).stroke();

    // Box 1: Declaration
    doc.font('Helvetica-Bold').fontSize(7).text('Declaration', left + 5, footerTopY + 4);
    doc.font('Helvetica').fontSize(5.5);
    const terms = input.terms || seller.terms || [
      'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
      '1. Goods once sold are subject to manufacturer warranty and store exchange policy. Please verify items and bill before leaving the counter.',
      '2. Offer Items Not Refundable',
      '3. NO EXCHANGE NO RETURN ON DISCOUNTED / SPECIAL SALE ITEMS',
      '4. Return & Exchange Timing 12PM to 9PM',
    ];
    let termY = footerTopY + 14;
    terms.forEach((line) => {
      doc.text(line, left + 5, termY, { width: 215, lineGap: 1 });
      termY += doc.heightOfString(line, { width: 215 }) + 2;
    });

    // Box 2: Bank Details
    const bank = input.bankDetails || {
      accountName: seller.companyName,
      bankName: 'Federal Bank',
      accountNumber: '',
      ifsc: '',
      branch: '',
    };
    doc.font('Helvetica-Bold').fontSize(7).text('Bank Details', footCol1X + 5, footerTopY + 4);
    let bankY = footerTopY + 15;
    doc.font('Helvetica').fontSize(6);
    doc.text(`Account Holder Name: ${bank.accountName}`, footCol1X + 5, bankY);
    bankY += 9;
    doc.text(`Bank Name: ${bank.bankName}`, footCol1X + 5, bankY);
    bankY += 9;
    doc.text(`Bank Account Number: ${bank.accountNumber || '—'}`, footCol1X + 5, bankY);
    bankY += 9;
    doc.text(`IFSC Code: ${bank.ifsc || '—'}`, footCol1X + 5, bankY);
    bankY += 9;
    doc.text(`Branch Name: ${bank.branch || '—'}`, footCol1X + 5, bankY);

    // Box 3: Signature
    doc.font('Helvetica').fontSize(6.5).text(`for ${seller.companyName.toUpperCase()}`, footCol2X + 5, footerTopY + 4, {
      width: right - footCol2X - 10,
      align: 'right',
    });
    doc.font('Helvetica-Bold').fontSize(6.5).text('Authorised Signatory', footCol2X + 5, footerBottomY - 12, {
      width: right - footCol2X - 10,
      align: 'right',
    });

    // 7. Bottom Bar
    doc.moveTo(left, footerBottomY).lineTo(right, footerBottomY).stroke();
    const bottomBarY = footerBottomY + 3.5;
    const salesmanName = input.salesman || seller.salesman || 'Online Store';
    doc.font('Helvetica-Bold').fontSize(6).text(`Salesperson: ${salesmanName}`, left + 5, bottomBarY);
    doc.font('Helvetica').fontSize(6).text('This is a Computer Generated Invoice', left, bottomBarY, { width, align: 'center' });
    const contactText = [seller.phone1 ? `Mobile No. 1: ${seller.phone1}` : '', seller.phone2 ? `Mobile No. 2: ${seller.phone2}` : '']
      .filter(Boolean)
      .join('  ');
    doc.font('Helvetica').fontSize(6).text(contactText, right - 220, bottomBarY, { width: 215, align: 'right' });
  }
}
