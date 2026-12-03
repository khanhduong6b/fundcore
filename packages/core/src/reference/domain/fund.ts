import type { FundDto } from '@fundcore/contracts';

/**
 * Một công ty, nhiều "sổ" (book). Mọi dữ liệu nghiệp vụ mang chiều fundCode.
 * Không phải multi-tenant: chung hệ thống tài khoản gốc, chung người dùng.
 */
export const FUND_SEED: readonly FundDto[] = [
  {
    code: 'TCAM-QLDM',
    name: 'TCAM - Quản lý danh mục ủy thác',
    kind: 'discretionary',
    baseCurrency: 'VND',
    legacySource: 'BRAVO',
    active: true,
  },
  {
    code: 'TCIF',
    name: 'TCIF',
    kind: 'investment_company',
    baseCurrency: 'VND',
    legacySource: 'MISA',
    active: true,
  },
  {
    code: 'TCGF',
    name: 'TCGF - Quỹ mở',
    kind: 'open_ended_fund',
    baseCurrency: 'VND',
    legacySource: 'BRAVO',
    active: true,
  },
];
