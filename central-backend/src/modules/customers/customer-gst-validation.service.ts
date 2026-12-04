import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { GstLookupService } from '../gst-lookup/gst-lookup.service';
import { runGstValidationBatch } from './customer-gst-validation.util';
import { ValidateGstBulkDto } from './dto/validate-gst-bulk.dto';
import { Customer, CustomerDocument } from './schemas/customer.schema';

const DEFAULT_LIMIT = 25;
const LOOKUP_DELAY_MS = 150;

@Injectable()
export class CustomerGstValidationService {
  constructor(
    @InjectModel(Customer.name) private readonly customerModel: Model<CustomerDocument>,
    private readonly gstLookup: GstLookupService,
  ) {}

  /**
   * Validates GSTINs of registered customers that are not yet validated.
   * Only `gstinValidated` changes; `customerType` is never modified, so customers whose
   * GSTIN fails validation stay registered and remain pending.
   */
  async validateBulk(dto: ValidateGstBulkDto) {
    const filter: FilterQuery<CustomerDocument> = {
      gstin: { $exists: true, $nin: [null, ''] },
      gstinValidated: { $ne: true },
      customerType: { $ne: 'unregistered' },
    };
    if (dto.customerIds?.length) filter._id = { $in: dto.customerIds };

    const [pendingTotal, docs] = await Promise.all([
      this.customerModel.countDocuments(filter),
      this.customerModel
        .find(filter)
        .sort({ updatedAt: -1 })
        .limit(dto.limit ?? DEFAULT_LIMIT)
        .select('customerCode name gstin')
        .lean(),
    ]);

    const results = await runGstValidationBatch(
      docs.map((d) => ({
        _id: d._id,
        customerCode: d.customerCode,
        name: d.name,
        gstin: d.gstin,
      })),
      (gstin) => this.gstLookup.lookup(gstin),
      { delayMs: LOOKUP_DELAY_MS },
    );

    const validatedIds = results.filter((r) => r.outcome === 'validated').map((r) => r.customerId);
    if (validatedIds.length > 0) {
      await this.customerModel.updateMany(
        { _id: { $in: validatedIds }, gstinValidated: { $ne: true } },
        { $set: { gstinValidated: true, gstinValidatedAt: new Date() } },
      );
    }

    const count = (outcome: string) => results.filter((r) => r.outcome === outcome).length;
    return {
      pendingBefore: pendingTotal,
      processed: results.length,
      validated: validatedIds.length,
      notActive: count('not_active'),
      lookupFailed: count('lookup_failed'),
      pendingAfter: pendingTotal - validatedIds.length,
      results,
    };
  }
}
