import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsMongoId,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

export class ValidateGstBulkDto {
  @ApiProperty({
    required: false,
    type: [String],
    description: 'Limit validation to these customer ids. Omit to process all pending registered customers.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsMongoId({ each: true })
  customerIds?: string[];

  @ApiProperty({
    required: false,
    default: 25,
    minimum: 1,
    maximum: 25,
    description: 'Customers processed per call (each GSTIN is one external lookup).',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(25)
  @IsOptional()
  limit?: number;
}
