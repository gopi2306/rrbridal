import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'crypto';
import { ObjectId, MongoServerError, WithId } from 'mongodb';
import { AppDatabaseService } from '../database/app-database.service';
import { MailService } from '../mail/mail.service';
import {
  ACCESS_COOKIE,
  AccessLevel,
  AccessRequestDoc,
  AccessStatus,
  ADMIN_COOKIE,
  AdminStaffDoc,
  StaffRole,
  AuthOtpDoc,
  StorefrontSession,
  StorefrontUserDoc,
  isPersonalInbox,
} from './access.types';

const SETTINGS_ID = 'default';
const DEFAULT_PHONE = '+91 9360188099';
const DEFAULT_WHATSAPP = '919360188099';
const EMAIL_LIMIT = 3;
const IP_LIMIT = 10;
const WINDOW_MS = 60 * 60 * 1000;
const MAGIC_LINK_HOURS = 48;
const ADMIN_SESSION_DAYS = 7;
const OTP_MINUTES = 10;
const OTP_ATTEMPTS = 5;
const PASSWORD_RESET_HOURS = 24;

type AccessSessionDoc = {
  tokenHash: string;
  email: string;
  accessLevel: AccessLevel;
  expiresAt: Date;
  createdAt: Date;
};

type AdminSessionDoc = {
  tokenHash: string;
  email: string;
  role?: StaffRole;
  name?: string;
  expiresAt: Date;
  createdAt: Date;
};

type SettingsDoc = {
  _id: string;
  sessionDays: number;
  phone?: string;
  whatsapp?: string;
  whatsappNumbers?: WhatsAppNumberEntry[];
  bankDetails?: BankDetails;
  invoiceProfile?: InvoiceProfile;
  quotationNotifyEmail?: string;
  /** When false, cart quotation / discount requests are hidden and rejected. Default true. */
  quotationsEnabled?: boolean;
  minOrderAmount?: number;
  quotationCtaNote?: string;
  updatedAt: Date;
};

export type WhatsAppNumberEntry = {
  id: string;
  label: string;
  number: string;
  enabled: boolean;
};

export type BankDetails = {
  accountName: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
};

export type InvoiceProfile = {
  companyName: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  stateName: string;
  stateCode: string;
  pincode: string;
  phone1: string;
  phone2: string;
  gstin: string;
  salesman: string;
  applyGst: boolean;
  gstRate: number;
  terms: string[];
};

const DEFAULT_BANK: BankDetails = {
  accountName: 'Bilal Textiles',
  bankName: 'Federal Bank',
  accountNumber: '',
  ifsc: '',
  branch: '',
};

export const DEFAULT_INVOICE_PROFILE: InvoiceProfile = {
  companyName: 'Bilal Textiles',
  addressLine1: '18-8-223/120/8,B/A,E,F/1, Khaliq plaza, Ghouse Nagar Colony, Kanchanbagh',
  addressLine2: '',
  city: 'Hyderabad',
  stateName: 'Telangana',
  stateCode: '36',
  pincode: '500058',
  phone1: '+91 90308 03762',
  phone2: '+91 9000740303',
  gstin: '36ABFFR4340C1ZI',
  salesman: 'Online Store',
  applyGst: true,
  gstRate: 5,
  terms: [
    'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
    '1. Goods once sold are subject to manufacturer warranty and store exchange policy.',
    '2. Offer Items Not Refundable.',
    '3. NO EXCHANGE NO RETURN ON DISCOUNTED / SPECIAL OFFERS.',
    '4. Return & Exchange Timing 12PM to 9PM.',
  ],
};

@Injectable()
export class AccessService {
  constructor(
    private readonly appDb: AppDatabaseService,
    private readonly mail: MailService,
  ) {}

  cookieOptions(maxAgeMs: number) {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.COOKIE_SECURE === 'true',
      path: '/',
      maxAge: maxAgeMs,
    };
  }

  clearCookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.COOKIE_SECURE === 'true',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    };
  }

  async publicSession(token?: string) {
    const session = await this.readStorefrontSession(token);
    if (!session) return { authenticated: false as const };
    return { authenticated: true as const, ...session, pricesVisible: session.accessLevel === 'full' };
  }

  async submitRequest(dto: {
    businessName: string;
    contactName: string;
    email: string;
    phone: string;
    city: string;
  }, ip: string) {
    const email = dto.email.trim().toLowerCase();
    await this.enforceRateLimit(`email:${email}`, EMAIL_LIMIT);
    await this.enforceRateLimit(`ip:${ip || 'unknown'}`, IP_LIMIT);

    const requests = this.appDb.collection<AccessRequestDoc>('access_requests');
    const existing = await requests.findOne({ email });
    const now = new Date();
    const payload = {
      email,
      businessName: dto.businessName.trim(),
      contactName: dto.contactName.trim(),
      phone: dto.phone.trim(),
      city: dto.city.trim(),
      personalInbox: isPersonalInbox(email),
      updatedAt: now,
    };

    if (!existing || existing.status === 'unblocked' || existing.status === 'revoked') {
      await requests.updateOne(
        { email },
        {
          $set: {
            ...payload,
            status: 'pending' as AccessStatus,
            accessLevel: null,
          },
          $setOnInsert: { createdAt: now },
          $unset: {
            magicTokenHash: '',
            magicTokenExpiresAt: '',
            approvedAt: '',
            rejectedAt: '',
            revokedAt: '',
          },
        },
        { upsert: true },
      );
      return {
        code: 'ACCESS_SUBMITTED',
        message: 'Thank you. We’ll review this and email you as soon as access is ready.',
      };
    }

    if (existing.status === 'pending') {
      throw new ConflictException({
        code: 'ACCESS_PENDING',
        message: 'We’ve already received this. We’ll email you as soon as access is ready.',
      });
    }

    if (existing.status === 'approved') {
      throw new ConflictException({
        code: 'ACCESS_APPROVED',
        message: 'Access is already open for this email. Please sign in as an existing user, or check your inbox for the private link.',
      });
    }

    throw new ForbiddenException({
      code: 'ACCESS_REJECTED',
      message: 'This email wasn’t approved earlier. If that’s a mistake, please contact us.',
    });
  }

  async unlock(token: string): Promise<{ sessionToken: string; maxAgeMs: number; session: StorefrontSession }> {
    const tokenHash = hashToken(token);
    const requests = this.appDb.collection<AccessRequestDoc>('access_requests');
    const request = await requests.findOne({
      magicTokenHash: tokenHash,
      status: 'approved',
    });
    if (!request || !request.accessLevel) {
      throw new UnauthorizedException({
        code: 'ACCESS_LINK_INVALID',
        message: 'This access link is invalid or has already been used.',
      });
    }
    if (request.magicTokenExpiresAt && request.magicTokenExpiresAt < new Date()) {
      throw new UnauthorizedException({
        code: 'ACCESS_LINK_EXPIRED',
        message: 'This access link has expired. Please contact us and we can send a new one.',
      });
    }

    await this.upsertStorefrontUser(request, request.accessLevel);
    const session = await this.createStorefrontSessionFromUser(request.email);
    await requests.updateOne(
      { email: request.email },
      { $unset: { magicTokenHash: '', magicTokenExpiresAt: '' }, $set: { updatedAt: new Date() } },
    );
    return session;
  }

  async requireStorefrontSession(token?: string): Promise<StorefrontSession> {
    const session = await this.readStorefrontSession(token);
    if (session) return session;
    if (!token) {
      throw new UnauthorizedException({
        code: 'ACCESS_REQUIRED',
        message: 'Private access is required to view this catalogue.',
      });
    }
    throw new UnauthorizedException({
      code: 'ACCESS_REVOKED',
      message:
        'This catalogue is currently closed for this account. If you still need access, send a new request and we’ll review it.',
    });
  }

  hidePrices<T extends { price?: unknown; mrp?: unknown }>(offers: T[], accessLevel: AccessLevel): T[] {
    if (accessLevel === 'full') return offers;
    return offers.map((offer) => ({ ...offer, price: null, mrp: null }));
  }

  async listRequests(status?: string) {
    const allowed: AccessStatus[] = ['pending', 'approved', 'rejected', 'revoked', 'unblocked'];
    const filter = status && allowed.includes(status as AccessStatus) ? { status: status as AccessStatus } : {};
    const rows = await this.appDb
      .collection<AccessRequestDoc>('access_requests')
      .find(filter)
      .sort({ updatedAt: -1 })
      .limit(500)
      .toArray();
    return rows.map(publicRequest);
  }

  async approve(id: string, accessLevel: AccessLevel) {
    const request = await this.byId(id);
    const now = new Date();
    const rawToken = randomBytes(32).toString('hex');
    await this.appDb.collection<AccessRequestDoc>('access_requests').updateOne(
      { _id: request._id },
      {
        $set: {
          status: 'approved',
          accessLevel,
          magicTokenHash: hashToken(rawToken),
          magicTokenExpiresAt: new Date(now.getTime() + MAGIC_LINK_HOURS * 60 * 60 * 1000),
          approvedAt: now,
          updatedAt: now,
        },
        $unset: { rejectedAt: '', revokedAt: '' },
      },
    );
    await this.upsertStorefrontUser(request, accessLevel);
    const unlockUrl = `${appUrl()}/access?token=${rawToken}`;
    const emailed = await this.mail.sendApproved(request.email, request.contactName, unlockUrl, accessLevel);
    return { ok: true, emailed, ...(emailed ? {} : { unlockUrl }) };
  }

  async reject(id: string) {
    const request = await this.byId(id);
    const now = new Date();
    await this.appDb.collection<AccessRequestDoc>('access_requests').updateOne(
      { _id: request._id },
      {
        $set: { status: 'rejected', accessLevel: null, rejectedAt: now, updatedAt: now },
        $unset: { magicTokenHash: '', magicTokenExpiresAt: '', approvedAt: '' },
      },
    );
    await this.deactivateStorefrontUser(request.email);
    await this.deleteSessions(request.email);
    await this.mail.sendRejected(request.email, request.contactName);
    return { ok: true };
  }

  async revoke(id: string) {
    const request = await this.byId(id);
    if (request.status !== 'approved') {
      throw new ConflictException('Only an approved account can be revoked');
    }
    const now = new Date();
    await this.appDb.collection<AccessRequestDoc>('access_requests').updateOne(
      { _id: request._id },
      {
        $set: { status: 'revoked', accessLevel: null, revokedAt: now, updatedAt: now },
        $unset: { magicTokenHash: '', magicTokenExpiresAt: '' },
      },
    );
    await this.deactivateStorefrontUser(request.email);
    await this.deleteSessions(request.email);
    return { ok: true };
  }

  async unblock(id: string) {
    const request = await this.byId(id);
    if (request.status !== 'rejected') {
      throw new ConflictException('Only a rejected request can be unblocked');
    }
    const now = new Date();
    await this.appDb.collection<AccessRequestDoc>('access_requests').updateOne(
      { _id: request._id },
      {
        $set: { status: 'unblocked', accessLevel: null, unblockedAt: now, updatedAt: now },
        $unset: { magicTokenHash: '', magicTokenExpiresAt: '' },
      },
    );
    return { ok: true };
  }

  async resend(id: string) {
    const request = await this.byId(id);
    if (request.status !== 'approved' || !request.accessLevel) {
      throw new ConflictException('A new link can only be sent to an approved account');
    }
    return this.approve(id, request.accessLevel);
  }

  async sessionDays() {
    const settings = await this.getSettings();
    return settings.sessionDays;
  }

  async getSettings() {
    const settings = await this.appDb.collection<SettingsDoc>('app_settings').findOne({ _id: SETTINGS_ID });
    const days = settings?.sessionDays ?? 30;
    const legacyWhatsApp = this.normalizeWhatsApp(settings?.whatsapp || DEFAULT_WHATSAPP, false);
    const whatsappNumbers = this.normalizeWhatsAppNumbers(settings?.whatsappNumbers, legacyWhatsApp);
    const primaryWhatsApp =
      whatsappNumbers.find((item) => item.enabled)?.number || legacyWhatsApp;
    return {
      sessionDays: Math.min(90, Math.max(1, days)),
      phone: settings?.phone?.trim() || DEFAULT_PHONE,
      whatsapp: primaryWhatsApp,
      whatsappNumbers,
      bankDetails: {
        ...DEFAULT_BANK,
        ...(settings?.bankDetails ?? {}),
      },
      invoiceProfile: {
        ...DEFAULT_INVOICE_PROFILE,
        ...(settings?.invoiceProfile ?? {}),
        applyGst: settings?.invoiceProfile?.applyGst ?? DEFAULT_INVOICE_PROFILE.applyGst,
        gstRate:
          settings?.invoiceProfile?.gstRate != null
            ? Number(settings.invoiceProfile.gstRate)
            : DEFAULT_INVOICE_PROFILE.gstRate,
        terms: settings?.invoiceProfile?.terms?.length
          ? settings.invoiceProfile.terms
          : DEFAULT_INVOICE_PROFILE.terms,
      },
      quotationNotifyEmail:
        settings?.quotationNotifyEmail?.trim().toLowerCase() ||
        process.env.QUOTATION_NOTIFY_EMAIL?.trim().toLowerCase() ||
        process.env.ADMIN_EMAIL?.trim().toLowerCase() ||
        '',
      quotationsEnabled: settings?.quotationsEnabled !== false,
      minOrderAmount: Math.max(0, Number(settings?.minOrderAmount ?? 0) || 0),
      quotationCtaNote:
        settings?.quotationCtaNote?.trim() ||
        'Ask for a discount or note any enquiry. Our team will reply with an offer on this quotation.',
    };
  }

  async publicContact() {
    const settings = await this.getSettings();
    return {
      phone: settings.phone,
      whatsapp: settings.whatsapp,
      whatsappNumbers: settings.whatsappNumbers.filter((item) => item.enabled),
      applyGst: settings.invoiceProfile?.applyGst ?? true,
      gstRate: settings.invoiceProfile?.gstRate ?? 5,
      quotationsEnabled: settings.quotationsEnabled,
      minOrderAmount: settings.minOrderAmount,
      quotationCtaNote: settings.quotationCtaNote,
    };
  }

  async updateSessionDays(sessionDays: number) {
    return this.updateSettings({ sessionDays });
  }

  async updateSettings(patch: {
    sessionDays?: number;
    phone?: string;
    whatsapp?: string;
    whatsappNumbers?: WhatsAppNumberEntry[];
    bankDetails?: Partial<BankDetails>;
    invoiceProfile?: Partial<InvoiceProfile>;
    quotationNotifyEmail?: string;
    quotationsEnabled?: boolean;
    minOrderAmount?: number;
    quotationCtaNote?: string;
  }) {
    const current = await this.getSettings();
    const sessionDays =
      patch.sessionDays != null ? Math.min(90, Math.max(1, patch.sessionDays)) : current.sessionDays;
    const phone = patch.phone != null ? this.normalizePhone(patch.phone) : current.phone;
    const whatsappNumbers =
      patch.whatsappNumbers != null
        ? this.normalizeWhatsAppNumbers(patch.whatsappNumbers, current.whatsapp)
        : current.whatsappNumbers;
    const whatsapp =
      patch.whatsapp != null
        ? this.normalizeWhatsApp(patch.whatsapp)
        : whatsappNumbers.find((item) => item.enabled)?.number || current.whatsapp;
    const bankDetails = {
      ...current.bankDetails,
      ...(patch.bankDetails ?? {}),
    };
    const invoiceProfile = {
      ...current.invoiceProfile,
      ...(patch.invoiceProfile ?? {}),
      applyGst: patch.invoiceProfile?.applyGst ?? current.invoiceProfile.applyGst ?? true,
      gstRate:
        patch.invoiceProfile?.gstRate != null
          ? Number(patch.invoiceProfile.gstRate)
          : (current.invoiceProfile.gstRate ?? 5),
      terms: patch.invoiceProfile?.terms ?? current.invoiceProfile.terms,
    };
    const quotationNotifyEmail =
      patch.quotationNotifyEmail != null
        ? patch.quotationNotifyEmail.trim().toLowerCase()
        : current.quotationNotifyEmail;
    if (quotationNotifyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(quotationNotifyEmail)) {
      throw new BadRequestException('Enter a valid quotation notification email');
    }
    const quotationsEnabled =
      patch.quotationsEnabled != null ? Boolean(patch.quotationsEnabled) : current.quotationsEnabled;
    const minOrderAmount =
      patch.minOrderAmount != null
        ? Math.max(0, Math.round(Number(patch.minOrderAmount) || 0))
        : current.minOrderAmount;
    const quotationCtaNote =
      patch.quotationCtaNote != null
        ? patch.quotationCtaNote.replace(/\s+/g, ' ').trim().slice(0, 280)
        : current.quotationCtaNote;
    const now = new Date();
    await this.appDb.collection<SettingsDoc>('app_settings').updateOne(
      { _id: SETTINGS_ID },
      {
        $set: {
          sessionDays,
          phone,
          whatsapp,
          whatsappNumbers,
          bankDetails,
          invoiceProfile,
          quotationNotifyEmail,
          quotationsEnabled,
          minOrderAmount,
          quotationCtaNote,
          updatedAt: now,
        },
        $setOnInsert: { _id: SETTINGS_ID },
      },
      { upsert: true },
    );
    return {
      sessionDays,
      phone,
      whatsapp,
      whatsappNumbers,
      bankDetails,
      invoiceProfile,
      quotationNotifyEmail,
      quotationsEnabled,
      minOrderAmount,
      quotationCtaNote,
    };
  }

  private normalizeWhatsAppNumbers(
    value: WhatsAppNumberEntry[] | undefined,
    fallbackNumber: string,
  ): WhatsAppNumberEntry[] {
    const rows = Array.isArray(value) ? value : [];
    const normalized = rows
      .map((item, index) => {
        try {
          const number = this.normalizeWhatsApp(String(item?.number ?? ''), false);
          const label = String(item?.label ?? `WhatsApp ${index + 1}`)
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 40);
          if (!number || !label) return null;
          return {
            id: String(item?.id || `wa-${index + 1}`).slice(0, 64),
            label,
            number,
            enabled: item?.enabled !== false,
          };
        } catch {
          return null;
        }
      })
      .filter((item): item is WhatsAppNumberEntry => Boolean(item));

    if (normalized.length) {
      // Dedupe by number, keep first label.
      const seen = new Set<string>();
      return normalized.filter((item) => {
        if (seen.has(item.number)) return false;
        seen.add(item.number);
        return true;
      }).slice(0, 8);
    }
    return [
      {
        id: 'wa-primary',
        label: 'Sales',
        number: fallbackNumber,
        enabled: true,
      },
    ];
  }

  private normalizePhone(value: string) {
    const digits = value.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15 || !/^[1-9]\d{9,14}$/.test(digits)) {
      throw new BadRequestException('Enter a valid phone number with country code');
    }
    return `+${digits}`;
  }

  private normalizeWhatsApp(value: string, strict = true) {
    const digits = value.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15 || !/^[1-9]\d{9,14}$/.test(digits)) {
      if (!strict) return DEFAULT_WHATSAPP;
      throw new BadRequestException('WhatsApp number must be 10–15 digits including country code');
    }
    return digits;
  }

  async loginWithPhone(phone: string, password: string) {
    const normalized = phone.trim();
    let user = await this.appDb.collection<StorefrontUserDoc>('storefront_users').findOne({
      phone: normalized,
      status: 'active',
    });
    if (!user) {
      const request = await this.appDb.collection<AccessRequestDoc>('access_requests').findOne({
        phone: normalized,
        status: 'approved',
      });
      if (request?.accessLevel) {
        await this.upsertStorefrontUser(request, request.accessLevel);
        user = await this.appDb.collection<StorefrontUserDoc>('storefront_users').findOne({
          phone: normalized,
          status: 'active',
        });
      }
    }
    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect mobile number or password.',
      });
    }
    if (!user.passwordHash) {
      const emailed = await this.sendPasswordSetupEmail(user);
      return {
        authenticated: false as const,
        needsPasswordSetup: true as const,
        emailed,
        message: emailed
          ? 'You have not set a password yet. We emailed a link to create one.'
          : 'You have not set a password yet. Email delivery is unavailable — please contact us or use email OTP sign-in.',
      };
    }
    if (!verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect mobile number or password.',
      });
    }
    return this.createStorefrontSessionFromUser(user.email);
  }

  async requestEmailOtp(emailInput: string, ip: string) {
    const email = emailInput.trim().toLowerCase();
    await this.enforceRateLimit(`otp:${email}`, EMAIL_LIMIT);
    await this.enforceRateLimit(`otp-ip:${ip || 'unknown'}`, IP_LIMIT);

    let user = await this.appDb.collection<StorefrontUserDoc>('storefront_users').findOne({
      email,
      status: 'active',
    });
    if (!user) {
      const request = await this.appDb.collection<AccessRequestDoc>('access_requests').findOne({
        email,
        status: 'approved',
      });
      if (request?.accessLevel) {
        await this.upsertStorefrontUser(request, request.accessLevel);
        user = await this.appDb.collection<StorefrontUserDoc>('storefront_users').findOne({
          email,
          status: 'active',
        });
      }
    }
    if (!user) {
      throw new UnauthorizedException({
        code: 'USER_NOT_FOUND',
        message: 'This email is not on our approved customer list.',
      });
    }

    const code = String(randomInt(100000, 1000000));
    const now = new Date();
    await this.appDb.collection<AuthOtpDoc>('auth_otps').deleteMany({ email, purpose: 'signin' });
    await this.appDb.collection<AuthOtpDoc>('auth_otps').insertOne({
      email,
      purpose: 'signin',
      codeHash: hashToken(code),
      expiresAt: new Date(now.getTime() + OTP_MINUTES * 60 * 1000),
      createdAt: now,
      attempts: 0,
    });
    const emailed = await this.mail.sendSignInOtp(user.email, user.contactName, code);
    return {
      ok: true,
      emailed,
      message: emailed
        ? 'We sent a one-time code to your email.'
        : 'We could not send email just now. Please try again, or ask an admin to check SMTP settings.',
    };
  }

  async verifyEmailOtp(emailInput: string, code: string) {
    const email = emailInput.trim().toLowerCase();
    const otp = await this.appDb.collection<AuthOtpDoc>('auth_otps').findOne({
      email,
      purpose: 'signin',
      expiresAt: { $gt: new Date() },
    });
    if (!otp) {
      throw new UnauthorizedException({
        code: 'OTP_INVALID',
        message: 'This code is invalid or has expired. Please request a new one.',
      });
    }
    if (otp.attempts >= OTP_ATTEMPTS) {
      await this.appDb.collection('auth_otps').deleteMany({ email, purpose: 'signin' });
      throw new UnauthorizedException({
        code: 'OTP_LOCKED',
        message: 'Too many attempts. Please request a new code.',
      });
    }
    if (otp.codeHash !== hashToken(code.trim())) {
      await this.appDb.collection('auth_otps').updateOne({ _id: otp._id }, { $inc: { attempts: 1 } });
      throw new UnauthorizedException({
        code: 'OTP_INVALID',
        message: 'Incorrect code. Please try again.',
      });
    }
    await this.appDb.collection('auth_otps').deleteMany({ email, purpose: 'signin' });
    const session = await this.createStorefrontSessionFromUser(email);
    return {
      ...session,
      needsPassword: !session.session.hasPassword,
    };
  }

  async setPasswordFromToken(token: string, password: string) {
    const tokenHash = hashToken(token);
    const user = await this.appDb.collection<StorefrontUserDoc>('storefront_users').findOne({
      passwordResetTokenHash: tokenHash,
      status: 'active',
    });
    if (!user || !user.passwordResetExpiresAt || user.passwordResetExpiresAt < new Date()) {
      throw new UnauthorizedException({
        code: 'PASSWORD_LINK_INVALID',
        message: 'This password link is invalid or has expired.',
      });
    }
    await this.appDb.collection<StorefrontUserDoc>('storefront_users').updateOne(
      { _id: user._id },
      {
        $set: { passwordHash: hashPassword(password), updatedAt: new Date() },
        $unset: { passwordResetTokenHash: '', passwordResetExpiresAt: '' },
      },
    );
    return this.createStorefrontSessionFromUser(user.email);
  }

  async setPasswordForSession(token: string | undefined, password: string) {
    const session = await this.requireStorefrontSession(token);
    await this.appDb.collection<StorefrontUserDoc>('storefront_users').updateOne(
      { email: session.email, status: 'active' },
      {
        $set: { passwordHash: hashPassword(password), updatedAt: new Date() },
        $unset: { passwordResetTokenHash: '', passwordResetExpiresAt: '' },
      },
    );
    return {
      ok: true,
      session: { ...session, hasPassword: true },
    };
  }

  async profile(token?: string) {
    const session = await this.requireStorefrontSession(token);
    return {
      ...session,
      hasPassword: Boolean(session.hasPassword),
    };
  }

  async storefrontLogout(token?: string) {
    if (!token) return;
    await this.appDb.collection('access_sessions').deleteOne({ tokenHash: hashToken(token) });
  }

  async adminLogin(email: string, password: string) {
    const expectedEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';
    const expectedPassword = process.env.ADMIN_PASSWORD ?? '';
    const normalizedEmail = email.trim().toLowerCase();

    let matchedEmail = '';
    let role: StaffRole = 'admin';
    let name = 'Admin';

    if (expectedEmail && expectedPassword.length >= 8) {
      const emailOk = safeEqual(normalizedEmail, expectedEmail);
      const passwordOk = safeEqual(password, expectedPassword);
      if (emailOk && passwordOk) {
        matchedEmail = expectedEmail;
        role = 'admin';
        name = 'Owner / Primary Admin';
      }
    }

    if (!matchedEmail) {
      const staff = await this.appDb.collection<AdminStaffDoc>('admin_staff').findOne({ email: normalizedEmail });
      if (staff && verifyPassword(password, staff.passwordHash)) {
        matchedEmail = staff.email;
        role = staff.role || 'order_manager';
        name = staff.name || 'Staff';
      }
    }

    if (!matchedEmail) throw new UnauthorizedException('Invalid admin email or password');

    const token = randomBytes(32).toString('hex');
    const now = new Date();
    const maxAgeMs = ADMIN_SESSION_DAYS * 24 * 60 * 60 * 1000;
    await this.appDb.collection<AdminSessionDoc>('admin_sessions').insertOne({
      tokenHash: hashToken(token),
      email: matchedEmail,
      role,
      name,
      expiresAt: new Date(now.getTime() + maxAgeMs),
      createdAt: now,
    });
    return { token, maxAgeMs, email: matchedEmail, role, name };
  }

  async adminSession(token?: string) {
    if (!token) return null;
    const row = await this.appDb.collection<AdminSessionDoc>('admin_sessions').findOne({
      tokenHash: hashToken(token),
      expiresAt: { $gt: new Date() },
    });
    return row ? { email: row.email, role: row.role || 'admin', name: row.name || 'Admin' } : null;
  }

  async adminLogout(token?: string) {
    if (!token) return;
    await this.appDb.collection<AdminSessionDoc>('admin_sessions').deleteOne({ tokenHash: hashToken(token) });
  }

  async listStaff() {
    const rows = await this.appDb
      .collection<AdminStaffDoc>('admin_staff')
      .find()
      .sort({ createdAt: -1 })
      .toArray();
    return rows.map((row) => ({
      id: String(row._id),
      name: row.name,
      email: row.email,
      phone: row.phone,
      role: row.role || 'order_manager',
      sharedPassword: row.sharedPassword,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }

  async createStaff(dto: { name: string; email: string; phone: string; password: string; role?: StaffRole }) {
    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone.trim();
    const password = dto.password;
    const role: StaffRole = dto.role || 'order_manager';
    if (password.length < 8) throw new BadRequestException('Password must be at least 8 characters');

    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';
    if (envEmail && email === envEmail) {
      throw new ConflictException('That email is reserved for the primary admin account');
    }

    const existing = await this.appDb.collection<AdminStaffDoc>('admin_staff').findOne({ email });
    if (existing) throw new ConflictException('A staff account with this email already exists');

    const now = new Date();
    const result = await this.appDb.collection<AdminStaffDoc>('admin_staff').insertOne({
      name: dto.name.trim(),
      email,
      phone,
      role,
      passwordHash: hashPassword(password),
      sharedPassword: password,
      createdAt: now,
      updatedAt: now,
    });
    return {
      id: String(result.insertedId),
      name: dto.name.trim(),
      email,
      phone,
      role,
      sharedPassword: password,
      createdAt: now,
      updatedAt: now,
    };
  }

  async getOrderNotifyEmails(): Promise<string[]> {
    const staff = await this.appDb
      .collection<AdminStaffDoc>('admin_staff')
      .find({
        $or: [
          { role: { $in: ['admin', 'order_manager'] } },
          { role: { $exists: false } },
        ],
      })
      .project<{ email: string }>({ email: 1 })
      .toArray();
    return staff.map((s) => s.email?.trim().toLowerCase()).filter(Boolean);
  }

  async resetStaffPassword(id: string, password: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Staff not found');
    if (password.length < 8) throw new BadRequestException('Password must be at least 8 characters');
    const now = new Date();
    const result = await this.appDb.collection<AdminStaffDoc>('admin_staff').findOneAndUpdate(
      { _id: new ObjectId(id) },
      {
        $set: {
          passwordHash: hashPassword(password),
          sharedPassword: password,
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    if (!result) throw new NotFoundException('Staff not found');
    return {
      id: String(result._id),
      name: result.name,
      email: result.email,
      phone: result.phone,
      sharedPassword: result.sharedPassword,
      createdAt: result.createdAt,
      updatedAt: result.updatedAt,
    };
  }

  async deleteStaff(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Staff not found');
    const result = await this.appDb.collection<AdminStaffDoc>('admin_staff').deleteOne({ _id: new ObjectId(id) });
    if (!result.deletedCount) throw new NotFoundException('Staff not found');
    return { ok: true };
  }

  async logEnquiry(entry: Record<string, unknown>) {
    await this.appDb.collection('enquiry_logs').insertOne({
      ...entry,
      status: entry.status ?? 'new',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  async listEnquiryLogs() {
    const rows = await this.appDb.collection('enquiry_logs').find().sort({ createdAt: -1 }).limit(300).toArray();
    return rows.map((row) => ({
      ...row,
      status: row.status ?? 'new',
    }));
  }

  async updateEnquiryStatus(id: string, status: 'new' | 'received' | 'not_received' | 'closed', adminNote?: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Enquiry not found');
    const update: Record<string, unknown> = {
      status,
      updatedAt: new Date(),
    };
    if (adminNote !== undefined) {
      update.adminNote = adminNote.trim();
    }
    const result = await this.appDb.collection('enquiry_logs').findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: update },
      { returnDocument: 'after' },
    );
    if (!result) throw new NotFoundException('Enquiry not found');
    return { ...result, status: result.status ?? status };
  }

  private async upsertStorefrontUser(
    request: Pick<AccessRequestDoc, 'email' | 'phone' | 'businessName' | 'contactName' | 'city'>,
    accessLevel: AccessLevel,
  ) {
    const now = new Date();
    const email = (request.email ?? '').trim().toLowerCase();
    const phone = (request.phone ?? '').trim();
    const users = this.appDb.collection<StorefrontUserDoc>('storefront_users');
    const profile = {
      email,
      businessName: (request.businessName ?? '').trim(),
      contactName: (request.contactName ?? '').trim(),
      city: (request.city ?? '').trim(),
      accessLevel,
      status: 'active' as const,
      updatedAt: now,
    };

    const existing = await users.findOne({ email });
    if (existing) {
      const phoneOwner = phone
        ? await users.findOne({ phone, email: { $ne: email } })
        : null;
      await users.updateOne(
        { email },
        { $set: { ...profile, phone: phone && !phoneOwner ? phone : existing.phone } },
      );
      return;
    }

    const phoneTaken = phone ? await users.findOne({ phone }) : null;
    try {
      await users.insertOne({
        ...profile,
        phone: phone && !phoneTaken ? phone : `email:${email}`,
        createdAt: now,
      });
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new ConflictException(
          'This email or mobile number is already used by another approved account.',
        );
      }
      throw error;
    }
  }

  private async deactivateStorefrontUser(email: string) {
    await this.appDb.collection<StorefrontUserDoc>('storefront_users').updateOne(
      { email: email.trim().toLowerCase() },
      { $set: { status: 'inactive', updatedAt: new Date() } },
    );
  }

  private async sendPasswordSetupEmail(user: StorefrontUserDoc) {
    const rawToken = randomBytes(32).toString('hex');
    const now = new Date();
    await this.appDb.collection<StorefrontUserDoc>('storefront_users').updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetTokenHash: hashToken(rawToken),
          passwordResetExpiresAt: new Date(now.getTime() + PASSWORD_RESET_HOURS * 60 * 60 * 1000),
          updatedAt: now,
        },
      },
    );
    const setupUrl = `${appUrl()}/set-password?token=${rawToken}`;
    return this.mail.sendPasswordSetupLink(user.email, user.contactName, setupUrl);
  }

  private async createStorefrontSessionFromUser(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.appDb.collection<StorefrontUserDoc>('storefront_users').findOne({
      email,
      status: 'active',
    });
    if (!user?.accessLevel) {
      throw new UnauthorizedException({
        code: 'ACCESS_REVOKED',
        message: 'This catalogue is currently closed for this account.',
      });
    }

    const sessionDays = await this.sessionDays();
    const sessionToken = randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + sessionDays * 24 * 60 * 60 * 1000);
    await this.appDb.collection<AccessSessionDoc>('access_sessions').insertOne({
      tokenHash: hashToken(sessionToken),
      email: user.email,
      accessLevel: user.accessLevel,
      expiresAt,
      createdAt: now,
    });

    return {
      sessionToken,
      maxAgeMs: sessionDays * 24 * 60 * 60 * 1000,
      session: this.toSessionFromUser(user),
    };
  }

  private async readStorefrontSession(token?: string): Promise<StorefrontSession | null> {
    if (!token) return null;
    const row = await this.appDb.collection<AccessSessionDoc>('access_sessions').findOne({
      tokenHash: hashToken(token),
      expiresAt: { $gt: new Date() },
    });
    if (!row) return null;

    const user = await this.appDb.collection<StorefrontUserDoc>('storefront_users').findOne({
      email: row.email,
      status: 'active',
    });
    if (user?.accessLevel) return this.toSessionFromUser(user);

    const request = await this.appDb.collection<AccessRequestDoc>('access_requests').findOne({
      email: row.email,
      status: 'approved',
    });
    if (!request?.accessLevel) {
      await this.deleteSessions(row.email);
      return null;
    }
    await this.upsertStorefrontUser(request, request.accessLevel);
    return this.toSession(request);
  }

  private async deleteSessions(email: string) {
    await this.appDb.collection('access_sessions').deleteMany({ email });
  }

  private async byId(id: string) {
    if (!ObjectId.isValid(id)) throw new NotFoundException('Request not found');
    const request = await this.appDb.collection<AccessRequestDoc>('access_requests').findOne({
      _id: new ObjectId(id),
    });
    if (!request) throw new NotFoundException('Request not found');
    return request;
  }

  private toSession(request: AccessRequestDoc): StorefrontSession {
    return {
      email: request.email,
      accessLevel: request.accessLevel ?? 'catalogue',
      businessName: request.businessName,
      contactName: request.contactName,
      phone: request.phone,
      city: request.city,
      hasPassword: false,
    };
  }

  private toSessionFromUser(user: StorefrontUserDoc): StorefrontSession {
    return {
      email: user.email,
      accessLevel: user.accessLevel,
      businessName: user.businessName,
      contactName: user.contactName,
      phone: user.phone,
      city: user.city,
      hasPassword: Boolean(user.passwordHash),
    };
  }

  private async enforceRateLimit(key: string, limit: number) {
    const now = Date.now();
    const cutoff = new Date(now - WINDOW_MS);
    const collection = this.appDb.collection<{ key: string; hits: Date[] }>('rate_limits');
    const current = await collection.findOne({ key });
    const hits = (current?.hits ?? []).filter((hit) => hit > cutoff);
    if (hits.length >= limit) {
      throw new HttpException(
        {
          code: 'ACCESS_RATE_LIMIT',
          message: 'Please wait a little before sending another request.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    hits.push(new Date());
    await collection.updateOne({ key }, { $set: { key, hits } }, { upsert: true });
  }
}

export function cookieFrom(req: { cookies?: Record<string, string> }, name: string) {
  return req.cookies?.[name];
}

export { ACCESS_COOKIE, ADMIN_COOKIE };

function publicRequest(row: WithId<AccessRequestDoc>) {
  return {
    id: String(row._id),
    email: row.email,
    businessName: row.businessName,
    contactName: row.contactName,
    phone: row.phone,
    city: row.city,
    personalInbox: row.personalInbox,
    status: row.status,
    accessLevel: row.accessLevel,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function appUrl() {
  return (process.env.B2B_APP_URL ?? 'http://localhost:5173').replace(/\/$/, '');
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const next = scryptSync(password, salt, 64).toString('hex');
  return safeEqual(hash, next);
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
