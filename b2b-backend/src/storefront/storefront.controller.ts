import { Body, Controller, Get, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import { AccessService } from '../access/access.service';
import { STOREFRONT_SESSION, StorefrontAccessGuard } from '../access/storefront-access.guard';
import type { StorefrontSession } from '../access/access.types';
import { StorefrontCatalogQueryDto, StorefrontEnquiryDto, StorefrontWhatsAppEnquiryDto } from './storefront.dto';
import { StorefrontService } from './storefront.service';

@ApiTags('storefront')
@Controller('storefront')
@UseGuards(StorefrontAccessGuard)
export class StorefrontController {
  constructor(
    private readonly service: StorefrontService,
    private readonly access: AccessService,
  ) {}

  @Get('products')
  @ApiOperation({ summary: 'List active B2B product offers across all configured businesses' })
  async products(@Query() query: StorefrontCatalogQueryDto, @Req() req: AccessRequest) {
    const session = req[STOREFRONT_SESSION]!;
    const safeQuery =
      session.accessLevel === 'catalogue'
        ? { ...query, minPrice: undefined, maxPrice: undefined, sort: query.sort?.startsWith('price') ? 'featured' as const : query.sort }
        : query;
    const result = await this.service.catalog(safeQuery);
    return { ...result, data: this.access.hidePrices(result.data, session.accessLevel), pricesVisible: session.accessLevel === 'full' };
  }

  @Get('categories')
  categories() {
    return this.service.categories();
  }

  @Get('products/:databaseKey/:productIdOrSku')
  async product(
    @Param('databaseKey') databaseKey: string,
    @Param('productIdOrSku') productIdOrSku: string,
    @Req() req: AccessRequest,
  ) {
    const session = req[STOREFRONT_SESSION]!;
    const offer = await this.service.detail(databaseKey, productIdOrSku);
    const [hidden] = this.access.hidePrices([offer], session.accessLevel);
    return { ...hidden, pricesVisible: session.accessLevel === 'full' };
  }

  @Post('enquiries')
  @ApiOperation({ summary: 'Split and record a retailer enquiry in each product source database' })
  async enquiry(@Body() dto: StorefrontEnquiryDto, @Req() req: AccessRequest) {
    const session = req[STOREFRONT_SESSION]!;
    const result = await this.service.submitEnquiry(dto);
    await this.access.logEnquiry({
      channel: 'cart',
      requestId: result.requestId,
      email: session.email,
      accessLevel: session.accessLevel,
      retailer: dto.retailer,
      note: dto.note,
      lines: result.lines,
      results: result.results,
      errors: result.errors,
      quotation: result.quotation,
    });
    return result;
  }

  @Post('enquiries/quotation')
  @ApiOperation({ summary: 'Create a quotation request (no customer PDF until admin replies)' })
  async quotation(@Body() dto: StorefrontEnquiryDto, @Req() req: AccessRequest) {
    const session = req[STOREFRONT_SESSION]!;
    const quotation = await this.service.createQuotationRequest(dto);
    await this.access.logEnquiry({
      channel: 'quotation-request',
      requestId: quotation?.quoteNo || randomUUID(),
      email: session.email,
      accessLevel: session.accessLevel,
      retailer: dto.retailer,
      note: dto.note,
      lines: dto.lines,
      quotation,
    });
    return { quotation };
  }

  @Get('quotations/mine')
  @ApiOperation({ summary: 'List quotation requests for the signed-in retailer' })
  myQuotations(@Req() req: AccessRequest) {
    const session = req[STOREFRONT_SESSION]!;
    return this.service.myQuotations(session.email, session.phone);
  }

  @Get('quotations/:id/pdf')
  @ApiOperation({ summary: 'Download a generated quotation PDF' })
  async quotationPdf(@Param('id') id: string, @Res() res: Response) {
    const file = await this.service.quotationPdf(id);
    return res.download(file.path, `${file.quoteNo}.pdf`);
  }

  @Post('enquiries/whatsapp')
  @ApiOperation({ summary: 'Log a WhatsApp enquiry click for the admin activity feed' })
  async whatsappEnquiry(@Body() dto: StorefrontWhatsAppEnquiryDto, @Req() req: AccessRequest) {
    const session = req[STOREFRONT_SESSION]!;
    let databaseLabel = dto.databaseKey;
    if (dto.databaseKey) {
      try {
        databaseLabel = this.service.sourceLabel(dto.databaseKey);
      } catch {
        databaseLabel = dto.databaseKey;
      }
    }
    await this.access.logEnquiry({
      channel: 'whatsapp',
      requestId: randomUUID(),
      email: session.email,
      accessLevel: session.accessLevel,
      source: dto.source,
      databaseKey: dto.databaseKey,
      databaseLabel,
      productId: dto.productId,
      productName: dto.productName,
      note: dto.note,
      results: dto.databaseKey
        ? [{ databaseKey: dto.databaseKey, databaseLabel: databaseLabel ?? dto.databaseKey, enquiryId: 'whatsapp', created: false }]
        : [],
    });
    return { ok: true };
  }
}

type AccessRequest = Request & { [STOREFRONT_SESSION]?: StorefrontSession };
