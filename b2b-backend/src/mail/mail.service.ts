import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';

type SmtpProfile = {
  label: string;
  host: string;
  port: number;
  secure: boolean;
};

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: Transporter;
  private transporterLabel?: string;

  async send(to: string, subject: string, html: string, text: string): Promise<boolean> {
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();
    if (!user || !pass || smtpProfiles().length === 0) {
      this.logger.warn(`SMTP is not configured; skipped email to ${to}: ${subject}`);
      return false;
    }
    const from = process.env.SMTP_FROM?.trim() || user;
    const errors: string[] = [];

    if (this.transporter) {
      try {
        await this.transporter.sendMail({ from, to, subject, html, text });
        return true;
      } catch (error) {
        errors.push(`${this.transporterLabel ?? 'cached'}: ${errorMessage(error)}`);
        this.transporter = undefined;
        this.transporterLabel = undefined;
      }
    }

    for (const profile of smtpProfiles()) {
      try {
        const transport = createTransport(transportOptions(profile, user, pass));
        await transport.sendMail({ from, to, subject, html, text });
        this.transporter = transport;
        this.transporterLabel = profile.label;
        this.logger.log(`Sent email to ${to} via ${profile.label}`);
        return true;
      } catch (error) {
        const detail = errorMessage(error);
        errors.push(`${profile.label}: ${detail}`);
        this.logger.warn(`SMTP ${profile.label} failed (${detail})`);
        if (isAuthError(error)) break;
      }
    }

    this.logger.error(`Failed to send email to ${to}: ${errors.join(' | ')}`);
    return false;
  }

  async sendApproved(to: string, name: string, unlockUrl: string, accessLevel: 'full' | 'catalogue') {
    const greeting = (name ?? '').trim() || 'there';
    const accessNote =
      accessLevel === 'full'
        ? 'Your private catalogue access is ready, including pricing.'
        : 'Your private catalogue access is ready. Pricing is shared over WhatsApp after you enquire.';
    const subject = 'Your catalogue access is ready';
    const text = `Hi ${greeting},\n\n${accessNote}\n\nOpen this private link to continue:\n${unlockUrl}\n\nIf you did not request access, you can ignore this email.`;
    const html = `
      <p>Hi ${escapeHtml(greeting)},</p>
      <p>${escapeHtml(accessNote)}</p>
      <p><a href="${escapeHtml(unlockUrl)}">Open the catalogue</a></p>
      <p style="color:#78716c;font-size:13px">This link is private. If you did not request access, you can ignore this email.</p>
    `;
    return this.send(to, subject, html, text);
  }

  async sendRejected(to: string, name: string) {
    const greeting = (name ?? '').trim() || 'there';
    const subject = 'Update on your catalogue access request';
    const text = `Hi ${greeting},\n\nThank you for your interest. This catalogue stays private, and we are unable to offer access on this occasion.\n\nIf you already work with us, please reply to this email and we will take another look.`;
    const html = `
      <p>Hi ${escapeHtml(greeting)},</p>
      <p>Thank you for your interest. This catalogue stays private, and we are unable to offer access on this occasion.</p>
      <p>If you already work with us, please reply to this email and we will take another look.</p>
    `;
    return this.send(to, subject, html, text);
  }

  async sendQuotation(input: {
    to: string;
    quoteNo: string;
    retailerName: string;
    subtotal: number;
    gstAmount: number;
    grandTotal: number;
    bankDetails: {
      accountName: string;
      bankName: string;
      accountNumber: string;
      ifsc: string;
      branch: string;
    };
    pdfBuffer: Buffer;
    forManagement: boolean;
    customerEmail?: string;
    customerPhone?: string;
    offerBreakdown?: {
      offerNote: string;
      originalSubtotal: number;
      originalGstAmount: number;
      originalGrandTotal: number;
      discountedSubtotal: number;
      discountedGstAmount: number;
      discountedGrandTotal: number;
      totalSaved: number;
      lines: Array<{
        name: string;
        quantity: number;
        originalUnitPrice: number;
        unitPrice: number;
        unitDiscount: number;
        lineDiscount: number;
      }>;
    };
  }) {
    const subject = input.forManagement
      ? `New wholesale quotation ${input.quoteNo}`
      : input.offerBreakdown
        ? `Your discount offer ${input.quoteNo}`
        : `Your quotation ${input.quoteNo}`;
    const bank = input.bankDetails;
    const offer = input.offerBreakdown;
    const offerText = offer
      ? [
          '',
          'Discount offer breakdown',
          offer.offerNote ? `Note: ${offer.offerNote}` : '',
          ...offer.lines.map(
            (line) =>
              `• ${line.name}: was ${inr(line.originalUnitPrice)} → now ${inr(line.unitPrice)} (saved ${inr(line.unitDiscount)} per piece × ${line.quantity} = ${inr(line.lineDiscount)} on this item)`,
          ),
          `Original total: ${inr(offer.originalGrandTotal)}`,
          `Offer total: ${inr(offer.discountedGrandTotal)}`,
          `You saved: ${inr(offer.totalSaved)}`,
        ].filter(Boolean)
      : [];
    const offerHtml = offer
      ? `
      <div style="margin:16px 0;padding:14px 16px;border:1px solid #f5d0a9;border-radius:12px;background:#fff7ed">
        <p style="margin:0 0 8px;font-weight:700;color:#9a3412">Discount offer breakdown</p>
        ${offer.offerNote ? `<p style="margin:0 0 10px;color:#7c2d12">${escapeHtml(offer.offerNote)}</p>` : ''}
        <table style="width:100%;border-collapse:collapse;font-size:13px;color:#1c1917">
          <thead>
            <tr>
              <th align="left" style="padding:4px 0;border-bottom:1px solid #fed7aa">Item</th>
              <th align="right" style="padding:4px 0;border-bottom:1px solid #fed7aa">Was</th>
              <th align="right" style="padding:4px 0;border-bottom:1px solid #fed7aa">Now</th>
              <th align="right" style="padding:4px 0;border-bottom:1px solid #fed7aa">Saved / piece</th>
              <th align="right" style="padding:4px 0;border-bottom:1px solid #fed7aa">Item discount</th>
            </tr>
          </thead>
          <tbody>
            ${offer.lines
              .map(
                (line) => `
              <tr>
                <td style="padding:6px 0;border-bottom:1px solid #ffedd5">${escapeHtml(line.name)} × ${line.quantity}</td>
                <td align="right" style="padding:6px 0;border-bottom:1px solid #ffedd5">${escapeHtml(inr(line.originalUnitPrice))}</td>
                <td align="right" style="padding:6px 0;border-bottom:1px solid #ffedd5">${escapeHtml(inr(line.unitPrice))}</td>
                <td align="right" style="padding:6px 0;border-bottom:1px solid #ffedd5">${escapeHtml(inr(line.unitDiscount))}</td>
                <td align="right" style="padding:6px 0;border-bottom:1px solid #ffedd5">${escapeHtml(inr(line.lineDiscount))}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
        <ul style="margin:12px 0 0;padding-left:18px;color:#7c2d12">
          <li>Original quote total: <strong>${escapeHtml(inr(offer.originalGrandTotal))}</strong></li>
          <li>Discounted total: <strong>${escapeHtml(inr(offer.discountedGrandTotal))}</strong></li>
          <li>You saved: <strong>${escapeHtml(inr(offer.totalSaved))}</strong></li>
        </ul>
      </div>`
      : '';
    const text = [
      `Hi ${input.retailerName},`,
      '',
      `Quotation ${input.quoteNo}`,
      `Subtotal: ${inr(input.subtotal)}`,
      `GST: ${inr(input.gstAmount)}`,
      `Grand total: ${inr(input.grandTotal)}`,
      ...offerText,
      '',
      'Bank details:',
      `${bank.accountName} · ${bank.bankName}`,
      `A/C ${bank.accountNumber} · IFSC ${bank.ifsc} · ${bank.branch}`,
      input.forManagement
        ? `\nCustomer: ${input.customerEmail || ''} · ${input.customerPhone || ''}`
        : '\nPlease find the PDF quotation attached. You can also convert this quote to an order from My Enquiries.',
    ].join('\n');
    const html = `
      <p>Hi ${escapeHtml(input.retailerName)},</p>
      <p><strong>Quotation ${escapeHtml(input.quoteNo)}</strong></p>
      <ul>
        <li>Subtotal: ${escapeHtml(inr(input.subtotal))}</li>
        <li>GST: ${escapeHtml(inr(input.gstAmount))}</li>
        <li><strong>Grand total: ${escapeHtml(inr(input.grandTotal))}</strong></li>
      </ul>
      ${offerHtml}
      <p><strong>Bank details</strong><br/>
      ${escapeHtml(bank.accountName)} · ${escapeHtml(bank.bankName)}<br/>
      A/C ${escapeHtml(bank.accountNumber)} · IFSC ${escapeHtml(bank.ifsc)} · ${escapeHtml(bank.branch)}</p>
      ${
        input.forManagement
          ? `<p>Customer: ${escapeHtml(input.customerEmail || '')} · ${escapeHtml(input.customerPhone || '')}</p>`
          : '<p>PDF quotation is attached. You can also convert this quote to an order from <strong>My Enquiries</strong>.</p>'
      }
    `;
    return this.sendWithAttachment(input.to, subject, html, text, {
      filename: `${input.quoteNo}.pdf`,
      content: input.pdfBuffer,
      contentType: 'application/pdf',
    });
  }

  async sendPaymentReceipt(input: {
    to: string;
    customerName: string;
    orderNo: string;
    receiptNo: string;
    grandTotal: number;
    paymentId: string;
    pdfBuffer: Buffer;
  }): Promise<boolean> {
    const subject = `Payment Received · Order ${input.orderNo} · ${inr(input.grandTotal)}`;
    const text = [
      `Hi ${input.customerName},`,
      `Thank you for your payment of ${inr(input.grandTotal)}. We have received it securely via Razorpay (Ref: ${input.paymentId}).`,
      `Order No: ${input.orderNo}`,
      `Receipt No: ${input.receiptNo}`,
      'Your order has been placed and is currently under review by our team. You will receive an official order confirmation shortly once stock and delivery details are verified.',
      'Your electronic Payment Receipt is attached to this email.',
    ].join('\n');

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1c1917; max-width: 600px; margin: 0 auto; line-height: 1.5;">
        <h2 style="color: #047857; margin-bottom: 8px;">Payment Received Successfully</h2>
        <p>Hi <strong>${escapeHtml(input.customerName)}</strong>,</p>
        <p>
          We have received your wholesale payment of <strong>${escapeHtml(inr(input.grandTotal))}</strong> via Razorpay.
        </p>
        <div style="background: #f5f5f4; border: 1px solid #e7e5e4; border-radius: 8px; padding: 14px; margin: 16px 0;">
          <p style="margin: 0 0 6px 0; font-size: 13px;"><strong>Order Reference:</strong> ${escapeHtml(input.orderNo)}</p>
          <p style="margin: 0 0 6px 0; font-size: 13px;"><strong>Receipt No:</strong> ${escapeHtml(input.receiptNo)}</p>
          <p style="margin: 0 0 6px 0; font-size: 13px;"><strong>Payment ID:</strong> ${escapeHtml(input.paymentId)}</p>
          <p style="margin: 0; font-size: 13px;"><strong>Status:</strong> <span style="background: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-weight: bold;">Under Admin Review</span></p>
        </div>
        <p style="font-size: 14px; color: #44403c;">
          Our dispatch team is currently verifying stock and preparing your consignment. An official <strong>Order Confirmation</strong> will be sent to you shortly.
        </p>
        <p style="font-size: 13px; color: #57534e;">
          Your official payment receipt is attached to this email for your records.
        </p>
        <p style="color: #a8a29e; font-size: 12px; margin-top: 24px;">
          Bilal Textiles · Wholesale & Bulk Manufacturer
        </p>
      </div>
    `;

    return this.sendWithAttachment(input.to, subject, html, text, {
      filename: `${input.receiptNo}.pdf`,
      content: input.pdfBuffer,
      contentType: 'application/pdf',
    });
  }

  async sendOrderStatusUpdate(input: {
    to: string;
    customerName: string;
    orderNo: string;
    status: 'paid' | 'confirmed' | 'processing' | 'dispatched' | 'completed' | 'cancelled';
    statusRemarks?: string;
    dispatchDetails?: {
      courierName?: string;
      trackingNumber?: string;
      trackingUrl?: string;
    };
    invoiceNo?: string;
  }): Promise<boolean> {
    const statusTitles: Record<string, string> = {
      confirmed: 'Order Confirmed',
      processing: 'Order Being Processed & Packed',
      dispatched: 'Order Dispatched / Shipped',
      completed: 'Order Delivered Successfully',
      cancelled: 'Order Update / Cancellation Notice',
    };

    const title = statusTitles[input.status] || 'Order Status Updated';
    const subject = `${title} · ${input.orderNo}`;

    let bodyParagraph = '';
    if (input.status === 'confirmed') {
      bodyParagraph = `Good news! Your order has been reviewed and <strong>confirmed</strong> by our dispatch team. We are preparing the units for packing.`;
    } else if (input.status === 'processing') {
      bodyParagraph = `Your order is currently in our packaging warehouse, undergoing quality check and packing.`;
    } else if (input.status === 'dispatched') {
      bodyParagraph = `Your consignment has been dispatched!${
        input.dispatchDetails?.courierName ? `<br/><strong>Courier:</strong> ${escapeHtml(input.dispatchDetails.courierName)}` : ''
      }${
        input.dispatchDetails?.trackingNumber ? `<br/><strong>Tracking / AWB No:</strong> ${escapeHtml(input.dispatchDetails.trackingNumber)}` : ''
      }${
        input.dispatchDetails?.trackingUrl ? `<br/><a href="${escapeHtml(input.dispatchDetails.trackingUrl)}" style="color:#047857;font-weight:bold;">Track Consignment</a>` : ''
      }`;
    } else if (input.status === 'completed') {
      bodyParagraph = `Your order has been delivered. Thank you for doing business with Bilal Textiles!`;
    } else if (input.status === 'cancelled') {
      bodyParagraph = `Your order could not be fulfilled and has been cancelled.<br/><strong>Reason:</strong> ${escapeHtml(input.statusRemarks || 'Stock or operational issue')}. If paid online, our team will process the refund to your source account.`;
    }

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1c1917; max-width: 600px; margin: 0 auto; line-height: 1.5;">
        <h2 style="color: #1c1917; margin-bottom: 8px;">${escapeHtml(title)}</h2>
        <p>Hi <strong>${escapeHtml(input.customerName)}</strong>,</p>
        <p>${bodyParagraph}</p>
        <div style="background: #f5f5f4; border: 1px solid #e7e5e4; border-radius: 8px; padding: 14px; margin: 16px 0;">
          <p style="margin: 0 0 6px 0; font-size: 13px;"><strong>Order Number:</strong> ${escapeHtml(input.orderNo)}</p>
          <p style="margin: 0 0 6px 0; font-size: 13px;"><strong>Current Status:</strong> <span style="font-weight:bold;text-transform:uppercase;">${escapeHtml(input.status)}</span></p>
          ${input.invoiceNo ? `<p style="margin: 0; font-size: 13px;"><strong>Tax Invoice:</strong> ${escapeHtml(input.invoiceNo)}</p>` : ''}
        </div>
        <p style="font-size: 13px; color: #57534e;">
          You can track your order anytime on our online portal.
        </p>
        <p style="color: #a8a29e; font-size: 12px; margin-top: 24px;">
          Bilal Textiles · Wholesale & Bulk Manufacturer
        </p>
      </div>
    `;

    const text = `Hi ${input.customerName},\n\n${title} for Order ${input.orderNo}.\n\nStatus: ${input.status.toUpperCase()}\n${input.statusRemarks ? 'Remarks: ' + input.statusRemarks : ''}\n\nBilal Textiles`;

    return this.send(input.to, subject, html, text);
  }

  async sendTaxInvoice(input: {
    to: string;
    customerName: string;
    orderNo: string;
    invoiceNo: string;
    grandTotal: number;
    pdfBuffer: Buffer;
    forManagement?: boolean;
    customerEmail?: string;
    customerPhone?: string;
    paymentId?: string;
  }): Promise<boolean> {
    const subject = input.forManagement
      ? `[Paid Order] ${input.orderNo} · ${input.invoiceNo} · ${inr(input.grandTotal)}`
      : `Order Confirmed · Tax Invoice ${input.invoiceNo} · ${input.orderNo}`;

    const text = [
      input.forManagement ? 'New paid B2B order received.' : `Hi ${input.customerName},`,
      `Thank you for your order. Your payment of ${inr(input.grandTotal)} was successful.`,
      `Order No: ${input.orderNo}`,
      `Invoice No: ${input.invoiceNo}`,
      input.paymentId ? `Payment Reference: ${input.paymentId}` : '',
      input.forManagement && input.customerEmail ? `Customer: ${input.customerEmail} · ${input.customerPhone || ''}` : '',
      'Your Tax Invoice is attached to this email.',
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <div style="font-family: sans-serif; line-height: 1.5; color: #1f2937;">
        <h2 style="color: #111827; margin-bottom: 8px;">
          ${input.forManagement ? 'New Paid Order Received' : 'Order Confirmed!'}
        </h2>
        <p>Hi ${escapeHtml(input.customerName)},</p>
        <p>
          ${
            input.forManagement
              ? `A new order has been paid online via Razorpay.`
              : `Thank you for your purchase. We have received your payment of <strong>${escapeHtml(inr(input.grandTotal))}</strong>.`
          }
        </p>
        <table style="border-collapse: collapse; margin: 16px 0; font-size: 14px;">
          <tr>
            <td style="padding: 6px 12px; border: 1px solid #e5e7eb; font-weight: bold; background: #f9fafb;">Order No:</td>
            <td style="padding: 6px 12px; border: 1px solid #e5e7eb;">${escapeHtml(input.orderNo)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; border: 1px solid #e5e7eb; font-weight: bold; background: #f9fafb;">Invoice No:</td>
            <td style="padding: 6px 12px; border: 1px solid #e5e7eb;">${escapeHtml(input.invoiceNo)}</td>
          </tr>
          ${
            input.paymentId
              ? `<tr>
                  <td style="padding: 6px 12px; border: 1px solid #e5e7eb; font-weight: bold; background: #f9fafb;">Payment Ref:</td>
                  <td style="padding: 6px 12px; border: 1px solid #e5e7eb;">${escapeHtml(input.paymentId)}</td>
                </tr>`
              : ''
          }
          <tr>
            <td style="padding: 6px 12px; border: 1px solid #e5e7eb; font-weight: bold; background: #f9fafb;">Total Amount:</td>
            <td style="padding: 6px 12px; border: 1px solid #e5e7eb; font-weight: bold; color: #047857;">${escapeHtml(inr(input.grandTotal))}</td>
          </tr>
        </table>
        ${
          input.forManagement
            ? `<p><strong>Customer:</strong> ${escapeHtml(input.customerEmail || '')} · ${escapeHtml(input.customerPhone || '')}</p>`
            : '<p>Your official GST Tax Invoice has been generated and is attached to this email as a PDF.</p>'
        }
        <p style="color: #6b7280; font-size: 12px; margin-top: 24px;">
          This is an automated notification. If you have questions, please contact our support team.
        </p>
      </div>
    `;

    return this.sendWithAttachment(input.to, subject, html, text, {
      filename: `${input.invoiceNo}.pdf`,
      content: input.pdfBuffer,
      contentType: 'application/pdf',
    });
  }

  private async sendWithAttachment(
    to: string,
    subject: string,
    html: string,
    text: string,
    attachment: { filename: string; content: Buffer; contentType: string },
  ): Promise<boolean> {
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();
    if (!user || !pass || smtpProfiles().length === 0) {
      this.logger.warn(`SMTP is not configured; skipped email to ${to}: ${subject}`);
      return false;
    }
    const from = process.env.SMTP_FROM?.trim() || user;
    const errors: string[] = [];
    const payload = {
      from,
      to,
      subject,
      html,
      text,
      attachments: [attachment],
    };

    if (this.transporter) {
      try {
        await this.transporter.sendMail(payload);
        return true;
      } catch (error) {
        errors.push(`${this.transporterLabel ?? 'cached'}: ${errorMessage(error)}`);
        this.transporter = undefined;
        this.transporterLabel = undefined;
      }
    }

    for (const profile of smtpProfiles()) {
      try {
        const transport = createTransport(transportOptions(profile, user, pass));
        await transport.sendMail(payload);
        this.transporter = transport;
        this.transporterLabel = profile.label;
        this.logger.log(`Sent email to ${to} via ${profile.label}`);
        return true;
      } catch (error) {
        const detail = errorMessage(error);
        errors.push(`${profile.label}: ${detail}`);
        this.logger.warn(`SMTP ${profile.label} failed (${detail})`);
        if (isAuthError(error)) break;
      }
    }

    this.logger.error(`Failed to send email to ${to}: ${errors.join(' | ')}`);
    return false;
  }

  async sendSignInOtp(to: string, name: string, code: string) {
    const greeting = (name ?? '').trim() || 'there';
    const subject = 'Your catalogue sign-in code';
    const text = `Hi ${greeting},\n\nYour one-time sign-in code is ${code}.\n\nIt expires in 10 minutes. If you did not request this, you can ignore this email.`;
    const html = `
      <p>Hi ${escapeHtml(greeting)},</p>
      <p>Your one-time sign-in code is <strong style="letter-spacing:0.12em;font-size:18px">${escapeHtml(code)}</strong>.</p>
      <p>It expires in 10 minutes. If you did not request this, you can ignore this email.</p>
    `;
    return this.send(to, subject, html, text);
  }

  async sendPasswordSetupLink(to: string, name: string, setupUrl: string) {
    const greeting = (name ?? '').trim() || 'there';
    const subject = 'Set your catalogue password';
    const text = `Hi ${greeting},\n\nCreate a password so you can sign in next time with your mobile number:\n${setupUrl}\n\nThis link expires in 24 hours.`;
    const html = `
      <p>Hi ${escapeHtml(greeting)},</p>
      <p>Create a password so you can sign in next time with your mobile number.</p>
      <p><a href="${escapeHtml(setupUrl)}">Set your password</a></p>
      <p style="color:#78716c;font-size:13px">This link expires in 24 hours.</p>
    `;
    return this.send(to, subject, html, text);
  }
}

export function smtpProfiles(): SmtpProfile[] {
  const configured = process.env.SMTP_HOST?.trim();
  if (!configured && !process.env.SMTP_USER?.trim()) return [];
  const host = configured || 'smtp.hostinger.com';
  const configuredPort = Number(process.env.SMTP_PORT ?? 465);
  const port = Number.isFinite(configuredPort) && configuredPort > 0 ? configuredPort : 465;
  const secure = process.env.SMTP_SECURE !== 'false';

  const hosts = [host];
  if (host === 'smtp.hostinger.com') hosts.push('smtp.titan.email');
  if (host === 'smtp.titan.email') hosts.push('smtp.hostinger.com');

  const ports = [{ port, secure: port === 465 ? true : port === 587 ? false : secure }];
  const alternate = port === 587 ? { port: 465, secure: true } : { port: 587, secure: false };
  if (!ports.some((item) => item.port === alternate.port)) ports.push(alternate);

  const profiles: SmtpProfile[] = [];
  for (const nextHost of hosts) {
    for (const nextPort of ports) {
      profiles.push({
        label: `${nextHost}:${nextPort.port}`,
        host: nextHost,
        port: nextPort.port,
        secure: nextPort.secure,
      });
    }
  }
  return profiles;
}

export function transportOptions(profile: SmtpProfile, user: string, pass: string) {
  return {
    host: profile.host,
    port: profile.port,
    secure: profile.secure,
    requireTLS: !profile.secure,
    auth: { user, pass },
    family: 4 as const,
    name: ehloName(),
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 20_000,
    tls: {
      minVersion: 'TLSv1.2' as const,
      servername: profile.host,
    },
  };
}

function ehloName() {
  const explicit = process.env.SMTP_EHLO_NAME?.trim();
  if (explicit) return explicit;
  const raw = process.env.B2B_APP_URL?.trim();
  if (raw) {
    try {
      return new URL(raw.includes('://') ? raw : `http://${raw}`).hostname;
    } catch {
      /* fall through */
    }
  }
  return 'localhost';
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isAuthError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  const message = errorMessage(error).toLowerCase();
  return code === 'EAUTH' || message.includes('invalid login') || message.includes('authentication failed');
}

function createTransport(options: object): Transporter {
  const mod = nodemailer as typeof nodemailer & { default?: typeof nodemailer };
  const factory = mod.createTransport ?? mod.default?.createTransport;
  if (!factory) {
    throw new ServiceUnavailableException('Email delivery is not configured yet');
  }
  return factory.call(mod.default ?? mod, options);
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
