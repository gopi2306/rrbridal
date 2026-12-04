import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ACCESS_COOKIE, AccessService, cookieFrom } from './access.service';
import type { StorefrontSession } from './access.types';

export const STOREFRONT_SESSION = 'storefrontSession';

@Injectable()
export class StorefrontAccessGuard implements CanActivate {
  constructor(private readonly access: AccessService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request & { [STOREFRONT_SESSION]?: StorefrontSession }>();
    request[STOREFRONT_SESSION] = await this.access.requireStorefrontSession(cookieFrom(request, ACCESS_COOKIE));
    return true;
  }
}
