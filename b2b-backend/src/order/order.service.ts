import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createReadStream, existsSync } from 'node:fs';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { AppDatabaseService } from '../database/app-database.service';
import { AccessService } from '../access/access.service';
import { MailService } from '../mail/mail.service';
import { StorefrontService } from '../storefront/storefront.service';
import { TaxInvoiceService } from '../invoice/tax-invoice.service';
import { PaymentReceiptService } from '../invoice/payment-receipt.service';
import { QuotationService } from '../quotation/quotation.service';
import { B2bStockService } from '../stock/b2b-stock.service';
import {
  CreateRazorpayOrderDto,
  OrderCustomer,
  OrderDoc,
  OrderLine,
  VerifyPaymentDto,
} from './order.types';

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);

  constructor(
    private readonly appDb: AppDatabaseService,
    private readonly storefront: StorefrontService,
    private readonly invoice: TaxInvoiceService,
    private readonly receipt: PaymentReceiptService,
    private readonly access: AccessService,
    private readonly mail: MailService,
    private readonly quotations: QuotationService,
    private readonly stock: B2bStockService,
  ) {}

  private getRazorpayCredentials() {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (!keyId || !keySecret) {
      throw new BadRequestException('Razorpay is not configured on this server');
    }
    return { keyId, keySecret };
  }

  private getRazorpayWebhookSecret() {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!secret) {
      throw new BadRequestException('Razorpay webhook secret is not configured on this server');
    }
    return secret;
  }

  private assertWebhookSignature(rawBody: string, signature: string | undefined) {
    if (!signature || !rawBody) {
      throw new BadRequestException('Missing Razorpay webhook signature');
    }
    const expected = createHmac('sha256', this.getRazorpayWebhookSecret()).update(rawBody).digest('hex');
    const valid =
      expected.length === signature.length &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
    if (!valid) {
      throw new BadRequestException('Invalid Razorpay webhook signature');
    }
  }

  async createRazorpayOrder(dto: CreateRazorpayOrderDto) {
    const { keyId, keySecret } = this.getRazorpayCredentials();

    const orderLines: OrderLine[] = [];
    let subtotal = 0;
    let quotationMeta: { id: string; quoteNo: string } | null = null;

    if (dto.quotationId?.trim()) {
      const quote = await this.quotations.getById(dto.quotationId.trim());
      if (!['quoted', 'offered'].includes(quote.status)) {
        throw new BadRequestException('Only an approved quotation can be converted to an order');
      }
      quotationMeta = { id: quote.id, quoteNo: quote.quoteNo };
      for (const line of quote.lines) {
        if (line.quantity <= 0 || line.unitPrice <= 0) continue;
        const amount = Math.round((line.quantity * line.unitPrice + Number.EPSILON) * 100) / 100;
        subtotal += amount;
        orderLines.push({
          productId: line.productId || line.sku || quote.id,
          databaseKey: line.databaseKey || 'quote',
          name: line.name,
          sku: line.sku,
          ...(line.colourId ? { colourId: line.colourId, colourName: line.colourName } : {}),
          hsn: '6204',
          quantity: line.quantity,
          bundlePieces: 1,
          totalPieces: line.quantity,
          unitPrice: line.unitPrice,
          mrp: line.unitPrice,
          amount,
        });
      }
    } else {
      if (!dto.lines || dto.lines.length === 0) {
        throw new BadRequestException('Order must contain at least one item');
      }

      const requestedUnits = new Map<string, number>();
      for (const item of dto.lines) {
        if (item.quantity <= 0) continue;
        const offer = await this.storefront.detail(item.databaseKey, item.productId).catch(() => null);
        if (!offer) {
          throw new BadRequestException(`Product ${item.productId} was not found in catalog`);
        }

        // Sellable stock is the real store stock; quantity is in bundles (or pieces if unbundled).
        const stockKey = `${offer.databaseKey}:${offer.sku}`;
        const requested = (requestedUnits.get(stockKey) ?? 0) + item.quantity;
        requestedUnits.set(stockKey, requested);
        const unitLabel = offer.bundlePieces > 1 ? 'bundles' : 'pieces';
        if (offer.availableBundles <= 0) {
          throw new BadRequestException(`${offer.name} is out of stock`);
        }
        if (requested > offer.availableBundles) {
          throw new BadRequestException(
            `Only ${offer.availableBundles} ${unitLabel} of ${offer.name} are available; reduce the quantity`,
          );
        }
        // Colour-tracked products must be ordered per colour, against that colour's stock.
        let colour: { colourId: string; colourName: string } | null = null;
        if (offer.colours.length > 0) {
          const picked = offer.colours.find((candidate) => candidate.colourId === item.colourId?.trim());
          if (!item.colourId?.trim()) {
            throw new BadRequestException(`Select a colour for ${offer.name}`);
          }
          if (!picked) {
            throw new BadRequestException(`That colour is not available for ${offer.name}`);
          }
          const colourKey = `${stockKey}:${picked.colourId}`;
          const colourRequested = (requestedUnits.get(colourKey) ?? 0) + item.quantity;
          requestedUnits.set(colourKey, colourRequested);
          if (picked.availableBundles <= 0) {
            throw new BadRequestException(`${offer.name} in ${picked.name} is out of stock`);
          }
          if (colourRequested > picked.availableBundles) {
            throw new BadRequestException(
              `Only ${picked.availableBundles} ${unitLabel} of ${offer.name} in ${picked.name} are available; reduce the quantity`,
            );
          }
          colour = { colourId: picked.colourId, colourName: picked.name };
        }

        const unitPrice = offer.price ?? 0;
        if (unitPrice <= 0) {
          throw new BadRequestException(`Product ${offer.name} does not have a valid wholesale price`);
        }

        // quantity = order units (bundles, or pieces when unbundled). Central stock is always pieces.
        const bundlePieces = offer.bundlePieces > 0 ? offer.bundlePieces : 1;
        const units = Math.round(Number(item.quantity) || 0);
        if (units < 1) continue;
        const totalPieces = units * bundlePieces;
        // Storefront price is per piece; charge for every piece in the ordered bundles.
        const amount = Math.round((totalPieces * unitPrice + Number.EPSILON) * 100) / 100;
        subtotal += amount;

        const hsn = offer.specifications?.['HSN'] || offer.specifications?.['hsn'] || '6204';

        orderLines.push({
          productId: offer.productId,
          databaseKey: item.databaseKey,
          name: colour ? `${offer.name} - ${colour.colourName}` : offer.name,
          sku: offer.sku,
          ...(colour ? { colourId: colour.colourId, colourName: colour.colourName } : {}),
          hsn,
          quantity: units,
          bundlePieces,
          totalPieces,
          unitPrice,
          mrp: offer.mrp ?? unitPrice,
          amount,
        });
      }
    }

    if (orderLines.length === 0 || subtotal <= 0) {
      throw new BadRequestException('Order total must be greater than zero');
    }

    subtotal = Math.round((subtotal + Number.EPSILON) * 100) / 100;

    // Check tax type based on state and GST configuration
    const settings = await this.access.getSettings();
    const applyGst = settings.invoiceProfile?.applyGst ?? true;
    const configuredGstRate = Number(settings.invoiceProfile?.gstRate ?? 5);
    const sellerStateCode = (settings.invoiceProfile?.stateCode || '36').trim();
    const customerStateCode = (dto.customer.stateCode || dto.customer.state || '36').trim();
    const isInterState =
      customerStateCode !== '' &&
      customerStateCode !== sellerStateCode &&
      !customerStateCode.toLowerCase().includes('telangana');

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (applyGst && configuredGstRate > 0) {
      if (!isInterState) {
        const halfRate = configuredGstRate / 200;
        cgstAmount = Math.round((subtotal * halfRate + Number.EPSILON) * 100) / 100;
        sgstAmount = Math.round((subtotal * halfRate + Number.EPSILON) * 100) / 100;
      } else {
        const fullRate = configuredGstRate / 100;
        igstAmount = Math.round((subtotal * fullRate + Number.EPSILON) * 100) / 100;
      }
    }

    const taxTotal = isInterState ? igstAmount : Math.round((cgstAmount + sgstAmount + Number.EPSILON) * 100) / 100;
    const grandTotal = Math.round((subtotal + taxTotal + Number.EPSILON) * 100) / 100;

    // Sequential order number (Invoice number will be generated only after payment is confirmed)
    const orderNo = await this.nextOrderNo();

    // Call Razorpay API to create order
    const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const amountInPaise = Math.round(grandTotal * 100);

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({
        amount: amountInPaise,
        currency: 'INR',
        receipt: orderNo,
        notes: {
          orderNo,
          customerName: dto.customer.name,
          phone: dto.customer.phone,
          city: dto.customer.city,
        },
      }),
    });

    const rzpData = (await rzpRes.json()) as { id?: string; error?: { description?: string } };
    if (!rzpRes.ok || !rzpData.id) {
      this.logger.error('Razorpay order creation failed:', rzpData);
      throw new BadRequestException(
        `Unable to initiate online payment: ${rzpData.error?.description || 'Gateway error'}`,
      );
    }

    const customer: OrderCustomer = {
      name: dto.customer.name.trim(),
      businessName: dto.customer.businessName?.trim(),
      email: dto.customer.email.trim().toLowerCase(),
      phone: dto.customer.phone.trim(),
      address: dto.customer.address.trim(),
      city: dto.customer.city.trim(),
      state: dto.customer.state.trim(),
      stateCode: customerStateCode,
      pincode: dto.customer.pincode.trim(),
      gstin: dto.customer.gstin?.trim() || undefined,
    };

    const now = new Date();
    const orderDoc: OrderDoc = {
      orderNo,
      invoiceNo: '',
      status: 'pending',
      customer,
      lines: orderLines,
      subtotal,
      isInterState,
      cgstAmount,
      sgstAmount,
      igstAmount,
      taxTotal,
      grandTotal,
      payment: {
        gateway: 'razorpay',
        orderId: rzpData.id,
        amountPaid: grandTotal,
        status: 'created',
      },
      customerEmailSent: false,
      adminEmailSent: false,
      note: dto.note?.trim(),
      quotationId: quotationMeta?.id,
      quotationNo: quotationMeta?.quoteNo,
      createdAt: now,
      updatedAt: now,
    };

    const insertResult = await this.appDb.collection<OrderDoc>('orders').insertOne(orderDoc as any);
    const orderId = String(insertResult.insertedId);

    return {
      orderId,
      orderNo,
      invoiceNo: '',
      razorpayOrderId: rzpData.id,
      amount: amountInPaise,
      currency: 'INR',
      keyId,
      customer,
      grandTotal,
      subtotal,
      taxTotal,
      quotationId: quotationMeta?.id || '',
    };
  }

  async verifyPayment(dto: VerifyPaymentDto) {
    const { keySecret } = this.getRazorpayCredentials();

    // Verify checkout HMAC SHA-256 signature (order_id|payment_id)
    const text = `${dto.razorpayOrderId}|${dto.razorpayPaymentId}`;
    const expectedSignature = createHmac('sha256', keySecret).update(text).digest('hex');

    const signatureValid =
      expectedSignature.length === dto.razorpaySignature.length &&
      timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(dto.razorpaySignature));

    if (!signatureValid) {
      this.logger.warn(`Invalid Razorpay signature for order ${dto.razorpayOrderId}`);
      throw new BadRequestException('Invalid payment signature from Razorpay');
    }

    const order = await this.findOrderByRazorpayIds(dto.razorpayOrderId, dto.orderId);
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return this.confirmPaidOrder(order, {
      razorpayPaymentId: dto.razorpayPaymentId,
      signature: dto.razorpaySignature,
      source: 'checkout',
    });
  }

  /**
   * Production webhook from Razorpay Dashboard.
   * URL: POST /api/storefront/orders/razorpay/webhook
   * Events: payment.captured, order.paid (payment.failed is acknowledged only).
   */
  async handleRazorpayWebhook(rawBody: string, signature: string | undefined, eventId?: string) {
    this.assertWebhookSignature(rawBody, signature);

    let payload: {
      event?: string;
      created_at?: number;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string; status?: string } };
        order?: { entity?: { id?: string } };
      };
    };
    try {
      payload = JSON.parse(rawBody) as typeof payload;
    } catch {
      throw new BadRequestException('Invalid Razorpay webhook JSON');
    }

    const event = payload.event || '';
    if (eventId) {
      this.logger.log(`Razorpay webhook ${event} eventId=${eventId}`);
    }

    if (event === 'payment.failed') {
      const failedPayId = payload.payload?.payment?.entity?.id;
      const failedOrderId = payload.payload?.payment?.entity?.order_id;
      this.logger.warn(`Razorpay payment.failed pay=${failedPayId} order=${failedOrderId}`);
      return { received: true, handled: false, event };
    }

    if (event !== 'payment.captured' && event !== 'order.paid') {
      return { received: true, handled: false, event };
    }

    const paymentEntity = payload.payload?.payment?.entity;
    const razorpayPaymentId = paymentEntity?.id?.trim() || '';
    const razorpayOrderId =
      paymentEntity?.order_id?.trim() || payload.payload?.order?.entity?.id?.trim() || '';

    if (!razorpayOrderId || !razorpayPaymentId) {
      this.logger.warn(`Razorpay webhook ${event} missing payment/order ids`);
      return { received: true, handled: false, event, reason: 'missing_ids' };
    }

    const order = await this.findOrderByRazorpayIds(razorpayOrderId);
    if (!order) {
      // Not our order (or already purged) — ack so Razorpay stops retrying.
      this.logger.warn(`Razorpay webhook ${event}: no local order for ${razorpayOrderId}`);
      return { received: true, handled: false, event, reason: 'order_not_found' };
    }

    // Fulfil in the background so we can ack within Razorpay's ~5s timeout.
    // confirmPaidOrder is idempotent when payment.status is already paid.
    void this.confirmPaidOrder(order, {
      razorpayPaymentId,
      signature: signature || '',
      source: 'webhook',
      webhookEventId: eventId,
    }).catch((err) => {
      this.logger.error(
        `Razorpay webhook fulfilment failed for ${order.orderNo} (${razorpayOrderId})`,
        err as Error,
      );
    });

    return {
      received: true,
      handled: true,
      event,
      orderId: String(order._id),
      orderNo: order.orderNo,
    };
  }

  private async findOrderByRazorpayIds(razorpayOrderId: string, internalOrderId?: string) {
    return this.appDb.collection<OrderDoc>('orders').findOne({
      $or: [
        { 'payment.orderId': razorpayOrderId },
        ...(internalOrderId && ObjectId.isValid(internalOrderId)
          ? [{ _id: new ObjectId(internalOrderId) }]
          : []),
      ],
    });
  }

  private async confirmPaidOrder(
    order: OrderDoc,
    opts: {
      razorpayPaymentId: string;
      signature: string;
      source: 'checkout' | 'webhook';
      webhookEventId?: string;
    },
  ) {
    // If already verified and receipt generated, return it
    if (order.payment.status === 'paid' && order.receiptFilePath && existsSync(order.receiptFilePath)) {
      return {
        success: true,
        orderId: String(order._id),
        orderNo: order.orderNo,
        invoiceNo: order.invoiceNo || '',
        grandTotal: order.grandTotal,
        receiptFileName: order.receiptFileName,
      };
    }

    // Fetch settings for Invoice Profile and Bank Details
    const settings = await this.access.getSettings();
    const seller = settings.invoiceProfile || {
      companyName: 'Bilal Textiles',
      addressLine1: '18-8-223/120/8,B/A,E,F/1, Khaliq plaza, Ghouse Nagar Colony, Kanchanbagh',
      city: 'Hyderabad',
      stateName: 'Telangana',
      stateCode: '36',
      pincode: '500058',
      phone1: '+91 90308 03762',
      phone2: '+91 9000740303',
      gstin: '36ABFFR4340C1ZI',
      salesman: 'Online Store',
      terms: [],
    };

    const receiptNo = `REC-${order.orderNo.replace('ORD-', '')}`;

    // Generate Payment Receipt PDF (not Tax Invoice)
    const receiptResult = await this.receipt.generate({
      receiptNo,
      orderNo: order.orderNo,
      orderDate: order.createdAt,
      paymentId: opts.razorpayPaymentId,
      paymentMode: 'Razorpay Online',
      amountPaid: order.grandTotal,
      seller: {
        companyName: seller.companyName,
        addressLine1: seller.addressLine1,
        addressLine2: seller.addressLine2,
        city: seller.city,
        stateName: seller.stateName,
        pincode: seller.pincode,
        phone1: seller.phone1,
        phone2: seller.phone2,
      },
      customer: {
        name: order.customer.name,
        businessName: order.customer.businessName,
        phone: order.customer.phone,
        email: order.customer.email,
        address: order.customer.address,
        city: order.customer.city,
        stateName: order.customer.state,
        pincode: order.customer.pincode,
        gstin: order.customer.gstin,
      },
      lines: order.lines.map((l) => ({
        description: l.name,
        quantity: l.quantity,
        bundlePieces: l.bundlePieces,
        totalPieces: l.totalPieces,
        rate: l.unitPrice,
        amount: l.amount,
      })),
      subtotal: order.subtotal,
      taxTotal: order.taxTotal,
      grandTotal: order.grandTotal,
    });

    const now = new Date();
    const updatedPayment = {
      ...order.payment,
      paymentId: opts.razorpayPaymentId,
      signature: opts.signature,
      paidAt: now,
      status: 'paid' as const,
      ...(opts.source === 'webhook'
        ? { confirmedVia: 'webhook' as const, webhookEventId: opts.webhookEventId }
        : { confirmedVia: 'checkout' as const }),
    };

    // Update order in database (status remains 'paid' until admin confirms)
    await this.appDb.collection<OrderDoc>('orders').updateOne(
      { _id: order._id },
      {
        $set: {
          status: 'paid',
          payment: updatedPayment,
          receiptFileName: receiptResult.fileName,
          receiptFilePath: receiptResult.filePath,
          updatedAt: now,
        },
      },
    );

    // Payment is confirmed: post a store bill + StoreInvoicePosted ledger rows in each respective
    // database. A stock problem must never undo a verified payment; it is recorded in
    // order.stockSync and can be retried from the admin portal.
    try {
      const stockResult = await this.stock.deductForOrder(order);
      if (!stockResult.ok && !stockResult.skipped) {
        this.logger.warn(`Stock deduction incomplete for ${order.orderNo}: ${stockResult.failed.join(', ')}`);
      }
    } catch (e) {
      this.logger.error(`Stock deduction failed for ${order.orderNo}`, e as Error);
    }

    if (order.quotationId) {
      try {
        await this.quotations.markConverted(order.quotationId, String(order._id), order.orderNo);
      } catch (e) {
        this.logger.warn(`Unable to mark quotation ${order.quotationId} converted: ${e}`);
      }
    }

    // Send payment receipt to customer
    let customerEmailSent = false;
    try {
      customerEmailSent = await this.mail.sendPaymentReceipt({
        to: order.customer.email,
        customerName: order.customer.name,
        orderNo: order.orderNo,
        receiptNo,
        grandTotal: order.grandTotal,
        paymentId: opts.razorpayPaymentId,
        pdfBuffer: receiptResult.buffer,
      });
    } catch (e) {
      this.logger.error(`Failed to send payment receipt email to customer: ${order.customer.email}`, e);
    }

    // Notify business owner(s) and staff with Admin / Order Manager roles via Email
    const staffNotifyEmails = await this.access.getOrderNotifyEmails();
    const primaryAdminEmail = settings.quotationNotifyEmail || process.env.ADMIN_EMAIL;
    const adminRecipients = Array.from(
      new Set([primaryAdminEmail, ...staffNotifyEmails].map((e) => e?.trim().toLowerCase()).filter(Boolean)),
    ) as string[];

    for (const recipient of adminRecipients) {
      try {
        await this.mail.send(
          recipient,
          `[New Paid Order] ${order.orderNo} · ₹${order.grandTotal.toLocaleString('en-IN')}`,
          `<p>A new order has been paid online by <strong>${order.customer.name}</strong> (${order.customer.phone}).</p>
           <p>Order No: <strong>${order.orderNo}</strong><br/>
           Amount: <strong>₹${order.grandTotal.toLocaleString('en-IN')}</strong><br/>
           Payment Ref: <strong>${opts.razorpayPaymentId}</strong></p>
           <p>Please log in to the admin panel to review and confirm this order.</p>`,
          `New order ${order.orderNo} paid by ${order.customer.name} (₹${order.grandTotal}). Review in admin portal.`,
        );
      } catch (e) {
        this.logger.error(`Failed to notify admin/staff recipient: ${recipient}`, e);
      }
    }

    await this.appDb.collection<OrderDoc>('orders').updateOne(
      { _id: order._id },
      { $set: { customerEmailSent, adminEmailSent: true } },
    );

    return {
      success: true,
      orderId: String(order._id),
      orderNo: order.orderNo,
      invoiceNo: order.invoiceNo || '',
      grandTotal: order.grandTotal,
      receiptFileName: receiptResult.fileName,
      customerEmailSent,
    };
  }

  async getReceiptPdfStream(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Order not found');
    const order = await this.appDb.collection<OrderDoc>('orders').findOne({ _id: new ObjectId(id) });
    if (!order) throw new NotFoundException('Order not found');

    if (!order.receiptFilePath || !existsSync(order.receiptFilePath)) {
      const settings = await this.access.getSettings();
      const seller = settings.invoiceProfile || {
        companyName: 'Bilal Textiles',
        addressLine1: '18-8-223/120/8,B/A,E,F/1, Khaliq plaza, Ghouse Nagar Colony, Kanchanbagh',
        city: 'Hyderabad',
        stateName: 'Telangana',
        pincode: '500058',
        phone1: '+91 90308 03762',
        phone2: '+91 9000740303',
      };

      const receiptNo = `REC-${order.orderNo.replace('ORD-', '')}`;
      const receiptResult = await this.receipt.generate({
        receiptNo,
        orderNo: order.orderNo,
        orderDate: order.createdAt,
        paymentId: order.payment?.paymentId || '',
        paymentMode: 'Razorpay Online',
        amountPaid: order.grandTotal,
        seller: {
          companyName: seller.companyName,
          addressLine1: seller.addressLine1,
          addressLine2: seller.addressLine2,
          city: seller.city,
          stateName: seller.stateName,
          pincode: seller.pincode,
          phone1: seller.phone1,
          phone2: seller.phone2,
        },
        customer: {
          name: order.customer.name,
          businessName: order.customer.businessName,
          phone: order.customer.phone,
          email: order.customer.email,
          address: order.customer.address,
          city: order.customer.city,
          stateName: order.customer.state,
          pincode: order.customer.pincode,
          gstin: order.customer.gstin,
        },
        lines: order.lines.map((l) => ({
          description: l.name,
          quantity: l.quantity,
          bundlePieces: l.bundlePieces,
          totalPieces: l.totalPieces,
          rate: l.unitPrice,
          amount: l.amount,
        })),
        subtotal: order.subtotal,
        taxTotal: order.taxTotal,
        grandTotal: order.grandTotal,
      });

      await this.appDb.collection<OrderDoc>('orders').updateOne(
        { _id: order._id },
        {
          $set: {
            receiptFileName: receiptResult.fileName,
            receiptFilePath: receiptResult.filePath,
          },
        },
      );
      order.receiptFilePath = receiptResult.filePath;
    }

    return {
      stream: createReadStream(order.receiptFilePath),
      filename: `Receipt-${order.orderNo}.pdf`,
    };
  }

  async findCustomerOrders(query: { phone?: string; email?: string; orderNo?: string }) {
    const filters: any[] = [];
    if (query.orderNo?.trim()) {
      filters.push({ orderNo: query.orderNo.trim().toUpperCase() });
    }
    if (query.phone?.trim()) {
      const cleanPhone = query.phone.trim().replace(/\D/g, '');
      filters.push({ 'customer.phone': { $regex: cleanPhone.slice(-10) } });
    }
    if (query.email?.trim()) {
      filters.push({ 'customer.email': query.email.trim().toLowerCase() });
    }

    if (filters.length === 0) return [];

    const rows = await this.appDb
      .collection<OrderDoc>('orders')
      .find({
        status: { $ne: 'cancelled' },
        $or: filters,
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();

    return rows.map((order) => ({
      id: String(order._id),
      orderNo: order.orderNo,
      invoiceNo: order.invoiceNo,
      status: order.status,
      customer: order.customer,
      lines: order.lines,
      itemCount: order.lines?.length ?? 0,
      subtotal: order.subtotal,
      taxTotal: order.taxTotal,
      grandTotal: order.grandTotal,
      statusRemarks: order.statusRemarks,
      dispatchDetails: order.dispatchDetails,
      payment: {
        gateway: order.payment.gateway,
        status: order.payment.status,
        amountPaid: order.payment.amountPaid,
        paymentId: order.payment.paymentId,
        paidAt: order.payment.paidAt,
      },
      createdAt: order.createdAt,
    }));
  }

  async getOrderById(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Order not found');
    const order = await this.appDb.collection<OrderDoc>('orders').findOne({ _id: new ObjectId(id) });
    if (!order) throw new NotFoundException('Order not found');
    return {
      id: String(order._id),
      orderNo: order.orderNo,
      invoiceNo: order.invoiceNo,
      status: order.status,
      customer: order.customer,
      lines: order.lines,
      subtotal: order.subtotal,
      isInterState: order.isInterState,
      cgstAmount: order.cgstAmount,
      sgstAmount: order.sgstAmount,
      igstAmount: order.igstAmount,
      taxTotal: order.taxTotal,
      grandTotal: order.grandTotal,
      statusRemarks: order.statusRemarks,
      dispatchDetails: order.dispatchDetails,
      payment: order.payment,
      invoiceFileName: order.invoiceFileName,
      receiptFileName: order.receiptFileName,
      customerEmailSent: order.customerEmailSent,
      adminEmailSent: order.adminEmailSent,
      createdAt: order.createdAt,
    };
  }

  async getInvoicePdfStream(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Order not found');
    const order = await this.appDb.collection<OrderDoc>('orders').findOne({ _id: new ObjectId(id) });
    if (!order) throw new NotFoundException('Order not found');

    if (!order.invoiceFilePath || !existsSync(order.invoiceFilePath)) {
      // Re-generate if missing
      const settings = await this.access.getSettings();
      const seller = settings.invoiceProfile || {
        companyName: 'Bilal Textiles',
        addressLine1: '18-8-223/120/8,B/A,E,F/1, Khaliq plaza, Ghouse Nagar Colony, Kanchanbagh',
        city: 'Hyderabad',
        stateName: 'Telangana',
        stateCode: '36',
        pincode: '500058',
        phone1: '+91 90308 03762',
        phone2: '+91 9000740303',
        gstin: '36ABFFR4340C1ZI',
        salesman: 'Online Store',
        terms: [],
      };

      const invNo = order.invoiceNo && order.invoiceNo.trim() ? order.invoiceNo : await this.nextInvoiceNo();
      const invoiceResult = await this.invoice.generate({
        invoiceNo: invNo,
        invoiceDate: order.payment?.paidAt || order.createdAt,
        orderNo: order.orderNo,
        orderDate: order.createdAt,
        paymentMode: 'Razorpay Online',
        referenceNo: order.payment?.paymentId,
        salesman: seller.salesman || 'Online Store',
        destination: order.customer.city,
        deliveryTerms: 'Standard Dispatch',
        applyGst: seller.applyGst ?? true,
        gstRate: seller.gstRate ?? 5,
        seller: {
          companyName: seller.companyName,
          addressLine1: seller.addressLine1,
          addressLine2: seller.addressLine2,
          city: seller.city,
          stateName: seller.stateName,
          stateCode: seller.stateCode,
          pincode: seller.pincode,
          phone1: seller.phone1,
          phone2: seller.phone2,
          gstin: seller.gstin,
          salesman: seller.salesman,
          applyGst: seller.applyGst ?? true,
          gstRate: seller.gstRate ?? 5,
          terms: seller.terms,
        },
        buyer: {
          name: order.customer.name,
          phone: order.customer.phone,
          email: order.customer.email,
          address: order.customer.address,
          city: order.customer.city,
          stateName: order.customer.state,
          stateCode: order.customer.stateCode,
          pincode: order.customer.pincode,
          gstin: order.customer.gstin,
        },
        lines: order.lines.map((l, index) => ({
          slNo: index + 1,
          description: l.name,
          hsn: l.hsn,
          quantity: l.quantity,
          mrp: l.mrp,
          // Invoice shows bundles; rate is the price of one bundle (piece price × pcs/bundle).
          rate:
            l.bundlePieces > 1
              ? Math.round((l.unitPrice * l.bundlePieces + Number.EPSILON) * 100) / 100
              : l.unitPrice,
          per: l.bundlePieces > 1 ? 'BND' : 'NOS',
          amount: l.amount,
        })),
        bankDetails: settings.bankDetails,
        terms: seller.terms,
      });

      await this.appDb.collection<OrderDoc>('orders').updateOne(
        { _id: order._id },
        {
          $set: {
            invoiceFileName: invoiceResult.fileName,
            invoiceFilePath: invoiceResult.filePath,
          },
        },
      );
      order.invoiceFilePath = invoiceResult.filePath;
    }

    return {
      stream: createReadStream(order.invoiceFilePath),
      filename: `${order.invoiceNo}.pdf`,
    };
  }

  async listOrders(limit = 100) {
    const rows = await this.appDb
      .collection<OrderDoc>('orders')
      .find({})
      .sort({ createdAt: -1 })
      .limit(Math.min(500, Math.max(1, limit)))
      .toArray();

    return rows.map((order) => ({
      id: String(order._id),
      orderNo: order.orderNo,
      invoiceNo: order.invoiceNo,
      status: order.status,
      customer: order.customer,
      itemCount: order.lines?.length ?? 0,
      subtotal: order.subtotal,
      taxTotal: order.taxTotal,
      grandTotal: order.grandTotal,
      statusRemarks: order.statusRemarks,
      dispatchDetails: order.dispatchDetails,
      payment: order.payment,
      customerEmailSent: order.customerEmailSent,
      adminEmailSent: order.adminEmailSent,
      ...this.stockSummary(order),
      createdAt: order.createdAt,
    }));
  }

  async resendInvoiceEmail(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Order not found');
    const order = await this.appDb.collection<OrderDoc>('orders').findOne({ _id: new ObjectId(id) });
    if (!order) throw new NotFoundException('Order not found');

    const pdfData = await this.getInvoicePdfStream(id);
    const chunks: Buffer[] = [];
    for await (const chunk of pdfData.stream) {
      chunks.push(chunk as Buffer);
    }
    const pdfBuffer = Buffer.concat(chunks);

    const sent = await this.mail.sendTaxInvoice({
      to: order.customer.email,
      customerName: order.customer.name,
      orderNo: order.orderNo,
      invoiceNo: order.invoiceNo,
      grandTotal: order.grandTotal,
      pdfBuffer,
      paymentId: order.payment?.paymentId,
      forManagement: false,
    });

    await this.appDb.collection<OrderDoc>('orders').updateOne(
      { _id: order._id },
      { $set: { customerEmailSent: sent, updatedAt: new Date() } },
    );

    return { sent };
  }

  /** Re-run a failed stock deduction (or restock for a cancelled order) for the admin portal. */
  async retryStockSync(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Order not found');
    const order = await this.appDb.collection<OrderDoc>('orders').findOne({ _id: new ObjectId(id) });
    if (!order) throw new NotFoundException('Order not found');

    let result;
    if (order.status === 'cancelled') {
      if (!order.stockDeductedAt || order.stockRestockedAt) {
        throw new BadRequestException('Nothing to restock for this order');
      }
      result = await this.stock.restockForOrder(order);
    } else {
      if (order.payment?.status !== 'paid') {
        throw new BadRequestException('Stock is only deducted for paid orders');
      }
      result = await this.stock.deductForOrder(order);
    }

    const fresh = await this.appDb.collection<OrderDoc>('orders').findOne({ _id: order._id });
    return {
      ok: result.ok,
      skipped: result.skipped,
      failed: result.failed,
      ...this.stockSummary(fresh ?? order),
    };
  }

  private stockSummary(order: OrderDoc) {
    const sync = order.stockSync ?? {};
    // A cancelled order that was deducted but not yet returned to stock also needs a retry.
    const restockPending = order.status === 'cancelled' && !!order.stockDeductedAt && !order.stockRestockedAt;
    return {
      stockSync: sync,
      stockDeductedAt: order.stockDeductedAt,
      stockRestockedAt: order.stockRestockedAt,
      stockSyncFailed: restockPending
        ? Object.keys(sync)
        : Object.entries(sync)
            .filter(([, entry]) => entry.status === 'failed')
            .map(([databaseKey]) => databaseKey),
    };
  }

  async cancelOrder(id: string) {
    if (!ObjectId.isValid(id)) return { ok: false };
    const result = await this.appDb.collection<OrderDoc>('orders').updateOne(
      { _id: new ObjectId(id), status: { $in: ['pending', 'paid'] as any }, 'payment.status': { $ne: 'paid' } },
      {
        $set: {
          status: 'cancelled',
          'payment.status': 'cancelled',
          invoiceNo: '',
          updatedAt: new Date(),
        },
      },
    );
    return { ok: result.modifiedCount > 0 };
  }

  async updateOrderStatus(
    id: string,
    status: 'paid' | 'confirmed' | 'processing' | 'dispatched' | 'completed' | 'cancelled',
    options?: {
      statusRemarks?: string;
      courierName?: string;
      trackingNumber?: string;
      trackingUrl?: string;
      sendEmail?: boolean;
    },
  ) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Order not found');
    const order = await this.appDb.collection<OrderDoc>('orders').findOne({ _id: new ObjectId(id) });
    if (!order) throw new NotFoundException('Order not found');

    const now = new Date();
    const updatePayload: any = {
      status,
      updatedAt: now,
    };

    if (options?.statusRemarks !== undefined) {
      updatePayload.statusRemarks = options.statusRemarks.trim();
    }

    if (status === 'dispatched') {
      const courier = options?.courierName?.trim() || '';
      const tracking = options?.trackingNumber?.trim() || '';
      const trackingUrl = options?.trackingUrl?.trim() || '';

      if (!courier) {
        throw new BadRequestException('Courier service name is required');
      }
      if (courier.length < 2 || courier.length > 50) {
        throw new BadRequestException('Courier service name must be between 2 and 50 characters');
      }
      if (!tracking) {
        throw new BadRequestException('Tracking / AWB number is required');
      }
      if (tracking.length < 4 || tracking.length > 40) {
        throw new BadRequestException('Tracking / AWB number must be between 4 and 40 characters');
      }
      if (trackingUrl && trackingUrl.length > 300) {
        throw new BadRequestException('Tracking URL cannot exceed 300 characters');
      }

      updatePayload.dispatchDetails = {
        courierName: courier,
        trackingNumber: tracking,
        trackingUrl: trackingUrl || undefined,
        dispatchedAt: now,
      };
    }

    // If admin confirms order and no invoice exists, allocate official Tax Invoice number & generate PDF
    let allocatedInvoiceNo = order.invoiceNo;
    if (status === 'confirmed' && (!order.invoiceNo || !order.invoiceNo.trim())) {
      allocatedInvoiceNo = await this.nextInvoiceNo();
      updatePayload.invoiceNo = allocatedInvoiceNo;

      try {
        const settings = await this.access.getSettings();
        const seller = settings.invoiceProfile || {
          companyName: 'Bilal Textiles',
          addressLine1: '18-8-223/120/8,B/A,E,F/1, Khaliq plaza, Ghouse Nagar Colony, Kanchanbagh',
          city: 'Hyderabad',
          stateName: 'Telangana',
          stateCode: '36',
          pincode: '500058',
          phone1: '+91 90308 03762',
          phone2: '+91 9000740303',
          gstin: '36ABFFR4340C1ZI',
          salesman: 'Online Store',
          terms: [],
        };

        const invoiceResult = await this.invoice.generate({
          invoiceNo: allocatedInvoiceNo,
          invoiceDate: now,
          orderNo: order.orderNo,
          orderDate: order.createdAt,
          paymentMode: 'Razorpay Online',
          referenceNo: order.payment?.paymentId,
          salesman: seller.salesman || 'Online Store',
          destination: order.customer.city,
          deliveryTerms: 'Standard Dispatch',
          applyGst: seller.applyGst ?? true,
          gstRate: seller.gstRate ?? 5,
          seller: {
            companyName: seller.companyName,
            addressLine1: seller.addressLine1,
            addressLine2: seller.addressLine2,
            city: seller.city,
            stateName: seller.stateName,
            stateCode: seller.stateCode,
            pincode: seller.pincode,
            phone1: seller.phone1,
            phone2: seller.phone2,
            gstin: seller.gstin,
            salesman: seller.salesman,
            applyGst: seller.applyGst ?? true,
            gstRate: seller.gstRate ?? 5,
            terms: seller.terms,
          },
          buyer: {
            name: order.customer.name,
            phone: order.customer.phone,
            email: order.customer.email,
            address: order.customer.address,
            city: order.customer.city,
            stateName: order.customer.state,
            stateCode: order.customer.stateCode,
            pincode: order.customer.pincode,
            gstin: order.customer.gstin,
          },
          lines: order.lines.map((l, index) => ({
            slNo: index + 1,
            description: l.name,
            hsn: l.hsn,
            quantity: l.quantity,
            mrp: l.mrp,
            rate:
              l.bundlePieces > 1
                ? Math.round((l.unitPrice * l.bundlePieces + Number.EPSILON) * 100) / 100
                : l.unitPrice,
            per: l.bundlePieces > 1 ? 'BND' : 'NOS',
            amount: l.amount,
          })),
          bankDetails: settings.bankDetails,
          terms: seller.terms,
        });

        updatePayload.invoiceFileName = invoiceResult.fileName;
        updatePayload.invoiceFilePath = invoiceResult.filePath;
      } catch (err) {
        this.logger.error(`Error generating tax invoice upon confirmation for ${order.orderNo}:`, err);
      }
    }

    await this.appDb.collection<OrderDoc>('orders').updateOne(
      { _id: new ObjectId(id) },
      { $set: updatePayload },
    );

    // A paid order whose stock was already deducted goes back to stock when cancelled.
    if (status === 'cancelled' && order.stockDeductedAt && !order.stockRestockedAt) {
      try {
        const restock = await this.stock.restockForOrder(order);
        if (!restock.ok && !restock.skipped) {
          this.logger.warn(`Restock incomplete for ${order.orderNo}: ${restock.failed.join(', ')}`);
        }
      } catch (e) {
        this.logger.error(`Restock failed for ${order.orderNo}`, e as Error);
      }
    }

    // Send Status Update Email if requested or by default for status transitions
    if (options?.sendEmail !== false && order.customer.email) {
      try {
        await this.mail.sendOrderStatusUpdate({
          to: order.customer.email,
          customerName: order.customer.name,
          orderNo: order.orderNo,
          status,
          statusRemarks: options?.statusRemarks,
          dispatchDetails: updatePayload.dispatchDetails,
          invoiceNo: allocatedInvoiceNo,
        });
      } catch (e) {
        this.logger.error(`Failed to send status update email for ${order.orderNo}:`, e);
      }
    }

    return { ok: true, status, invoiceNo: allocatedInvoiceNo };
  }

  private async nextOrderNo() {
    const stamp = new Date().toISOString().slice(2, 4) + new Date().toISOString().slice(5, 7);
    const count = await this.appDb.collection('orders').countDocuments({});
    return `ORD-${stamp}-${String(count + 1).padStart(4, '0')}`;
  }

  private async nextInvoiceNo() {
    const stamp = new Date().toISOString().slice(2, 4) + new Date().toISOString().slice(5, 7);
    const count = await this.appDb.collection('orders').countDocuments({
      invoiceNo: { $regex: `^INV-${stamp}-` },
      status: { $ne: 'cancelled' },
      'payment.status': 'paid',
    });
    return `INV-${stamp}-${String(count + 1).padStart(4, '0')}`;
  }
}
