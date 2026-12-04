import { Controller, Get, Header, Param, Put, Post, Body, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AdminSessionGuard } from '../access/admin-session.guard';
import { StorefrontService } from '../storefront/storefront.service';
import { UpdateSiteContentDto } from './content.dto';
import { ContentService } from './content.service';

@ApiTags('storefront-content')
@Controller('storefront')
export class StorefrontContentController {
  constructor(private readonly content: ContentService) {}

  @Get('content')
  get() {
    return this.content.publicContent();
  }
}

@ApiTags('content-media')
@Controller('content')
export class ContentMediaController {
  constructor(private readonly content: ContentService) {}

  @Get('media/:filename')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  media(@Param('filename') filename: string, @Res() res: Response) {
    return res.sendFile(this.content.mediaPath(filename), (error) => {
      if (error && !res.headersSent) {
        res.status(404).json({ message: 'Image not found' });
      }
    });
  }
}

@ApiTags('admin')
@Controller('admin')
export class AdminContentController {
  constructor(
    private readonly content: ContentService,
    private readonly storefront: StorefrontService,
  ) {}

  @Get('content')
  @UseGuards(AdminSessionGuard)
  get() {
    return this.content.publicContent();
  }

  @Get('content/category-options')
  @UseGuards(AdminSessionGuard)
  categoryOptions() {
    return this.storefront.categories();
  }

  @Put('content')
  @UseGuards(AdminSessionGuard)
  save(@Body() dto: UpdateSiteContentDto) {
    return this.content.save(dto);
  }

  @Post('content/upload')
  @UseGuards(AdminSessionGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 8 * 1024 * 1024 },
    }),
  )
  upload(
    @UploadedFile()
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ) {
    return this.content.saveUpload(file);
  }
}
