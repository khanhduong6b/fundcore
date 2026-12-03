import { Money } from '@fundcore/kernel';
import type { LegacyCustomer } from '../../../integration';
import { type CustomerScope, inScope } from '../../domain/customer-scope';
import type { ReportParam, ReportRow } from '../../domain/report-model';

export const P_DATE: ReportParam = { key: 'date', label: 'Ngày', type: 'date', required: true, default: 'today' };
export const P_FROM: ReportParam = { key: 'fromDate', label: 'Từ ngày', type: 'date' };
export const P_TO: ReportParam = { key: 'toDate', label: 'Đến ngày', type: 'date', required: true, default: 'today' };
export const P_CUSTOMER: ReportParam = {
  key: 'customerCode',
  label: 'Mã khách hàng (để trống = tất cả)',
  type: 'text',
};

export function customerInScope(c: LegacyCustomer, scope: CustomerScope): boolean {
  return (
    scope.kind === 'all' ||
    inScope(scope, c.depositAccountCode) ||
    c.contracts.some((k) => inScope(scope, k.depositAccountCode))
  );
}

/** map client_id -> khách hàng (theo depositAccountCode của document và của từng HĐ) */
export function byAccount(customers: readonly LegacyCustomer[]): Map<string, LegacyCustomer> {
  const m = new Map<string, LegacyCustomer>();
  for (const c of customers) {
    for (const k of c.contracts)
      if (k.depositAccountCode && !m.has(k.depositAccountCode)) m.set(k.depositAccountCode, c);
    if (c.depositAccountCode) m.set(c.depositAccountCode, c);
  }
  return m;
}

export function sumRows(rows: readonly ReportRow[], keys: readonly string[], label: Record<string, string>): ReportRow {
  const out: Record<string, string> = { ...label };
  for (const k of keys) {
    out[k] = Money.sum(
      rows.filter((r) => r[k] !== null && r[k] !== undefined).map((r) => Money.of(String(r[k]))),
    ).toString();
  }
  return out;
}
