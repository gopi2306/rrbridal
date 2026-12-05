import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import {
  AdminLoginDto,
  AdminCatalogueQueryDto,
  ApproveAccessDto,
  BundleExportQueryDto,
  BulkUpdateBundlePiecesDto,
  CatalogueDatabaseKeyDto,
  CreateStaffDto,
  ResetStaffPasswordDto,
  ToggleB2bDto,
  UpdateBundlePiecesDto,
  QuotationReplyDto,
  UpdateEnquiryStatusDto,
  UpdateSettingsDto,
} from './access.dto';
import { ADMIN_COOKIE, AccessService, cookieFrom } from './access.service';
import { AdminSessionGuard } from './admin-session.guard';
import { AdminCatalogueService } from './admin-catalogue.service';
import { QuotationService } from '../quotation/quotation.service';
@ApiTags('admin')
@Controller('admin')
export class AdminPortalController {
  constructor(
    private readonly access: AccessService,
    private readonly catalogue: AdminCatalogueService,
    private readonly registry: ConnectionRegistryService,
    private readonly quotations: QuotationService,
  ) {}

  @Post('login')
  async login(@Body() dto: AdminLoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.access.adminLogin(dto.email, dto.password);
    res.cookie(ADMIN_COOKIE, result.token, this.access.cookieOptions(result.maxAgeMs));
    return { email: result.email };
  }

  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.access.adminLogout(cookieFrom(req, ADMIN_COOKIE));
    res.clearCookie(ADMIN_COOKIE, this.access.clearCookieOptions());
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AdminSessionGuard)
  me(@Req() req: Request & { adminSession?: { email: string; role?: string; name?: string } }) {
    return req.adminSession;
  }

  @Get('settings')
  @UseGuards(AdminSessionGuard)
  settings() {
    return this.access.getSettings();
  }

  @Patch('settings')
  @UseGuards(AdminSessionGuard)
  updateSettings(@Body() dto: UpdateSettingsDto) {
    return this.access.updateSettings({
      sessionDays: dto.sessionDays,
      phone: dto.phone,
      whatsapp: dto.whatsapp,
      whatsappNumbers: dto.whatsappNumbers?.map((item, index) => ({
        id: item.id || `wa-${index + 1}`,
        label: item.label,
        number: item.number,
        enabled: item.enabled !== false,
      })),
      bankDetails: dto.bankDetails,
      invoiceProfile: dto.invoiceProfile,
      quotationNotifyEmail: dto.quotationNotifyEmail,
      quotationsEnabled: dto.quotationsEnabled,
      minOrderAmount: dto.minOrderAmount,
      quotationCtaNote: dto.quotationCtaNote,
    });
  }

  @Get('access-requests')
  @UseGuards(AdminSessionGuard)
  requests(@Query('status') status?: string) {
    return this.access.listRequests(status);
  }

  @Post('access-requests/:id/approve')
  @UseGuards(AdminSessionGuard)
  approve(@Param('id') id: string, @Body() dto: ApproveAccessDto) {
    return this.access.approve(id, dto.accessLevel);
  }

  @Post('access-requests/:id/reject')
  @UseGuards(AdminSessionGuard)
  reject(@Param('id') id: string) {
    return this.access.reject(id);
  }

  @Post('access-requests/:id/revoke')
  @UseGuards(AdminSessionGuard)
  revoke(@Param('id') id: string) {
    return this.access.revoke(id);
  }

  @Post('access-requests/:id/unblock')
  @UseGuards(AdminSessionGuard)
  unblock(@Param('id') id: string) {
    return this.access.unblock(id);
  }

  @Post('access-requests/:id/resend')
  @UseGuards(AdminSessionGuard)
  resend(@Param('id') id: string) {
    return this.access.resend(id);
  }

  @Get('databases')
  @UseGuards(AdminSessionGuard)
  databases() {
    return this.registry.list();
  }

  @Get('catalogue')
  @UseGuards(AdminSessionGuard)
  catalogueList(@Query() query: AdminCatalogueQueryDto) {
    return this.catalogue.list(query);
  }

  @Get('catalogue/bundle-export')
  @UseGuards(AdminSessionGuard)
  bundleExport(@Query() query: BundleExportQueryDto) {
    return this.catalogue.listBundleExport(query.databaseKey);
  }

  @Patch('catalogue/bundle-all')
  @UseGuards(AdminSessionGuard)
  updateAllBundles(@Body() dto: UpdateBundlePiecesDto) {
    return this.catalogue.updateAllBundlePieces(dto);
  }

  @Post('catalogue/bundle-bulk')
  @UseGuards(AdminSessionGuard)
  bulkUpdateBundles(@Body() dto: BulkUpdateBundlePiecesDto) {
    return this.catalogue.bulkUpdateBundlePieces(dto);
  }

  @Get('catalogue/missing-images')
  @UseGuards(AdminSessionGuard)
  missingImages(@Query() query: CatalogueDatabaseKeyDto) {
    return this.catalogue.publishedWithoutImageSummary(query.databaseKey);
  }

  @Post('catalogue/unpublish-missing-images')
  @UseGuards(AdminSessionGuard)
  unpublishMissingImages(@Body() dto: CatalogueDatabaseKeyDto) {
    return this.catalogue.unpublishPublishedWithoutImage(dto);
  }

  @Patch('catalogue/:id')
  @UseGuards(AdminSessionGuard)
  toggle(@Param('id') id: string, @Body() dto: ToggleB2bDto) {
    return this.catalogue.toggleB2b(id, dto);
  }

  @Patch('catalogue/:id/bundle')
  @UseGuards(AdminSessionGuard)
  updateBundle(@Param('id') id: string, @Body() dto: UpdateBundlePiecesDto) {
    return this.catalogue.updateBundlePieces(id, dto);
  }

  @Get('enquiries')
  @UseGuards(AdminSessionGuard)
  enquiries() {
    return this.access.listEnquiryLogs();
  }

  @Patch('enquiries/:id')
  @UseGuards(AdminSessionGuard)
  updateEnquiry(@Param('id') id: string, @Body() dto: UpdateEnquiryStatusDto) {
    return this.access.updateEnquiryStatus(id, dto.status, dto.adminNote);
  }

  @Get('quotations')
  @UseGuards(AdminSessionGuard)
  listQuotations() {
    return this.quotations.list();
  }

  @Get('quotations/:id')
  @UseGuards(AdminSessionGuard)
  getQuotation(@Param('id') id: string) {
    return this.quotations.getById(id);
  }

  @Get('quotations/:id/pdf')
  @UseGuards(AdminSessionGuard)
  async quotationPdf(@Param('id') id: string, @Res() res: Response) {
    const file = await this.quotations.getPdf(id);
    return res.download(file.path, `${file.quoteNo}.pdf`);
  }

  @Post('quotations/:id/reply')
  @UseGuards(AdminSessionGuard)
  replyQuotation(@Param('id') id: string, @Body() dto: QuotationReplyDto) {
    return this.quotations.reply(id, dto);
  }

  @Get('staff')
  @UseGuards(AdminSessionGuard)
  listStaff() {
    return this.access.listStaff();
  }

  @Post('staff')
  @UseGuards(AdminSessionGuard)
  createStaff(@Body() dto: CreateStaffDto) {
    return this.access.createStaff(dto);
  }

  @Patch('staff/:id/password')
  @UseGuards(AdminSessionGuard)
  resetStaffPassword(@Param('id') id: string, @Body() dto: ResetStaffPasswordDto) {
    return this.access.resetStaffPassword(id, dto.password);
  }

  @Delete('staff/:id')
  @UseGuards(AdminSessionGuard)
  deleteStaff(@Param('id') id: string) {
    return this.access.deleteStaff(id);
  }
}
