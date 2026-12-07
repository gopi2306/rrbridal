import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class AccessRequestDto {
  @IsString()
  @MinLength(2)
  businessName!: string;

  @IsString()
  @MinLength(2)
  contactName!: string;

  @IsEmail()
  email!: string;

  /** E.164 from the country phone picker, e.g. +919876543210 */
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, {
    message: 'phone must be a valid international number',
  })
  phone!: string;

  @IsString()
  @MinLength(2)
  city!: string;
}

export class UnlockAccessDto {
  @IsString()
  @MinLength(16)
  token!: string;
}

export class AdminLoginDto {
  @IsEmail()
  email!: string;

  /** Login must accept any length so short wrong passwords still hit auth, not signup-style MinLength. */
  @IsString()
  @MinLength(1)
  password!: string;
}

export class ApproveAccessDto {
  @IsIn(['full', 'catalogue'])
  accessLevel!: 'full' | 'catalogue';
}

export class WhatsAppNumberDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  id?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  label!: string;

  @IsString()
  @Matches(/^[1-9]\d{9,14}$/, {
    message: 'WhatsApp number must be 10–15 digits including country code',
  })
  number!: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class BankDetailsDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  accountName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  accountNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  ifsc?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  branch?: string;
}

export class InvoiceProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressLine1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressLine2?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  stateName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  stateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  pincode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone2?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  gstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  salesman?: string;

  @IsOptional()
  @IsBoolean()
  applyGst?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  gstRate?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  terms?: string[];
}

export class UpdateSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  sessionDays?: number;

  @IsOptional()
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, {
    message: 'phone must be a valid international number',
  })
  phone?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d{9,14}$/, {
    message: 'WhatsApp number must be 10–15 digits including country code',
  })
  whatsapp?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => WhatsAppNumberDto)
  whatsappNumbers?: WhatsAppNumberDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => BankDetailsDto)
  bankDetails?: BankDetailsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => InvoiceProfileDto)
  invoiceProfile?: InvoiceProfileDto;

  @IsOptional()
  @IsEmail()
  quotationNotifyEmail?: string;

  /** When false, customers cannot send quotation / discount requests from the cart. */
  @IsOptional()
  @IsBoolean()
  quotationsEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minOrderAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(280)
  quotationCtaNote?: string;
}

export class AdminCatalogueQueryDto {
  @IsString()
  databaseKey!: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['all', 'published', 'unpublished'])
  published: 'all' | 'published' | 'unpublished' = 'all';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 40;
}

export class ToggleB2bDto {
  @IsString()
  databaseKey!: string;

  @Type(() => Boolean)
  @IsBoolean()
  isAddedInB2B!: boolean;
}

export class UpdateBundlePiecesDto {
  @IsString()
  databaseKey!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  bundlePieces!: number;
}

export class BundleExportQueryDto {
  @IsString()
  databaseKey!: string;
}

export class CatalogueDatabaseKeyDto {
  @IsString()
  databaseKey!: string;
}

export class BundleBulkItemDto {
  @IsString()
  sku!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  pcsPerBundle!: number;
}

export class BulkUpdateBundlePiecesDto {
  @IsString()
  databaseKey!: string;

  @IsArray()
  @ArrayMaxSize(20_000)
  @ValidateNested({ each: true })
  @Type(() => BundleBulkItemDto)
  items!: BundleBulkItemDto[];
}

// ── Colour inventory ──

export class ColourInventoryQueryDto {
  @IsString()
  databaseKey!: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  colourId?: string;

  /** `mapped` = SKUs with colour stock, `unmapped` = SKUs not mapped to colours yet. */
  @IsOptional()
  @IsIn(['all', 'mapped', 'unmapped'])
  mapping?: 'all' | 'mapped' | 'unmapped';

  /** `in_stock` = only SKUs that have real stock at the B2B stock location. */
  @IsOptional()
  @IsIn(['all', 'in_stock'])
  stock?: 'all' | 'in_stock';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 40;
}

export class CreateColourDto {
  @IsString()
  databaseKey!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'hexCode must look like #aabbcc' })
  hexCode?: string;
}

export class RemoveColourInventoryDto {
  @IsString()
  databaseKey!: string;

  @IsString()
  productId!: string;

  @IsString()
  colourId!: string;
}

export class ColourInventoryQuantityDto {
  @IsString()
  colourId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  qtyPieces!: number;
}

export class SetColourInventoryDto {
  @IsString()
  databaseKey!: string;

  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ColourInventoryQuantityDto)
  items!: ColourInventoryQuantityDto[];
}

export class AdjustColourInventoryDto {
  @IsString()
  databaseKey!: string;

  @IsString()
  productId!: string;

  @IsString()
  colourId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(-10_000_000)
  @Max(10_000_000)
  delta!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class ColourInventoryMovementsQueryDto {
  @IsString()
  databaseKey!: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @IsOptional()
  @IsString()
  colourId?: string;
}

export class ColourInventoryImportItemDto {
  @IsString()
  sku!: string;

  @IsString()
  colour!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  quantity!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  pcsPerBundle?: number;
}

export class ImportColourInventoryDto {
  @IsString()
  databaseKey!: string;

  @IsOptional()
  @IsBoolean()
  replaceMissing?: boolean;

  @IsArray()
  @ArrayMaxSize(20_000)
  @ValidateNested({ each: true })
  @Type(() => ColourInventoryImportItemDto)
  items!: ColourInventoryImportItemDto[];
}

export class UpdateEnquiryStatusDto {
  @IsIn(['new', 'received', 'not_received', 'closed'])
  status!: 'new' | 'received' | 'not_received' | 'closed';

  @IsOptional()
  @IsString()
  adminNote?: string;
}

export class QuotationReplyLineDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice!: number;
}

export class QuotationReplyDto {
  @IsIn(['approve', 'offer', 'decline'])
  action!: 'approve' | 'offer' | 'decline';

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuotationReplyLineDto)
  lines?: QuotationReplyLineDto[];

  @ValidateIf((dto: QuotationReplyDto) => dto.action === 'offer')
  @IsString()
  @MinLength(3, { message: 'Offer note is required (explain the discount or change)' })
  @MaxLength(500)
  offerNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNote?: string;

  @ValidateIf((dto: QuotationReplyDto) => dto.action === 'decline')
  @IsString()
  @MinLength(3, { message: 'Decline reason is required' })
  @MaxLength(500)
  declineReason?: string;
}

export class ExistingUserPhoneLoginDto {
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, {
    message: 'phone must be a valid international number',
  })
  phone!: string;

  /** Login must accept any length so short wrong passwords still hit auth, not signup-style MinLength. */
  @IsString()
  @MinLength(1)
  password!: string;
}

export class ExistingUserEmailOtpRequestDto {
  @IsEmail()
  email!: string;
}

export class ExistingUserEmailOtpVerifyDto {
  @IsEmail()
  email!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

export class PasswordSetDto {
  @IsString()
  @MinLength(8)
  password!: string;

  @IsOptional()
  @IsString()
  token?: string;
}

import { StaffRole } from './access.types';

export class CreateStaffDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, {
    message: 'phone must be a valid international number',
  })
  phone!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsOptional()
  @IsString()
  @IsIn(['admin', 'order_manager', 'catalogue_manager', 'sales_staff'])
  role?: StaffRole;
}

export class ResetStaffPasswordDto {
  @IsString()
  @MinLength(8)
  password!: string;
}
