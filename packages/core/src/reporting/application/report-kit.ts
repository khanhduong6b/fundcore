import type { FundCode } from '@fundcore/contracts';
import { BusinessDate, type Decimal, type Money, ROUNDING } from '@fundcore/kernel';
import {
  type ReportColumn,
  type ReportDefinition,
  ReportParamError,
  type ReportParams,
  type ReportResult,
  type ReportTable,
} from '../domain/report-model';

/** Nhận 'YYYY-MM-DD', 'DD/MM/YYYY' hoặc 'YYYYMMDD' */
export function parseDate(v: string | undefined, label: string, fallback?: BusinessDate): BusinessDate {
  const s = (v ?? '').trim();
  if (!s) {
    if (fallback) return fallback;
    throw new ReportParamError(`Thiếu tham số ${label}`);
  }
  try {
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return BusinessDate.parse(s);
    if (/^\d{8}$/.test(s)) return BusinessDate.fromDateInt(Number(s));
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    if (m) return BusinessDate.parse(`${m[3]}-${m[2]?.padStart(2, '0')}-${m[1]?.padStart(2, '0')}`);
  } catch {
    // rơi xuống lỗi chung
  }
  throw new ReportParamError(`${label} không hợp lệ: '${s}' (dùng YYYY-MM-DD hoặc DD/MM/YYYY)`);
}

export function optionalText(params: ReportParams, key: string): string | undefined {
  const v = params[key]?.trim();
  return v ? v : undefined;
}

export function parseIntParam(v: string | undefined, def: number, min: number, max: number): number {
  const n = Number.parseInt(v ?? '', 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

/** Tiền giữ 6 số lẻ trong dữ liệu (hiển thị làm tròn VND) */
export const m6 = (m: Money): string => m.round(ROUNDING.FEE_ACCRUAL).toString();
export const d10 = (d: Decimal): string => d.toDecimalPlaces(10).toFixed();
export const isoOfInt = (dateInt: number | null | undefined): string | null =>
  dateInt ? BusinessDate.fromDateInt(dateInt).iso : null;

export function col(key: string, label: string, type: ReportColumn['type'] = 'text', scale?: number): ReportColumn {
  return scale === undefined ? { key, label, type } : { key, label, type, scale };
}

export function result(
  def: ReportDefinition,
  params: Record<string, string>,
  tables: ReportTable[],
  extra: {
    subtitle?: string;
    notes?: string[];
    warnings?: string[];
    fund?: FundCode;
    meta?: Record<string, string>;
  } = {},
): ReportResult {
  return {
    reportId: def.id,
    code: def.code,
    fund: extra.fund ?? def.fund,
    title: def.title,
    ...(extra.subtitle ? { subtitle: extra.subtitle } : {}),
    params,
    generatedAt: new Date().toISOString(),
    tables,
    notes: extra.notes ?? [],
    warnings: extra.warnings ?? [],
    ...(extra.meta ? { meta: extra.meta } : {}),
  };
}
