import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiProperty } from '@nestjs/swagger';
import { HydratedDocument } from 'mongoose';

export type CustomerDocument = HydratedDocument<Customer>;

@Schema({ timestamps: true })
export class Customer {
  @ApiProperty({ required: false })
  @Prop({ index: true, unique: true, sparse: true })
  customerCode?: string;

  @ApiProperty()
  @Prop({ required: true, index: true })
  name!: string;

  @ApiProperty({ required: false })
  @Prop({ index: true })
  phone?: string;

  @ApiProperty({ required: false })
  @Prop({ index: true })
  email?: string;

  @ApiProperty({
    required: false,
    enum: ['registered', 'unregistered'],
    description: 'GST registered customers carry a GSTIN; unregistered customers may carry Aadhaar/PAN KYC.',
  })
  @Prop({ enum: ['registered', 'unregistered'], index: true })
  customerType?: string;

  @ApiProperty({ required: false })
  @Prop()
  gstin?: string;

  @ApiProperty({ required: false, default: false, description: 'True when the GSTIN was confirmed by the GST lookup.' })
  @Prop({ default: false })
  gstinValidated?: boolean;

  @ApiProperty({ required: false })
  @Prop()
  gstinValidatedAt?: Date;

  @ApiProperty({ required: false, enum: ['aadhaar', 'pan'] })
  @Prop({ enum: ['aadhaar', 'pan'] })
  kycType?: string;

  @ApiProperty({ required: false, description: 'Aadhaar (12 digits) or PAN. Masked in list responses.' })
  @Prop()
  kycNumber?: string;

  @ApiProperty({ required: false })
  @Prop()
  addressLine1?: string;

  @ApiProperty({ required: false })
  @Prop()
  addressLine2?: string;

  @ApiProperty({ required: false })
  @Prop()
  city?: string;

  @ApiProperty({ required: false })
  @Prop()
  state?: string;

  @ApiProperty({ required: false })
  @Prop()
  pincode?: string;

  @ApiProperty({ required: false, default: true })
  @Prop({ default: true, index: true })
  isActive!: boolean;

  @ApiProperty({ required: false, default: false })
  @Prop({ default: false, index: true })
  isCreditCustomer!: boolean;
}

export const CustomerSchema = SchemaFactory.createForClass(Customer);

