export type TaxInvoiceLine = {
  slNo: number;
  description: string;
  hsn: string;
  quantity: number;
  mrp: number;
  rate: number;
  per: string;
  amount: number;
};

export type TaxInvoiceParty = {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  stateName?: string;
  stateCode?: string;
  pincode?: string;
  gstin?: string;
};

export type TaxInvoiceBankDetails = {
  accountName: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
};

export type TaxInvoiceSeller = {
  companyName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  stateName: string;
  stateCode: string;
  pincode: string;
  phone1: string;
  phone2?: string;
  gstin: string;
  salesman?: string;
  applyGst?: boolean;
  gstRate?: number;
  terms?: string[];
};

export type TaxInvoiceInput = {
  invoiceNo: string;
  invoiceDate: Date | string;
  orderNo?: string;
  orderDate?: Date | string;
  paymentMode?: string;
  referenceNo?: string;
  salesman?: string;
  deliveryTerms?: string;
  destination?: string;
  applyGst?: boolean;
  gstRate?: number;
  seller: TaxInvoiceSeller;
  buyer: TaxInvoiceParty;
  consignee?: TaxInvoiceParty;
  lines: TaxInvoiceLine[];
  bankDetails?: TaxInvoiceBankDetails;
  terms?: string[];
};

export type TaxInvoiceResult = {
  fileName: string;
  filePath: string;
  buffer: Buffer;
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  isInterState: boolean;
};
