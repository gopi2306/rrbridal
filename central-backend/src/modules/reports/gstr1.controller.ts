import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Gstr1QueryDto } from './dto/gstr1-query.dto';
import { Gstr1ExportService } from './gstr1-export.service';

@ApiTags('reports')
@Controller('reports/gstr1')
export class Gstr1Controller {
  constructor(private readonly exportService: Gstr1ExportService) {}

  @Get('json')
  @ApiOkResponse({ description: 'GSTR-1 workbook as JSON file download' })
  @ApiProduces('application/json')
  async downloadJson(@Query() query: Gstr1QueryDto, @Res() res: Response) {
    const result = await this.exportService.buildJsonDownload(query);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(result.buffer);
  }

  @Get('excel')
  @ApiOkResponse({ description: 'GSTR-1 offline-tool workbook (.xlsx) download' })
  @ApiProduces('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  async downloadExcel(@Query() query: Gstr1QueryDto, @Res() res: Response) {
    const result = await this.exportService.buildExcelDownload(query);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(result.buffer);
  }
}
