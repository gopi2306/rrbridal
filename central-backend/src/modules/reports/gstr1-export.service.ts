import { Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { Gstr1QueryDto } from './dto/gstr1-query.dto';
import { buildGstr1ExcelAoa } from './gstr1.classify.util';
import { GSTR1_COLUMNS, GSTR1_SHEET_NAMES } from './gstr1.sheets';
import { Gstr1Service } from './gstr1.service';
import type { Gstr1Workbook } from './gstr1.types';

@Injectable()
export class Gstr1ExportService {
  constructor(private readonly gstr1: Gstr1Service) {}

  async buildJsonDownload(query: Gstr1QueryDto): Promise<{
    buffer: Buffer;
    contentType: string;
    filename: string;
  }> {
    const workbook = await this.gstr1.buildWorkbook(query);
    const json = JSON.stringify(this.toJsonPayload(workbook), null, 2);
    return {
      buffer: Buffer.from(json, 'utf8'),
      contentType: 'application/json',
      filename: this.filename(workbook, 'json'),
    };
  }

  async buildExcelDownload(query: Gstr1QueryDto): Promise<{
    buffer: Buffer;
    contentType: string;
    filename: string;
  }> {
    const workbook = await this.gstr1.buildWorkbook(query);
    const buffer = this.toExcelBuffer(workbook);
    return {
      buffer,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: this.filename(workbook, 'xlsx'),
    };
  }

  toJsonPayload(workbook: Gstr1Workbook) {
    const sheets: Record<string, unknown[]> = {};
    for (const name of GSTR1_SHEET_NAMES) {
      sheets[name] = workbook.sheets[name] ?? [];
    }
    return { meta: workbook.meta, sheets };
  }

  toExcelBuffer(workbook: Gstr1Workbook): Buffer {
    const xlsxBook = XLSX.utils.book_new();
    const meta = {
      gstin: workbook.meta.gstin,
      from: workbook.meta.from,
      to: workbook.meta.to,
    };
    for (const name of GSTR1_SHEET_NAMES) {
      const rows = workbook.sheets[name] ?? [];
      const aoa = buildGstr1ExcelAoa(name, rows, meta);
      // Ensure header row exists even when empty
      if (aoa.length < 4) {
        aoa.length = 0;
        aoa.push(
          [`GSTR-1 ${name}`],
          [`GSTIN: ${meta.gstin}`, `Period: ${meta.from} to ${meta.to}`],
          [],
          [...GSTR1_COLUMNS[name]],
        );
      }
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      XLSX.utils.book_append_sheet(xlsxBook, ws, name.slice(0, 31));
    }
    return Buffer.from(XLSX.write(xlsxBook, { type: 'buffer', bookType: 'xlsx' }));
  }

  private filename(workbook: Gstr1Workbook, ext: 'json' | 'xlsx'): string {
    const gstin = (workbook.meta.gstin || 'UNKNOWN').replace(/[^a-zA-Z0-9]/g, '');
    return `GSTR-1_${gstin}_${workbook.meta.from}_${workbook.meta.to}.${ext}`;
  }
}
