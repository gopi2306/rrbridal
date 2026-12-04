import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { ADMIN_COOKIE, AccessService, cookieFrom } from './access.service';

export const ADMIN_SESSION = 'adminSession';

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(private readonly access: AccessService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request & { [ADMIN_SESSION]?: { email: string; role?: string; name?: string } }>();
    const session = await this.access.adminSession(cookieFrom(request, ADMIN_COOKIE));
    if (!session) throw new UnauthorizedException('Admin sign-in is required');
    request[ADMIN_SESSION] = session;
    return true;
  }
}
