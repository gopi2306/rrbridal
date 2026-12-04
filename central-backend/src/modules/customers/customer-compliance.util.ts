import { BadRequestException } from '@nestjs/common';
import { isValidGstin, normalizeGstin } from '../gst-lookup/gst-lookup.mapper';

export const CUSTOMER_TYPES = ['registered', 'unregistered'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const KYC_TYPES = ['aadhaar', 'pan'] as const;
export type KycType = (typeof KYC_TYPES)[number];

export const AADHAAR_PATTERN = /^[0-9]{12}$/;
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** Fields a client may send. `undefined` = not provided (keep existing); null/'' = clear. */
export type ComplianceInput = {
  customerType?: string | null | undefined;
  gstin?: string | null | undefined;
  gstinValidated?: boolean | null | undefined;
  kycType?: string | null | undefined;
  kycNumber?: string | null | undefined;
};

export type ComplianceExisting = {
  customerType?: string | null | undefined;
  gstin?: string | null | undefined;
  gstinValidated?: boolean | null | undefined;
  kycType?: string | null | undefined;
  kycNumber?: string | null | undefined;
};

export type ComplianceResult = {
  set: Record<string, unknown>;
  unset: string[];
};

export function normalizeKycNumber(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[\s-]/g, '').toUpperCase();
}

export function isAadhaar(value: string): boolean {
  return AADHAAR_PATTERN.test(value);
}

export function isPan(value: string): boolean {
  return PAN_PATTERN.test(value);
}

/** Last four characters visible, e.g. ********1234. */
export function maskKycNumber(value: string | null | undefined): string {
  const v = (value ?? '').trim();
  if (!v) return '';
  if (v.length <= 4) return '*'.repeat(v.length);
  return '*'.repeat(v.length - 4) + v.slice(-4);
}

/** A value coming back from a masked list response — must never overwrite the stored number. */
export function isMaskedKyc(value: string | null | undefined): boolean {
  return (value ?? '').includes('*');
}

export function deriveCustomerType(doc: {
  customerType?: string | null | undefined;
  gstin?: string | null | undefined;
}): CustomerType {
  if (doc.customerType === 'registered' || doc.customerType === 'unregistered') return doc.customerType;
  return (doc.gstin ?? '').trim() ? 'registered' : 'unregistered';
}

/**
 * Validates and resolves customer type, GSTIN, GST-validated flag and KYC.
 * Throws BadRequestException on invalid combinations.
 */
export function resolveCompliance(
  input: ComplianceInput,
  existing: ComplianceExisting = {},
  now: Date = new Date(),
): ComplianceResult {
  const set: Record<string, unknown> = {};
  const unset: string[] = [];

  const has = (key: keyof ComplianceInput) => input[key] !== undefined;
  const existingGstin = normalizeGstin(existing.gstin);
  const inputGstin = has('gstin') ? normalizeGstin(input.gstin) : '';

  // ── Customer type ──────────────────────────────────────────────────────────
  let type: CustomerType;
  if (input.customerType != null && input.customerType !== '') {
    const t = String(input.customerType).trim().toLowerCase();
    if (!(CUSTOMER_TYPES as readonly string[]).includes(t)) {
      throw new BadRequestException('customerType must be "registered" or "unregistered"');
    }
    type = t as CustomerType;
  } else if (has('gstin') && inputGstin) {
    type = 'registered';
  } else {
    type = deriveCustomerType(existing);
  }

  // ── GSTIN + validated flag ─────────────────────────────────────────────────
  if (type === 'unregistered') {
    if (inputGstin) throw new BadRequestException('Unregistered customers cannot have a GSTIN');
    if (existingGstin) unset.push('gstin');
    set.gstinValidated = false;
    unset.push('gstinValidatedAt');
  } else {
    const gstin = has('gstin') && inputGstin ? inputGstin : existingGstin;
    if (!gstin) throw new BadRequestException('GSTIN is required for GST registered customers');
    if (!isValidGstin(gstin)) throw new BadRequestException('Enter a valid 15-character GSTIN');
    set.gstin = gstin;

    const gstinChanged = gstin !== existingGstin;
    const validated = gstinChanged
      ? input.gstinValidated === true
      : (input.gstinValidated ?? existing.gstinValidated ?? false) === true;
    set.gstinValidated = validated;
    if (!validated) unset.push('gstinValidatedAt');
    else if (gstinChanged || !existing.gstinValidated) set.gstinValidatedAt = now;
  }
  set.customerType = type;

  // ── KYC (optional) ─────────────────────────────────────────────────────────
  if (has('kycNumber') || has('kycType')) {
    const rawNumber = (input.kycNumber ?? '').trim();
    if (rawNumber && isMaskedKyc(rawNumber)) {
      // Masked echo from a list response: keep what is stored.
    } else if (!rawNumber) {
      if (existing.kycNumber || existing.kycType) unset.push('kycType', 'kycNumber');
    } else {
      const number = normalizeKycNumber(rawNumber);
      let kycType = (input.kycType ?? '').trim().toLowerCase();
      if (!kycType) kycType = isAadhaar(number) ? 'aadhaar' : isPan(number) ? 'pan' : '';
      if (kycType === 'aadhaar') {
        if (!isAadhaar(number)) throw new BadRequestException('Aadhaar number must be 12 digits');
      } else if (kycType === 'pan') {
        if (!isPan(number)) throw new BadRequestException('PAN must look like ABCDE1234F');
      } else {
        throw new BadRequestException('kycType must be "aadhaar" or "pan"');
      }
      set.kycType = kycType;
      set.kycNumber = number;
    }
  }

  return { set, unset };
}

type Presentable = {
  customerType?: string | null | undefined;
  gstin?: string | null | undefined;
  kycNumber?: string | null | undefined;
};

/** Adds the derived customerType (legacy rows) and optionally masks the KYC number. */
export function presentCustomer<T extends Presentable>(
  doc: T,
  opts: { maskKyc: boolean },
): T & { customerType: CustomerType } {
  const out = { ...doc, customerType: deriveCustomerType(doc) };
  if (opts.maskKyc && out.kycNumber) out.kycNumber = maskKycNumber(out.kycNumber);
  return out;
}
