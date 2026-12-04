import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, SortOrder, UpdateQuery } from 'mongoose';
import { presentCustomer, resolveCompliance } from './customer-compliance.util';
import { CustomerCodeGenerator } from './customer-code.generator';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { FilterCustomerDto } from './dto/filter-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { Customer, CustomerDocument } from './schemas/customer.schema';

const FILTER_SORT_FIELDS = new Set([
  'name',
  'phone',
  'email',
  'customerCode',
  'city',
  'state',
  'createdAt',
  'updatedAt',
]);

@Injectable()
export class CustomersService {
  constructor(
    @InjectModel(Customer.name) private readonly customerModel: Model<CustomerDocument>,
    private readonly customerCodeGenerator: CustomerCodeGenerator,
  ) {}

  async create(dto: CreateCustomerDto) {
    return (await this.createOrUpsert(dto)).customer;
  }

  async findByCustomerCode(code: string) {
    const trimmed = code?.trim();
    if (!trimmed) return null;
    return await this.customerModel.findOne({ customerCode: trimmed }).lean();
  }

  async findByPhone(phone: string) {
    const trimmed = phone?.trim();
    if (!trimmed) return null;
    const docs = await this.customerModel.find({ phone: trimmed }).limit(2).lean();
    if (docs.length === 0) return null;
    if (docs.length > 1) {
      throw new Error(`Multiple customers match phone "${trimmed}"`);
    }
    return docs[0];
  }

  /** Create or update for import: customerCode first, then phone, else create. */
  async upsertForImport(dto: CreateCustomerDto): Promise<{ created: boolean; customer: unknown }> {
    const code = dto.customerCode?.trim();
    if (code) {
      const existing = await this.findByCustomerCode(code);
      if (existing) {
        const { customerCode: _code, ...rest } = dto;
        const customer = await this.update(String(existing._id), { ...rest, customerCode: code });
        return { created: false, customer };
      }
    }

    const phone = dto.phone?.trim();
    if (phone) {
      const existing = await this.findByPhone(phone);
      if (existing) {
        const customer = await this.update(String(existing._id), dto);
        return { created: false, customer };
      }
    }

    const customer = await this.create(dto);
    return { created: true, customer };
  }

  async findExistingForImport(dto: CreateCustomerDto) {
    const code = dto.customerCode?.trim();
    if (code) {
      const byCode = await this.findByCustomerCode(code);
      if (byCode) return byCode;
    }
    const phone = dto.phone?.trim();
    if (phone) return await this.findByPhone(phone);
    return null;
  }

  /** Full record (KYC number unmasked) for the customer detail / edit screen. */
  async findById(id: string) {
    const doc = await this.customerModel.findById(id).lean();
    if (!doc) throw new NotFoundException('Customer not found');
    return presentCustomer(doc, { maskKyc: false });
  }

  async update(id: string, dto: UpdateCustomerDto) {
    const existing = await this.customerModel.findById(id).lean();
    if (!existing) throw new NotFoundException('Customer not found');

    const { customerType, gstin, gstinValidated, kycType, kycNumber, ...rest } = dto;
    const compliance = resolveCompliance(
      { customerType, gstin, gstinValidated, kycType, kycNumber },
      existing,
    );

    const update: UpdateQuery<CustomerDocument> = { $set: { ...rest, ...compliance.set } };
    if (compliance.unset.length > 0) {
      update.$unset = Object.fromEntries(compliance.unset.map((key) => [key, ''])) as Record<string, ''>;
    }

    const doc = await this.customerModel.findByIdAndUpdate(id, update, { new: true }).lean();
    if (!doc) throw new NotFoundException('Customer not found');
    return presentCustomer(doc, { maskKyc: false });
  }

  async list(params: { search?: string; phone?: string }) {
    const filter: FilterQuery<CustomerDocument> = {};
    if (params.phone) filter.phone = params.phone;
    if (params.search) {
      filter.$or = [
        { name: { $regex: params.search, $options: 'i' } },
        { phone: { $regex: params.search, $options: 'i' } },
        { email: { $regex: params.search, $options: 'i' } },
        { customerCode: { $regex: params.search, $options: 'i' } },
      ];
    }
    const docs = await this.customerModel.find(filter).sort({ updatedAt: -1 }).limit(200).lean();
    return docs.map((d) => presentCustomer(d, { maskKyc: true }));
  }

  async filter(dto: FilterCustomerDto) {
    const filter: FilterQuery<CustomerDocument> = {};

    const exactMatchFields = [
      'customerCode',
      'name',
      'phone',
      'email',
      'gstin',
      'city',
      'state',
      'pincode',
    ] as const;

    for (const field of exactMatchFields) {
      if (dto[field] !== undefined && dto[field] !== null && dto[field] !== '') {
        filter[field] = dto[field];
      }
    }

    if (dto.isActive !== undefined && dto.isActive !== null) {
      filter.isActive = dto.isActive;
    }

    if (dto.search) {
      filter.$or = [
        { name: { $regex: dto.search, $options: 'i' } },
        { phone: { $regex: dto.search, $options: 'i' } },
        { email: { $regex: dto.search, $options: 'i' } },
        { customerCode: { $regex: dto.search, $options: 'i' } },
        { gstin: { $regex: dto.search, $options: 'i' } },
      ];
    }

    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortBy = FILTER_SORT_FIELDS.has(dto.sortBy ?? '') ? dto.sortBy! : 'updatedAt';
    const sortOrder: SortOrder = dto.sortOrder === 'asc' ? 1 : -1;

    const [data, total] = await Promise.all([
      this.customerModel
        .find(filter)
        .sort({ [sortBy]: sortOrder })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.customerModel.countDocuments(filter),
    ]);

    return {
      data: data.map((d) => presentCustomer(d, { maskKyc: true })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  private async createOrUpsert(dto: CreateCustomerDto): Promise<{ created: boolean; customer: unknown }> {
    let normalized = this.normalizeDto(dto);
    const phone = normalized.phone;

    if (phone) {
      const existingByPhone = await this.findByPhone(phone);
      if (existingByPhone) {
        const customer = await this.update(String(existingByPhone._id), normalized);
        return { created: false, customer };
      }
    }

    let customerCode = normalized.customerCode;
    if (customerCode) {
      const existingByCode = await this.findByCustomerCode(customerCode);
      if (existingByCode) {
        if (this.phonesMatch(phone, existingByCode.phone)) {
          const customer = await this.update(String(existingByCode._id), normalized);
          return { created: false, customer };
        }
        customerCode = undefined;
      }
    }

    const resolvedCode = customerCode ?? (await this.customerCodeGenerator.allocateNextAsync());
    const { customerType, gstin, gstinValidated, kycType, kycNumber, ...baseFields } = normalized;
    const compliance = resolveCompliance({ customerType, gstin, gstinValidated, kycType, kycNumber });
    normalized = { ...baseFields, ...compliance.set } as CreateCustomerDto;

    try {
      const customer = await this.customerModel.create({
        ...normalized,
        customerCode: resolvedCode,
        isActive: normalized.isActive ?? true,
      });
      return { created: true, customer };
    } catch (err: unknown) {
      if (!this.isDuplicateKey(err)) throw err;
      const freshCode = await this.customerCodeGenerator.allocateNextAsync();
      const customer = await this.customerModel.create({
        ...normalized,
        customerCode: freshCode,
        isActive: normalized.isActive ?? true,
      });
      return { created: true, customer };
    }
  }

  private normalizeDto(dto: CreateCustomerDto): CreateCustomerDto {
    const trim = (v?: string) => {
      const t = v?.trim();
      return t ? t : undefined;
    };

    const normalized: CreateCustomerDto = {
      name: dto.name.trim(),
    };

    if (dto.isActive !== undefined) normalized.isActive = dto.isActive;

    const customerCode = trim(dto.customerCode);
    if (customerCode) normalized.customerCode = customerCode;

    const phone = trim(dto.phone);
    if (phone) normalized.phone = phone;

    const email = trim(dto.email);
    if (email) normalized.email = email;

    const gstin = trim(dto.gstin);
    if (gstin) normalized.gstin = gstin;

    // Compliance fields pass through untouched; resolveCompliance() validates them with the
    // existing record (update) or from scratch (create).
    if (dto.customerType !== undefined) normalized.customerType = dto.customerType;
    if (dto.gstinValidated !== undefined) normalized.gstinValidated = dto.gstinValidated;
    if (dto.kycType !== undefined) normalized.kycType = dto.kycType;
    if (dto.kycNumber !== undefined) normalized.kycNumber = dto.kycNumber;

    const addressLine1 = trim(dto.addressLine1);
    if (addressLine1) normalized.addressLine1 = addressLine1;

    const addressLine2 = trim(dto.addressLine2);
    if (addressLine2) normalized.addressLine2 = addressLine2;

    const city = trim(dto.city);
    if (city) normalized.city = city;

    const state = trim(dto.state);
    if (state) normalized.state = state;

    const pincode = trim(dto.pincode);
    if (pincode) normalized.pincode = pincode;

    return normalized;
  }

  private phonesMatch(left?: string, right?: string): boolean {
    if (!left || !right) return true;
    return left.trim() === right.trim();
  }

  private isDuplicateKey(err: unknown): boolean {
    return !!(
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: number }).code === 11000
    );
  }
}
