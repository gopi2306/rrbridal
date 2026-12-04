import { Injectable, Logger } from '@nestjs/common';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import PDFDocument from 'pdfkit';

const RECEIPT_DIR = join(process.cwd(), 'uploads', 'receipts');

export type PaymentReceiptInput = {
  receiptNo: string;
  orderNo: string;
  orderDate: Date | string;
  paymentId: string;
  paymentMode: string;
  amountPaid: number;
  seller: {
    companyName: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    stateName: string;
    pincode: string;
    phone1: string;
    phone2?: string;
  };
  customer: {
    name: string;
    businessName?: string;
    phone?: string;
    email?: string;
    address?: string;
    city?: string;
    stateName?: string;
    pincode?: string;
    gstin?: string;
  };
  lines: Array<{
    description: string;
    quantity: number;
    bundlePieces: number;
    totalPieces: number;
    rate: number;
    amount: number;
  }>;
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
};

export type PaymentReceiptResult = {
  fileName: string;
  filePath: string;
  buffer: Buffer;
};

function formatCurrency(val: number): string {
  const rounded = Math.round((val + Number.EPSILON) * 100) / 100;
  const parts = rounded.toFixed(2).split('.');
  let integerPart = parts[0];
  const decimalPart = parts[1];

  const lastThree = integerPart.substring(integerPart.length - 3);
  const otherNumbers = integerPart.substring(0, integerPart.length - 3);
  if (otherNumbers !== '') {
    integerPart = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree;
  } else {
    integerPart = lastThree;
  }
  return `${integerPart}.${decimalPart}`;
}

@Injectable()
export class PaymentReceiptService {
  private readonly logger = new Logger(PaymentReceiptService.name);

  constructor() {
    if (!existsSync(RECEIPT_DIR)) {
      mkdirSync(RECEIPT_DIR, { recursive: true });
    }
  }

  async generate(input: PaymentReceiptInput): Promise<PaymentReceiptResult> {
    const fileName = `Receipt-${input.orderNo.replace(/[^a-zA-Z0-9_-]/g, '_')}-${randomUUID().slice(0, 6)}.pdf`;
    const filePath = join(RECEIPT_DIR, fileName);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 36,
      });

      const writeStream = createWriteStream(filePath);
      const buffers: Buffer[] = [];

      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => {
        resolve({
          fileName,
          filePath,
          buffer: Buffer.concat(buffers),
        });
      });
      doc.on('error', (err) => reject(err));
      doc.pipe(writeStream);

      // Header Banner
      doc.rect(36, 36, 523, 70).fill('#1c1917');
      doc.fillColor('#ffffff').fontSize(16).font('Helvetica-Bold')
        .text(input.seller.companyName.toUpperCase(), 48, 48);
      doc.fontSize(8).font('Helvetica').fillColor('#d6d3d1')
        .text(`${input.seller.addressLine1}, ${input.seller.city}, ${input.seller.stateName} - ${input.seller.pincode}`, 48, 68)
        .text(`Ph: ${input.seller.phone1}${input.seller.phone2 ? ' / ' + input.seller.phone2 : ''}`, 48, 80);

      doc.fillColor('#ffffff').fontSize(14).font('Helvetica-Bold')
        .text('PAYMENT RECEIPT', 380, 48, { width: 165, align: 'right' });
      doc.fontSize(8).font('Helvetica').fillColor('#a8a29e')
        .text('Acknowledgement of Payment', 380, 66, { width: 165, align: 'right' });

      // Receipt Meta Box
      let y = 120;
      doc.rect(36, y, 523, 75).strokeColor('#e7e5e4').lineWidth(1).stroke();

      // Left Column: Customer
      doc.fillColor('#78716c').fontSize(7).font('Helvetica-Bold').text('RECEIVED FROM', 46, y + 10);
      doc.fillColor('#1c1917').fontSize(9).font('Helvetica-Bold').text(input.customer.name, 46, y + 22);
      if (input.customer.businessName) {
        doc.fontSize(8).font('Helvetica').fillColor('#44403c').text(input.customer.businessName, 46, y + 34);
      }
      doc.fontSize(8).font('Helvetica').fillColor('#57534e')
        .text(`${input.customer.phone || ''}  ${input.customer.email ? '· ' + input.customer.email : ''}`, 46, y + 46)
        .text(`${input.customer.city || ''}, ${input.customer.stateName || ''}`, 46, y + 58);

      // Right Column: Receipt Details
      const rx = 340;
      doc.fillColor('#78716c').fontSize(7).font('Helvetica-Bold').text('RECEIPT DETAILS', rx, y + 10);
      doc.fontSize(8).font('Helvetica').fillColor('#57534e')
        .text('Receipt No:', rx, y + 22)
        .text('Order Ref:', rx, y + 34)
        .text('Payment ID:', rx, y + 46)
        .text('Date & Time:', rx, y + 58);

      doc.font('Helvetica-Bold').fillColor('#1c1917')
        .text(input.receiptNo, rx + 65, y + 22)
        .text(input.orderNo, rx + 65, y + 34)
        .text(input.paymentId || '—', rx + 65, y + 46)
        .text(new Date(input.orderDate).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }), rx + 65, y + 58);

      // Items Table Header
      y = 210;
      doc.rect(36, y, 523, 22).fill('#f5f5f4');
      doc.fillColor('#44403c').fontSize(8).font('Helvetica-Bold')
        .text('SL', 46, y + 7)
        .text('ITEM DESCRIPTION', 75, y + 7)
        .text('QTY / UNITS', 320, y + 7, { width: 80, align: 'center' })
        .text('RATE (INR)', 410, y + 7, { width: 65, align: 'right' })
        .text('AMOUNT (INR)', 485, y + 7, { width: 65, align: 'right' });

      y += 22;
      doc.lineWidth(0.5).strokeColor('#e7e5e4');

      input.lines.forEach((line, idx) => {
        const rowH = 24;
        doc.rect(36, y, 523, rowH).stroke();

        doc.fillColor('#78716c').fontSize(8).font('Helvetica')
          .text(String(idx + 1), 46, y + 8);
        doc.fillColor('#1c1917').fontSize(8).font('Helvetica-Bold')
          .text(line.description, 75, y + 8, { width: 235, ellipsis: true });

        const unitText = line.bundlePieces > 1
          ? `${line.quantity} bnd (${line.totalPieces} pcs)`
          : `${line.quantity} pcs`;

        doc.font('Helvetica').fillColor('#44403c')
          .text(unitText, 320, y + 8, { width: 80, align: 'center' })
          .text(formatCurrency(line.rate), 410, y + 8, { width: 65, align: 'right' });

        doc.font('Helvetica-Bold').fillColor('#1c1917')
          .text(formatCurrency(line.amount), 485, y + 8, { width: 65, align: 'right' });

        y += rowH;
      });

      // Total Breakdown Box
      y += 10;
      const totalBoxY = y;
      doc.rect(330, totalBoxY, 229, 65).strokeColor('#e7e5e4').stroke();

      doc.fontSize(8).font('Helvetica').fillColor('#57534e')
        .text('Subtotal:', 340, totalBoxY + 8)
        .text('GST / Taxes:', 340, totalBoxY + 22)
        .font('Helvetica-Bold').fillColor('#1c1917')
        .text('Total Paid:', 340, totalBoxY + 40);

      doc.font('Helvetica').fillColor('#57534e')
        .text(`INR ${formatCurrency(input.subtotal)}`, 440, totalBoxY + 8, { width: 110, align: 'right' })
        .text(`INR ${formatCurrency(input.taxTotal)}`, 440, totalBoxY + 22, { width: 110, align: 'right' });

      doc.font('Helvetica-Bold').fontSize(10).fillColor('#047857')
        .text(`INR ${formatCurrency(input.grandTotal)}`, 440, totalBoxY + 40, { width: 110, align: 'right' });

      // Notice / Status Box
      doc.rect(36, totalBoxY, 280, 65).fill('#ecfdf5').strokeColor('#a7f3d0').stroke();
      doc.fillColor('#065f46').fontSize(8).font('Helvetica-Bold')
        .text('PAYMENT STATUS: CONFIRMED VIA RAZORPAY', 46, totalBoxY + 10);
      doc.font('Helvetica').fontSize(7.5).fillColor('#047857')
        .text('This document confirms that your online wholesale payment was received in full. Your order is pending verification by our team.', 46, totalBoxY + 24, { width: 260, lineGap: 2 });
      doc.text('An official order confirmation & dispatch notice will follow shortly.', 46, totalBoxY + 48, { width: 260 });

      // Footer
      doc.fontSize(7.5).font('Helvetica').fillColor('#a8a29e')
        .text('Note: This is an electronic payment receipt and does not substitute an official GST Tax Invoice. Tax Invoices are issued upon dispatch by Bilal Textiles.', 36, 750, { width: 523, align: 'center' });

      doc.end();
    });
  }
}
