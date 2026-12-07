import { ObjectId } from 'mongodb';

export type OrderCustomer = {
  name: string;
  businessName?: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  gstin?: string;
};

export type OrderLine = {
  productId: string;
  databaseKey: string;
  name: string;
  sku: string;
  /** Colour picked for a colour-tracked product. `name` already includes it for invoices and bills. */
  colourId?: string;
  colourName?: string;
  hsn: string;
  quantity: number; // in order units (bundles or pieces)
  bundlePieces: number;
  totalPieces: number;
  unitPrice: number; // price per unit/bundle
  mrp: number;
  amount: number;
};

export type OrderPayment = {
  gateway: 'razorpay';
  orderId: string;
  paymentId?: string;
  signature?: string;
  amountPaid: number; // in INR
  paidAt?: Date;
  status: 'created' | 'paid' | 'failed' | 'cancelled';
  /** How payment was confirmed — browser checkout HMAC or Razorpay webhook. */
  confirmedVia?: 'checkout' | 'webhook';
  webhookEventId?: string;
};

/** Per-database result of posting a paid B2B order as a store bill and ledger rows. */
export type StockSyncEntry = {
  status: 'done' | 'failed';
  error?: string;
  updatedAt: Date;
};

export type OrderDoc = {
  _id?: ObjectId;
  orderNo: string;
  invoiceNo: string;
  status: 'pending' | 'paid' | 'confirmed' | 'processing' | 'dispatched' | 'completed' | 'cancelled';
  customer: OrderCustomer;
  lines: OrderLine[];
  subtotal: number;
  isInterState: boolean;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxTotal: number;
  grandTotal: number;
  payment: OrderPayment;
  invoiceFileName?: string;
  invoiceFilePath?: string;
  receiptFileName?: string;
  receiptFilePath?: string;
  statusRemarks?: string;
  dispatchDetails?: {
    courierName?: string;
    trackingNumber?: string;
    trackingUrl?: string;
    dispatchedAt?: Date;
  };
  customerEmailSent: boolean;
  adminEmailSent: boolean;
  note?: string;
  quotationId?: string;
  quotationNo?: string;
  /** Stock deduction status per databaseKey (set after payment is verified). */
  stockSync?: Record<string, StockSyncEntry>;
  /** Set once every database has been deducted; makes verifyPayment/retry idempotent. */
  stockDeductedAt?: Date;
  /** Set once a cancelled order has been returned to stock. */
  stockRestockedAt?: Date;
  /** Short-lived lock so concurrent verify/retry calls do not double-post. */
  stockSyncStartedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type CreateRazorpayOrderDto = {
  customer: {
    name: string;
    businessName?: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    stateCode?: string;
    pincode: string;
    gstin?: string;
  };
  lines: Array<{
    databaseKey: string;
    productId: string;
    /** Required when the product has colour-wise stock. */
    colourId?: string;
    quantity: number;
  }>;
  note?: string;
  /** When set, order totals/lines come from an approved quotation */
  quotationId?: string;
};

export type VerifyPaymentDto = {
  orderId: string; // Internal Order ID or Razorpay Order ID
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
};
