import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createWriteStream, existsSync } from 'fs';
import { mkdir, readFile } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';
import PDFDocument from 'pdfkit';
import { ObjectId } from 'mongodb';
import { AppDatabaseService } from '../database/app-database.service';
import { MailService } from '../mail/mail.service';
import { AccessService, type BankDetails, type WhatsAppNumberEntry } from '../access/access.service';
import { ContentService } from '../content/content.service';

const GST_RATE = 0.05;
const QUOTE_DIR = join(process.cwd(), 'uploads', 'quotations');

const COLORS = {
  ink: '#1c1917',
  muted: '#57534e',
  faint: '#78716c',
  brand: '#8b2942',
  brandSoft: '#f8eef1',
  gold: '#b8860b',
  line: '#e7e0d5',
  surface: '#faf7f2',
  white: '#ffffff',
};

export type QuoteLineInput = {
  name: string;
  sku?: string;
  quantity: number;
  unitPrice: number;
  databaseLabel?: string;
  /** Colour picked for a colour-tracked product (already part of `name` for display). */
  colourId?: string;
  colourName?: string;
};

export type QuoteRetailer = {
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  city?: string;
};

export type QuoteStatus = 'requested' | 'quoted' | 'offered' | 'declined' | 'converted';

export type QuotationDoc = {
  _id?: ObjectId;
  quoteNo: string;
  requestId: string;
  channel: 'enquiry' | 'whatsapp' | 'request';
  status: QuoteStatus;
  retailer: QuoteRetailer;
  lines: Array<{
    name: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    /** Catalogue / requested unit price before any offer discount. */
    originalUnitPrice?: number;
    amount: number;
    databaseLabel?: string;
    databaseKey?: string;
    productId?: string;
    colourId?: string;
    colourName?: string;
  }>;
  subtotal: number;
  gstRate: number;
  gstAmount: number;
  grandTotal: number;
  /** Totals at request time (before offer discounts). */
  originalSubtotal?: number;
  originalGstAmount?: number;
  originalGrandTotal?: number;
  bankDetails: BankDetails;
  customerNote?: string;
  offerNote?: string;
  adminNote?: string;
  declineReason?: string;
  orderId?: string;
  orderNo?: string;
  pdfPath?: string;
  emailedCustomer: boolean;
  emailedManagement: boolean;
  createdAt: Date;
  updatedAt: Date;
  repliedAt?: Date;
};

@Injectable()
export class QuotationService {
  private readonly logger = new Logger(QuotationService.name);

  constructor(
    private readonly appDb: AppDatabaseService,
    private readonly mail: MailService,
    private readonly access: AccessService,
    private readonly content: ContentService,
  ) {}

  async createFromLines(input: {
    requestId?: string;
    channel: 'enquiry' | 'whatsapp' | 'request';
    retailer: QuoteRetailer;
    lines: Array<QuoteLineInput & { databaseKey?: string; productId?: string }>;
    note?: string;
    /** When false, skip customer PDF email (used for quote requests). Default true for legacy paths. */
    emailCustomer?: boolean;
    status?: QuoteStatus;
  }) {
    const lines = input.lines
      .map((line) => {
        const quantity = Math.max(1, Math.round(Number(line.quantity) || 0));
        const unitPrice = Math.max(0, Math.round(Number(line.unitPrice) || 0));
        return {
          name: String(line.name || 'Item').trim(),
          sku: String(line.sku || '').trim(),
          quantity,
          unitPrice,
          originalUnitPrice: unitPrice,
          amount: quantity * unitPrice,
          databaseLabel: line.databaseLabel,
          databaseKey: line.databaseKey,
          productId: line.productId,
          ...(line.colourId ? { colourId: line.colourId, colourName: line.colourName } : {}),
        };
      })
      .filter((line) => line.quantity > 0);

    if (!lines.length) {
      return null;
    }

    const settings = await this.access.getSettings();
    const applyGst = settings.invoiceProfile?.applyGst ?? true;
    const configuredGstRate = applyGst ? Number(settings.invoiceProfile?.gstRate ?? 5) : 0;
    const effectiveGstRate = configuredGstRate / 100;
    const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
    const gstAmount = applyGst ? Math.round(subtotal * effectiveGstRate) : 0;
    const grandTotal = subtotal + gstAmount;
    const site = await this.content.publicContent();
    const quoteNo = await this.nextQuoteNo();
    const requestId = input.requestId?.trim() || randomUUID();
    const status: QuoteStatus = input.status || (input.emailCustomer === false ? 'requested' : 'quoted');
    const now = new Date();
    const emailCustomer = input.emailCustomer !== false && status !== 'requested';

    let pdfPath: string | undefined;
    if (emailCustomer || status !== 'requested') {
      pdfPath = await this.writePdf({
        quoteNo,
        retailer: input.retailer,
        lines,
        subtotal,
        gstAmount,
        gstRate: configuredGstRate,
        grandTotal,
        bankDetails: settings.bankDetails,
        note: input.note,
        branding: site.branding,
        contactPhone: settings.phone,
        contactWhatsApp: settings.whatsapp,
      });
    }

    const doc: QuotationDoc = {
      quoteNo,
      requestId,
      channel: input.channel,
      status,
      retailer: input.retailer,
      lines,
      subtotal,
      gstRate: configuredGstRate,
      gstAmount,
      grandTotal,
      originalSubtotal: subtotal,
      originalGstAmount: gstAmount,
      originalGrandTotal: grandTotal,
      bankDetails: settings.bankDetails,
      customerNote: input.note?.trim() || undefined,
      pdfPath,
      emailedCustomer: false,
      emailedManagement: false,
      createdAt: now,
      updatedAt: now,
    };

    const inserted = await this.appDb.collection<QuotationDoc>('quotations').insertOne(doc);
    const id = String(inserted.insertedId);

    let customerOk = false;
    let managementOk = false;
    const managementEmail = settings.quotationNotifyEmail;

    if (status === 'requested') {
      if (managementEmail) {
        managementOk = await this.mail.send(
          managementEmail,
          `New quotation request ${quoteNo}`,
          `<p>New wholesale quotation request <strong>${quoteNo}</strong></p>
           <p>${escapeHtml(input.retailer.businessName)} · ${escapeHtml(input.retailer.contactName)}<br/>
           ${escapeHtml(input.retailer.email)} · ${escapeHtml(input.retailer.phone)}</p>
           <p>Subtotal: ₹${subtotal.toLocaleString('en-IN')} · GST: ₹${gstAmount.toLocaleString('en-IN')} · Total: ₹${grandTotal.toLocaleString('en-IN')}</p>
           ${input.note?.trim() ? `<p>Customer note: ${escapeHtml(input.note.trim())}</p>` : ''}
           <p>Review and reply in Admin → Quotations.</p>`,
          `New quotation request ${quoteNo}\n${input.retailer.businessName}\nTotal ₹${grandTotal}\n${input.note || ''}`,
        );
      }
    } else if (pdfPath) {
      const pdfBuffer = await readFile(pdfPath);
      if (emailCustomer) {
        customerOk = await this.mail.sendQuotation({
          to: input.retailer.email,
          quoteNo,
          retailerName: input.retailer.contactName || input.retailer.businessName,
          subtotal,
          gstAmount,
          grandTotal,
          bankDetails: settings.bankDetails,
          pdfBuffer,
          forManagement: false,
        });
      }
      if (managementEmail) {
        managementOk = await this.mail.sendQuotation({
          to: managementEmail,
          quoteNo,
          retailerName: `${input.retailer.businessName} (${input.retailer.contactName})`,
          subtotal,
          gstAmount,
          grandTotal,
          bankDetails: settings.bankDetails,
          pdfBuffer,
          forManagement: true,
          customerEmail: input.retailer.email,
          customerPhone: input.retailer.phone,
        });
      }
    }

    await this.appDb.collection('quotations').updateOne(
      { _id: inserted.insertedId },
      { $set: { emailedCustomer: customerOk, emailedManagement: managementOk } },
    );

    return {
      id,
      quoteNo,
      status,
      subtotal,
      gstRate: configuredGstRate,
      gstAmount,
      grandTotal,
      emailedCustomer: customerOk,
      emailedManagement: managementOk,
      pdfUrl: pdfPath ? `/api/storefront/quotations/${id}/pdf` : '',
      customerNote: doc.customerNote,
    };
  }

  async getPdf(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Quotation not found');
    const row = await this.appDb.collection<QuotationDoc>('quotations').findOne({ _id: new ObjectId(id) });
    if (!row?.pdfPath || !existsSync(row.pdfPath)) {
      throw new NotFoundException('Quotation PDF is not ready yet');
    }
    return { path: row.pdfPath, quoteNo: row.quoteNo };
  }

  private mapRow(row: QuotationDoc) {
    const lines = (row.lines || []).map((line) => {
      const originalUnitPrice = Math.round(Number(line.originalUnitPrice ?? line.unitPrice) || 0);
      const unitPrice = Math.round(Number(line.unitPrice) || 0);
      const quantity = Math.round(Number(line.quantity) || 0);
      return {
        ...line,
        originalUnitPrice,
        unitDiscount: Math.max(0, originalUnitPrice - unitPrice),
        lineDiscount: Math.max(0, originalUnitPrice - unitPrice) * quantity,
      };
    });
    const originalSubtotal =
      row.originalSubtotal ??
      lines.reduce((sum, line) => sum + line.quantity * line.originalUnitPrice, 0);
    const originalGstAmount = row.originalGstAmount ?? row.gstAmount;
    const originalGrandTotal = row.originalGrandTotal ?? row.grandTotal;
    const totalSaved = Math.max(0, originalGrandTotal - (row.grandTotal || 0));
    return {
      id: String(row._id),
      quoteNo: row.quoteNo,
      requestId: row.requestId,
      channel: row.channel,
      status: row.status || 'quoted',
      retailer: row.retailer,
      lines,
      subtotal: row.subtotal,
      gstRate: row.gstRate,
      gstAmount: row.gstAmount,
      grandTotal: row.grandTotal,
      originalSubtotal,
      originalGstAmount,
      originalGrandTotal,
      totalSaved,
      bankDetails: row.bankDetails,
      customerNote: row.customerNote || '',
      offerNote: row.offerNote || '',
      adminNote: row.adminNote || '',
      declineReason: row.declineReason || '',
      orderId: row.orderId || '',
      orderNo: row.orderNo || '',
      emailedCustomer: row.emailedCustomer,
      emailedManagement: row.emailedManagement,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt || row.createdAt,
      repliedAt: row.repliedAt,
      lineCount: lines.length,
      pdfUrl: row.pdfPath ? `/api/storefront/quotations/${String(row._id)}/pdf` : '',
      hasPdf: Boolean(row.pdfPath),
    };
  }

  async list(limit = 100) {
    const rows = await this.appDb
      .collection<QuotationDoc>('quotations')
      .find({})
      .sort({ createdAt: -1 })
      .limit(Math.min(500, Math.max(1, limit)))
      .toArray();
    return rows.map((row) => this.mapRow(row));
  }

  async listForCustomer(email: string, phone?: string) {
    const emailNorm = email.trim().toLowerCase();
    const phoneDigits = (phone || '').replace(/\D/g, '');
    const or: Array<Record<string, unknown>> = [];
    if (emailNorm) or.push({ 'retailer.email': emailNorm });
    if (phoneDigits.length >= 10) {
      or.push({ 'retailer.phone': { $regex: `${phoneDigits.slice(-10)}$` } });
    }
    if (!or.length) return [];
    const rows = await this.appDb
      .collection<QuotationDoc>('quotations')
      .find({ $or: or })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray();
    return rows.map((row) => this.mapRow(row));
  }

  async getById(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Quotation not found');
    const row = await this.appDb.collection<QuotationDoc>('quotations').findOne({ _id: new ObjectId(id) });
    if (!row) throw new NotFoundException('Quotation not found');
    return this.mapRow(row);
  }

  async reply(
    id: string,
    input: {
      action: 'approve' | 'offer' | 'decline';
      lines?: Array<{ name?: string; sku?: string; quantity: number; unitPrice: number }>;
      offerNote?: string;
      adminNote?: string;
      declineReason?: string;
    },
  ) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Quotation not found');
    const row = await this.appDb.collection<QuotationDoc>('quotations').findOne({ _id: new ObjectId(id) });
    if (!row) throw new NotFoundException('Quotation not found');
    if (row.status === 'converted') {
      throw new NotFoundException('This quotation was already converted to an order');
    }

    const now = new Date();
    if (input.action === 'decline') {
      const declineReason = input.declineReason?.trim();
      if (!declineReason) {
        throw new BadRequestException('Decline reason is required');
      }
      await this.appDb.collection<QuotationDoc>('quotations').updateOne(
        { _id: row._id },
        {
          $set: {
            status: 'declined',
            declineReason,
            adminNote: input.adminNote?.trim() || undefined,
            updatedAt: now,
            repliedAt: now,
          },
        },
      );
      if (row.retailer.email) {
        await this.mail.send(
          row.retailer.email,
          `Quotation ${row.quoteNo} update`,
          `<p>Hi ${escapeHtml(row.retailer.contactName || row.retailer.businessName)},</p>
           <p>Your quotation request <strong>${row.quoteNo}</strong> was declined.</p>
           <p>${escapeHtml(input.declineReason?.trim() || 'Please contact us on WhatsApp for alternatives.')}</p>`,
          `Quotation ${row.quoteNo} was declined. ${input.declineReason || ''}`,
        );
      }
      return this.getById(id);
    }

    if (input.action === 'offer' && !input.offerNote?.trim()) {
      throw new BadRequestException('Offer note is required — explain the discount or change to the customer');
    }

    const settings = await this.access.getSettings();
    const applyGst = settings.invoiceProfile?.applyGst ?? true;
    const configuredGstRate = applyGst ? Number(settings.invoiceProfile?.gstRate ?? 5) : 0;
    const lines = (input.lines?.length ? input.lines : row.lines).map((line, index) => {
      const base = row.lines[index] || row.lines[0];
      // Quantity stays as requested — admins may only lower unit price for an offer.
      const quantity = Math.max(1, Math.round(Number(base?.quantity) || Number(line.quantity) || 0));
      const originalUnitPrice = Math.max(
        0,
        Math.round(Number(base?.originalUnitPrice ?? base?.unitPrice) || 0),
      );
      const unitPrice = Math.max(0, Math.round(Number(line.unitPrice) || 0));
      if (unitPrice <= 0) {
        throw new BadRequestException(`Unit price is required for ${String(line.name || base?.name || 'item')}`);
      }
      if (originalUnitPrice > 0 && unitPrice > originalUnitPrice) {
        throw new BadRequestException(
          `Unit price for ${String(line.name || base?.name || 'item')} cannot be above ₹${originalUnitPrice}`,
        );
      }
      return {
        name: String(line.name || base?.name || 'Item').trim(),
        sku: String(line.sku || base?.sku || '').trim(),
        quantity,
        unitPrice,
        originalUnitPrice,
        amount: quantity * unitPrice,
        databaseLabel: base?.databaseLabel,
        databaseKey: base?.databaseKey,
        productId: base?.productId,
        ...(base?.colourId ? { colourId: base.colourId, colourName: base.colourName } : {}),
      };
    });
    if (input.action === 'approve') {
      const raisedOrChanged = lines.some((line) => line.unitPrice !== line.originalUnitPrice);
      if (raisedOrChanged) {
        throw new BadRequestException('Price was changed — use “Send quote with offer” instead');
      }
    }
    if (input.action === 'offer') {
      const discounted = lines.some((line) => line.unitPrice < line.originalUnitPrice);
      if (!discounted) {
        throw new BadRequestException('Lower at least one unit price before sending an offer');
      }
    }
    const originalSubtotal =
      row.originalSubtotal ??
      lines.reduce((sum, line) => sum + line.quantity * line.originalUnitPrice, 0);
    const originalGstAmount =
      row.originalGstAmount ??
      (applyGst ? Math.round(originalSubtotal * (configuredGstRate / 100)) : 0);
    const originalGrandTotal = row.originalGrandTotal ?? originalSubtotal + originalGstAmount;
    const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
    const gstAmount = applyGst ? Math.round(subtotal * (configuredGstRate / 100)) : 0;
    const grandTotal = subtotal + gstAmount;
    const status: QuoteStatus = input.action === 'offer' ? 'offered' : 'quoted';
    const site = await this.content.publicContent();
    const pdfPath = await this.writePdf({
      quoteNo: row.quoteNo,
      retailer: row.retailer,
      lines,
      subtotal,
      gstAmount,
      gstRate: configuredGstRate,
      grandTotal,
      bankDetails: settings.bankDetails,
      note: [row.customerNote, input.offerNote, input.adminNote].filter(Boolean).join('\n'),
      branding: site.branding,
      contactPhone: settings.phone,
      contactWhatsApp: settings.whatsapp,
    });
    const pdfBuffer = await readFile(pdfPath);
    const offerBreakdown =
      input.action === 'offer'
        ? {
            offerNote: input.offerNote?.trim() || '',
            originalSubtotal,
            originalGstAmount,
            originalGrandTotal,
            discountedSubtotal: subtotal,
            discountedGstAmount: gstAmount,
            discountedGrandTotal: grandTotal,
            totalSaved: Math.max(0, originalGrandTotal - grandTotal),
            lines: lines
              .filter((line) => line.unitPrice < line.originalUnitPrice)
              .map((line) => ({
                name: line.name,
                quantity: line.quantity,
                originalUnitPrice: line.originalUnitPrice,
                unitPrice: line.unitPrice,
                unitDiscount: line.originalUnitPrice - line.unitPrice,
                lineDiscount: (line.originalUnitPrice - line.unitPrice) * line.quantity,
              })),
          }
        : undefined;
    const customerOk = await this.mail.sendQuotation({
      to: row.retailer.email,
      quoteNo: row.quoteNo,
      retailerName: row.retailer.contactName || row.retailer.businessName,
      subtotal,
      gstAmount,
      grandTotal,
      bankDetails: settings.bankDetails,
      pdfBuffer,
      forManagement: false,
      offerBreakdown,
    });

    await this.appDb.collection<QuotationDoc>('quotations').updateOne(
      { _id: row._id },
      {
        $set: {
          status,
          lines,
          subtotal,
          gstRate: configuredGstRate,
          gstAmount,
          grandTotal,
          originalSubtotal,
          originalGstAmount,
          originalGrandTotal,
          offerNote: input.offerNote?.trim() || undefined,
          adminNote: input.adminNote?.trim() || undefined,
          pdfPath,
          emailedCustomer: customerOk,
          updatedAt: now,
          repliedAt: now,
        },
      },
    );
    return this.getById(id);
  }

  async markConverted(id: string, orderId: string, orderNo: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Quotation not found');
    await this.appDb.collection<QuotationDoc>('quotations').updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          status: 'converted',
          orderId,
          orderNo,
          updatedAt: new Date(),
        },
      },
    );
    return this.getById(id);
  }

  private async nextQuoteNo() {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = await this.appDb.collection('quotations').countDocuments({
      createdAt: { $gte: new Date(new Date().toISOString().slice(0, 10)) },
    });
    return `QT-${stamp}-${String(count + 1).padStart(4, '0')}`;
  }

  private inr(value: number) {
    return `₹${value.toLocaleString('en-IN')}`;
  }

  private resolveLogoPath(logoUrl?: string): string | null {
    const candidates: string[] = [];
    const url = (logoUrl || '').trim();
    if (url.startsWith('/api/content/media/')) {
      const filename = url.split('/').pop();
      if (filename) candidates.push(join(process.cwd(), 'uploads', 'site', filename));
    } else if (url.startsWith('/') && !url.startsWith('//')) {
      candidates.push(join(process.cwd(), 'public', url.slice(1)));
      candidates.push(join(process.cwd(), '..', 'b2bfrontend', 'public', url.slice(1)));
    } else if (url && !/^https?:/i.test(url)) {
      candidates.push(url);
    }
    candidates.push(join(process.cwd(), 'assets', 'logo.png'));
    candidates.push(join(process.cwd(), '..', 'b2bfrontend', 'public', 'logo.png'));
    return candidates.find((path) => existsSync(path)) || null;
  }

  private async writePdf(input: {
    quoteNo: string;
    retailer: QuoteRetailer;
    lines: QuotationDoc['lines'];
    subtotal: number;
    gstAmount: number;
    gstRate?: number;
    grandTotal: number;
    bankDetails: BankDetails;
    note?: string;
    branding: {
      name: string;
      slogan: string;
      tagline: string;
      address: string;
      locationNote: string;
      copyright: string;
      logoUrl: string;
    };
    contactPhone: string;
    contactWhatsApp: string;
  }) {
    await mkdir(QUOTE_DIR, { recursive: true });
    const filename = `${input.quoteNo.replace(/[^A-Za-z0-9_-]/g, '_')}-${randomUUID().slice(0, 8)}.pdf`;
    const fullPath = join(QUOTE_DIR, filename);
    const logoPath = this.resolveLogoPath(input.branding.logoUrl);
    const company = input.branding.name || 'Bilal Textiles';
    const issuedAt = new Date();
    const validTill = new Date(issuedAt.getTime() + 7 * 24 * 60 * 60 * 1000);

    await new Promise<void>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 48, bottom: 72, left: 42, right: 42 },
        info: {
          Title: `Quotation ${input.quoteNo}`,
          Author: company,
          Subject: 'Wholesale quotation',
        },
      });
      const stream = createWriteStream(fullPath);
      doc.pipe(stream);

      const pageWidth = doc.page.width;
      const left = doc.page.margins.left;
      const right = pageWidth - doc.page.margins.right;
      const contentWidth = right - left;
      let pageNo = 1;

      const drawHeader = () => {
        const top = 28;
        if (logoPath) {
          try {
            doc.image(logoPath, left, top, { fit: [52, 52] });
          } catch (error) {
            this.logger.warn(`Unable to embed logo: ${error instanceof Error ? error.message : error}`);
          }
        }

        const textLeft = logoPath ? left + 64 : left;
        doc
          .fillColor(COLORS.ink)
          .font('Helvetica-Bold')
          .fontSize(18)
          .text(company, textLeft, top + 2, { width: contentWidth - (logoPath ? 64 : 0) - 200 });
        doc
          .fillColor(COLORS.brand)
          .font('Helvetica')
          .fontSize(9)
          .text(input.branding.slogan || input.branding.tagline || 'Wholesale trade', textLeft, top + 24, {
            width: 260,
          });
        doc
          .fillColor(COLORS.muted)
          .fontSize(8)
          .text(input.branding.tagline || 'B2B · Bulk orders', textLeft, top + 38, { width: 260 });

        const metaX = right - 190;
        doc
          .fillColor(COLORS.muted)
          .fontSize(8)
          .text(input.branding.address || '', metaX, top + 4, { width: 190, align: 'right' });
        const contactBits = [
          input.contactPhone ? `Tel ${input.contactPhone}` : '',
          input.contactWhatsApp ? `WhatsApp +${input.contactWhatsApp.replace(/\D/g, '')}` : '',
        ]
          .filter(Boolean)
          .join('  ·  ');
        if (contactBits) {
          doc.text(contactBits, metaX, top + 42, { width: 190, align: 'right' });
        }

        doc
          .moveTo(left, top + 62)
          .lineTo(right, top + 62)
          .lineWidth(1.5)
          .strokeColor(COLORS.brand)
          .stroke();
        doc
          .moveTo(left, top + 66)
          .lineTo(right, top + 66)
          .lineWidth(0.5)
          .strokeColor(COLORS.gold)
          .stroke();

        doc.y = top + 80;
      };

      const drawFooter = () => {
        const savedY = doc.y;
        const footerTop = doc.page.height - 50;
        const previousBottom = doc.page.margins.bottom;
        // PDFKit auto-paginates text past the bottom margin — allow footer in that zone.
        doc.page.margins.bottom = 0;
        doc.save();
        doc
          .moveTo(left, footerTop)
          .lineTo(right, footerTop)
          .lineWidth(0.8)
          .strokeColor(COLORS.line)
          .stroke();
        doc
          .fillColor(COLORS.faint)
          .font('Helvetica')
          .fontSize(7.5)
          .text(
            `${company}${input.branding.locationNote ? ` · ${input.branding.locationNote}` : ''} · Wholesale quotation`,
            left,
            footerTop + 8,
            { width: contentWidth - 70, align: 'left', lineBreak: false },
          );
        doc.text(
          input.branding.copyright || `© ${issuedAt.getFullYear()} ${company}. All rights reserved.`,
          left,
          footerTop + 20,
          { width: contentWidth - 70, lineBreak: false },
        );
        doc
          .fillColor(COLORS.muted)
          .fontSize(8)
          .text(`Page ${pageNo}`, right - 50, footerTop + 14, {
            width: 50,
            align: 'right',
            lineBreak: false,
          });
        doc.restore();
        doc.page.margins.bottom = previousBottom;
        doc.y = savedY;
      };

      doc.on('pageAdded', () => {
        pageNo += 1;
        drawHeader();
        drawFooter();
      });

      drawHeader();
      drawFooter();

      const titleY = doc.y;
      doc.rect(left, titleY, contentWidth, 28).fill(COLORS.brand);
      doc
        .fillColor(COLORS.white)
        .font('Helvetica-Bold')
        .fontSize(13)
        .text('WHOLESALE QUOTATION', left, titleY + 8, {
          width: contentWidth,
          align: 'center',
          lineBreak: false,
        });
      doc.y = titleY + 40;

      const cardTop = doc.y;
      const cardGap = 14;
      const cardWidth = (contentWidth - cardGap) / 2;

      doc.roundedRect(left, cardTop, cardWidth, 78, 6).fill(COLORS.surface);
      doc.roundedRect(left + cardWidth + cardGap, cardTop, cardWidth, 78, 6).fill(COLORS.surface);

      doc
        .fillColor(COLORS.brand)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('QUOTE DETAILS', left + 12, cardTop + 10);
      doc
        .fillColor(COLORS.ink)
        .font('Helvetica')
        .fontSize(9)
        .text(`Quote No.  ${input.quoteNo}`, left + 12, cardTop + 26)
        .text(`Date           ${issuedAt.toLocaleDateString('en-IN')}`, left + 12, cardTop + 40)
        .text(`Valid till     ${validTill.toLocaleDateString('en-IN')}`, left + 12, cardTop + 54);

      const billX = left + cardWidth + cardGap + 12;
      doc
        .fillColor(COLORS.brand)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('BILL TO', billX, cardTop + 10);
      doc
        .fillColor(COLORS.ink)
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(input.retailer.businessName || 'Retailer', billX, cardTop + 24, { width: cardWidth - 24 });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(COLORS.muted)
        .text(
          [input.retailer.contactName, input.retailer.email, input.retailer.phone, input.retailer.city]
            .filter(Boolean)
            .join('\n'),
          billX,
          cardTop + 40,
          { width: cardWidth - 24, height: 32 },
        );

      doc.y = cardTop + 94;

      const cols = {
        no: left,
        item: left + 28,
        sku: left + 250,
        qty: left + 330,
        rate: left + 380,
        amount: left + 450,
      };
      const rowH = 22;
      const ensureSpace = (needed: number) => {
        if (doc.y + needed > doc.page.height - 70) {
          doc.addPage();
          return true;
        }
        return false;
      };

      const drawTableHeader = () => {
        doc.rect(left, doc.y, contentWidth, 22).fill(COLORS.ink);
        const y = doc.y + 7;
        doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(8);
        doc.text('#', cols.no + 6, y, { width: 18 });
        doc.text('Item description', cols.item, y, { width: 210 });
        doc.text('SKU', cols.sku, y, { width: 70 });
        doc.text('Qty', cols.qty, y, { width: 40, align: 'right' });
        doc.text('Rate', cols.rate, y, { width: 58, align: 'right' });
        doc.text('Amount', cols.amount, y, { width: right - cols.amount - 6, align: 'right' });
        doc.y += 22;
      };

      drawTableHeader();

      input.lines.forEach((line, index) => {
        if (ensureSpace(rowH + 4)) drawTableHeader();
        const y = doc.y;
        if (index % 2 === 0) {
          doc.rect(left, y, contentWidth, rowH).fill(COLORS.brandSoft);
        }
        doc.fillColor(COLORS.ink).font('Helvetica').fontSize(8.5);
        doc.text(String(index + 1), cols.no + 6, y + 6, { width: 18 });
        doc.font('Helvetica-Bold').text(line.name, cols.item, y + 6, { width: 210, height: 14, ellipsis: true });
        doc
          .font('Helvetica')
          .fillColor(COLORS.muted)
          .text(line.sku || '—', cols.sku, y + 6, { width: 70, ellipsis: true });
        doc.fillColor(COLORS.ink).text(String(line.quantity), cols.qty, y + 6, { width: 40, align: 'right' });
        doc.text(this.inr(line.unitPrice), cols.rate, y + 6, { width: 58, align: 'right' });
        doc.font('Helvetica-Bold').text(this.inr(line.amount), cols.amount, y + 6, {
          width: right - cols.amount - 6,
          align: 'right',
        });
        doc.y = y + rowH;
        doc
          .moveTo(left, doc.y)
          .lineTo(right, doc.y)
          .lineWidth(0.4)
          .strokeColor(COLORS.line)
          .stroke();
      });

      doc.y += 14;
      ensureSpace(160);

      const totalsW = 210;
      const totalsX = right - totalsW;
      const totalsTop = doc.y;
      doc.roundedRect(totalsX, totalsTop, totalsW, 78, 6).lineWidth(1).strokeColor(COLORS.line).stroke();
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(9)
        .text('Subtotal', totalsX + 12, totalsTop + 12)
        .text(
          input.gstAmount > 0 ? `GST (${input.gstRate ?? 5}% exclusive)` : 'GST (Exempt / 0%)',
          totalsX + 12,
          totalsTop + 28,
        );
      doc
        .fillColor(COLORS.ink)
        .text(this.inr(input.subtotal), totalsX + 12, totalsTop + 12, { width: totalsW - 24, align: 'right' })
        .text(this.inr(input.gstAmount), totalsX + 12, totalsTop + 28, { width: totalsW - 24, align: 'right' });
      doc.rect(totalsX, totalsTop + 48, totalsW, 30).fill(COLORS.brand);
      doc
        .fillColor(COLORS.white)
        .font('Helvetica-Bold')
        .fontSize(10)
        .text('Grand total', totalsX + 12, totalsTop + 57)
        .text(this.inr(input.grandTotal), totalsX + 12, totalsTop + 57, {
          width: totalsW - 24,
          align: 'right',
        });

      doc.y = totalsTop + 96;

      ensureSpace(110);
      doc
        .fillColor(COLORS.brand)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('PAYMENT DETAILS', left, doc.y);
      doc.y += 8;
      const bankTop = doc.y;
      doc.roundedRect(left, bankTop, contentWidth, 72, 6).fill(COLORS.surface);
      doc
        .fillColor(COLORS.ink)
        .font('Helvetica')
        .fontSize(9)
        .text(`Account name    ${input.bankDetails.accountName || '—'}`, left + 14, bankTop + 12)
        .text(`Bank                  ${input.bankDetails.bankName || '—'}`, left + 14, bankTop + 26)
        .text(`Account no.       ${input.bankDetails.accountNumber || '—'}`, left + 14, bankTop + 40)
        .text(
          `IFSC / Branch     ${[input.bankDetails.ifsc, input.bankDetails.branch].filter(Boolean).join(' · ') || '—'}`,
          left + 14,
          bankTop + 54,
        );
      doc.y = bankTop + 86;

      if (input.note?.trim()) {
        ensureSpace(40);
        doc
          .fillColor(COLORS.brand)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text('CUSTOMER NOTE', left, doc.y);
        doc.y += 6;
        doc
          .fillColor(COLORS.muted)
          .font('Helvetica')
          .fontSize(9)
          .text(input.note.trim(), left, doc.y, { width: contentWidth });
        doc.y += 12;
      }

      ensureSpace(70);
      doc
        .fillColor(COLORS.brand)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('TERMS & NOTES', left, doc.y);
      doc.y += 6;
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(8)
        .text(
          [
            '1. This is a wholesale quotation, not a tax invoice. Final billing is raised after order confirmation.',
            '2. Prices are exclusive of 5% GST unless otherwise stated. Stock availability is subject to confirmation.',
            '3. Online payment will be enabled soon. Please pay by bank transfer and share the UTR on WhatsApp.',
            '4. Quote validity is 7 days from the issue date unless revised in writing.',
          ].join('\n'),
          left,
          doc.y,
          { width: contentWidth, lineGap: 2 },
        );

      doc.y += 28;
      ensureSpace(40);
      doc
        .fillColor(COLORS.ink)
        .font('Helvetica-Oblique')
        .fontSize(9)
        .text('Thank you for your business. We look forward to fulfilling your wholesale order.', left, doc.y, {
          width: contentWidth,
          align: 'center',
        });

      doc.end();
      stream.on('finish', () => resolve());
      stream.on('error', reject);
    });

    return fullPath;
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type { WhatsAppNumberEntry };
