import { ObjectId } from 'mongodb';

export const ACCESS_COOKIE = 'b2b_access';
export const ADMIN_COOKIE = 'b2b_admin';

export type AccessStatus = 'pending' | 'approved' | 'rejected' | 'revoked' | 'unblocked';
export type AccessLevel = 'full' | 'catalogue';

export type AccessRequestDoc = {
  _id?: ObjectId;
  email: string;
  businessName: string;
  contactName: string;
  phone: string;
  city: string;
  personalInbox: boolean;
  status: AccessStatus;
  accessLevel: AccessLevel | null;
  magicTokenHash?: string;
  magicTokenExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  approvedAt?: Date;
  rejectedAt?: Date;
  revokedAt?: Date;
  unblockedAt?: Date;
};

/** Approved retailers who can sign in again (created on admin approval). */
export type StorefrontUserDoc = {
  _id?: ObjectId;
  email: string;
  phone: string;
  businessName: string;
  contactName: string;
  city: string;
  accessLevel: AccessLevel;
  passwordHash?: string;
  status: 'active' | 'inactive';
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type AuthOtpDoc = {
  _id?: ObjectId;
  email: string;
  purpose: 'signin';
  codeHash: string;
  expiresAt: Date;
  createdAt: Date;
  attempts: number;
};

export type StaffRole = 'admin' | 'order_manager' | 'catalogue_manager' | 'sales_staff';

export type AdminStaffDoc = {
  _id?: ObjectId;
  name: string;
  email: string;
  phone: string;
  role?: StaffRole;
  passwordHash: string;
  /** Plain password kept for admin share/copy UI only. */
  sharedPassword: string;
  createdAt: Date;
  updatedAt: Date;
};

export type StorefrontSession = {
  email: string;
  accessLevel: AccessLevel;
  businessName: string;
  contactName: string;
  phone: string;
  city: string;
  hasPassword?: boolean;
};

export const PERSONAL_INBOX_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'rediffmail.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'zoho.com',
]);

export function isPersonalInbox(email: string) {
  const domain = email.split('@')[1]?.trim().toLowerCase();
  return Boolean(domain && PERSONAL_INBOX_DOMAINS.has(domain));
}
