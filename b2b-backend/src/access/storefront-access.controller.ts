import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  AccessRequestDto,
  ExistingUserEmailOtpRequestDto,
  ExistingUserEmailOtpVerifyDto,
  ExistingUserPhoneLoginDto,
  PasswordSetDto,
  UnlockAccessDto,
} from './access.dto';
import { ACCESS_COOKIE, AccessService, cookieFrom } from './access.service';

@ApiTags('storefront-access')
@Controller('storefront/access')
export class StorefrontAccessController {
  constructor(private readonly access: AccessService) {}

  @Get('session')
  session(@Req() req: Request) {
    return this.access.publicSession(cookieFrom(req, ACCESS_COOKIE));
  }

  @Get('contact')
  contact() {
    return this.access.publicContact();
  }

  @Get('profile')
  profile(@Req() req: Request) {
    return this.access.profile(cookieFrom(req, ACCESS_COOKIE));
  }

  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.access.storefrontLogout(cookieFrom(req, ACCESS_COOKIE));
    // Expire the cookie explicitly — clearCookie alone can fail to match in some browsers.
    res.cookie(ACCESS_COOKIE, '', this.access.clearCookieOptions());
    res.clearCookie(ACCESS_COOKIE, this.access.clearCookieOptions());
    return { ok: true };
  }

  @Post('requests')
  submit(@Body() dto: AccessRequestDto, @Req() req: Request) {
    const forwarded = req.header('x-forwarded-for')?.split(',')[0]?.trim();
    return this.access.submitRequest(dto, forwarded || req.ip || '');
  }

  @Post('unlock')
  async unlock(@Body() dto: UnlockAccessDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.access.unlock(dto.token);
    res.cookie(ACCESS_COOKIE, result.sessionToken, this.access.cookieOptions(result.maxAgeMs));
    return {
      authenticated: true,
      ...result.session,
      pricesVisible: result.session.accessLevel === 'full',
    };
  }

  @Post('login/phone')
  async loginPhone(
    @Body() dto: ExistingUserPhoneLoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.access.loginWithPhone(dto.phone, dto.password);
    if ('sessionToken' in result) {
      res.cookie(ACCESS_COOKIE, result.sessionToken, this.access.cookieOptions(result.maxAgeMs));
      return {
        authenticated: true,
        needsPasswordSetup: false,
        ...result.session,
        pricesVisible: result.session.accessLevel === 'full',
      };
    }
    return result;
  }

  @Post('login/email/otp')
  requestOtp(@Body() dto: ExistingUserEmailOtpRequestDto, @Req() req: Request) {
    const forwarded = req.header('x-forwarded-for')?.split(',')[0]?.trim();
    return this.access.requestEmailOtp(dto.email, forwarded || req.ip || '');
  }

  @Post('login/email/verify')
  async verifyOtp(
    @Body() dto: ExistingUserEmailOtpVerifyDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.access.verifyEmailOtp(dto.email, dto.code);
    res.cookie(ACCESS_COOKIE, result.sessionToken, this.access.cookieOptions(result.maxAgeMs));
    return {
      authenticated: true,
      needsPassword: result.needsPassword,
      ...result.session,
      pricesVisible: result.session.accessLevel === 'full',
    };
  }

  @Post('password')
  async setPassword(
    @Body() dto: PasswordSetDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (dto.token) {
      const result = await this.access.setPasswordFromToken(dto.token, dto.password);
      res.cookie(ACCESS_COOKIE, result.sessionToken, this.access.cookieOptions(result.maxAgeMs));
      return {
        authenticated: true,
        ...result.session,
        pricesVisible: result.session.accessLevel === 'full',
      };
    }
    const result = await this.access.setPasswordForSession(cookieFrom(req, ACCESS_COOKIE), dto.password);
    return {
      authenticated: true,
      ...result.session,
      pricesVisible: result.session.accessLevel === 'full',
    };
  }
}
