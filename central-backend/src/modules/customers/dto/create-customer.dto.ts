import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateCustomerDto {
  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  customerCode?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({ required: false })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiProperty({ required: false, enum: ['registered', 'unregistered'] })
  @IsString()
  @IsOptional()
  customerType?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  gstin?: string;

  @ApiProperty({ required: false, description: 'Client reports that the GSTIN was confirmed by the GST lookup.' })
  @IsBoolean()
  @IsOptional()
  gstinValidated?: boolean;

  @ApiProperty({ required: false, enum: ['aadhaar', 'pan'] })
  @IsString()
  @IsOptional()
  kycType?: string;

  @ApiProperty({ required: false, description: 'Aadhaar (12 digits) or PAN; empty string clears.' })
  @IsString()
  @IsOptional()
  kycNumber?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  addressLine1?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  addressLine2?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  city?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  state?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  pincode?: string;

  @ApiProperty({ required: false, default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiProperty({ required: false, default: false })
  @IsBoolean()
  @IsOptional()
  isCreditCustomer?: boolean;
}

