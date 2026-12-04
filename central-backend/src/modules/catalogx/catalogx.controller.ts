import { Controller, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CatalogxService } from './catalogx.service';

/**
 * Same-origin CatalogX API used by the admin app.
 * POST /api/catalogx/agent-generate
 * POST /api/catalogx/remove-bg
 * POST /api/catalogx/public/remove-bg
 * POST /api/catalogx/try-on
 */
@ApiTags('catalogx')
@Controller('catalogx')
export class CatalogxController {
  constructor(private readonly catalogx: CatalogxService) {}

  @Post('agent-generate')
  agentGenerate(@Req() req: Request, @Res() res: Response): void {
    this.catalogx.forwardJson(req, res, '/agent-generate');
  }

  @Post('remove-bg')
  removeBackground(@Req() req: Request, @Res() res: Response): void {
    this.catalogx.forwardJson(req, res, '/remove-bg');
  }

  @Post('public/remove-bg')
  publicRemoveBackground(@Req() req: Request, @Res() res: Response): void {
    this.catalogx.forwardJson(req, res, '/public/remove-bg');
  }

  @Post('try-on')
  tryOn(@Req() req: Request, @Res() res: Response): void {
    this.catalogx.forwardRaw(req, res, '/try-on');
  }
}
