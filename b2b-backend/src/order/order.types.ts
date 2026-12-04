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
