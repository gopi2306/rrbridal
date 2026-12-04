import type { Gstr1SheetName } from './gstr1.sheets';

export type Gstr1Row = Record<string, string | number>;

export type Gstr1SheetData = {
  name: Gstr1SheetName;
  columns: readonly string[];
  rows: Gstr1Row[];
};

export type Gstr1WorkbookMeta = {
  from: string;
  to: string;
  gstin: string;
  storeId?: string;
  companyState?: string;
  generatedAt: string;
};

export type Gstr1Workbook = {
  meta: Gstr1WorkbookMeta;
  sheets: Record<Gstr1SheetName, Gstr1Row[]>;
};

export type Gstr1CompanyContext = {
  gstin: string;
  stateName: string;
  stateCode: string;
};
