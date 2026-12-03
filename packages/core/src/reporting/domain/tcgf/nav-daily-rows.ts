import { Decimal } from '@fundcore/kernel';
import type { BravoRow } from '../../../integration';

const Z = new Decimal(0);
const n = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

type Source =
  | { type: 'debitSum'; accounts: string[] }
  | { type: 'creditNegativeSum'; accounts: string[] }
  | { type: 'balanceNet'; account: string }
  | { type: 'proTradeMarketValue' }
  | { type: 'payableInvestorBuy' }
  | { type: 'payableInvestorSell' }
  | { type: 'dlppOutstandingQuantity' }
  | { account: string; balanceField?: string; multiplier?: number };

interface RowDef {
  key: string;
  label: string;
  level: number;
  type?: string;
  italic?: boolean;
  ratioToNav?: boolean;
  ratio?: string;
  fractionDigits?: number;
  children?: string[];
  source?: Source;
  manualInputKey?: string;
  formula?: { type: 'divide'; numeratorKey: string; denominatorKey: string; fractionDigits?: number };
}

const ROW_DEFS: RowDef[] = [
  {
    key: 'assetTotal',
    label: 'A. TÀI SẢN',
    level: 0,
    type: 'section',
    children: ['cashAvailable', 'securities', 'receivables', 'otherAssets'],
  },
  {
    key: 'cashAvailable',
    label: '1.Tiền khả dụng',
    level: 1,
    ratioToNav: true,
    children: ['activeAccount', 'blockedBuySecurities', 'distributionAccount', 'termDeposit'],
  },
  {
    key: 'activeAccount',
    label: '1.1.Tài khoản hoạt động',
    level: 2,
    // finsupport main: chỉ TK 112111 (DebitBal2); nhánh tcam cộng thêm 1123
    source: { account: '112111', balanceField: 'DebitBal2' },
  },
  {
    key: 'blockedBuySecurities',
    label: '1.2.Tài khoản phong tỏa mua CK',
    level: 2,
    source: { account: '331', balanceField: 'CreditBal2', multiplier: -1 },
  },
  {
    key: 'distributionAccount',
    label: '1.3.Tài khoản đại lý phân phối',
    level: 2,
    children: ['dlppDeposit', 'intermediateBuy', 'intermediateSell'],
  },
  {
    key: 'dlppDeposit',
    label: '1.3.1.Tiền nộp vào ĐLPP',
    level: 3,
    italic: true,
    source: { account: '1141', balanceField: 'DebitBal2' },
  },
  {
    key: 'intermediateBuy',
    label: '1.3.2.Tài khoản trung gian mua',
    level: 3,
    italic: true,
    source: { account: '11431', balanceField: 'DebitBal2' },
  },
  {
    key: 'intermediateSell',
    label: '1.3.3.Tài khoản trung gian bán',
    level: 3,
    italic: true,
    source: { account: '11432', balanceField: 'DebitBal2' },
  },
  {
    key: 'termDeposit',
    label: '1.4.Tiền gửi có kỳ hạn',
    level: 2,
    source: { account: '112123', balanceField: 'DebitBal2' },
  },
  { key: 'securities', label: '2.Chứng khoán', level: 1, ratioToNav: true, source: { type: 'proTradeMarketValue' } },
  {
    key: 'receivables',
    label: '3.Phải thu',
    level: 1,
    ratioToNav: true,
    children: ['receivableSecuritiesSale', 'receivableDividend', 'receivableOther', 'receivableDepositInterest'],
  },
  {
    key: 'receivableSecuritiesSale',
    label: '3.1.Phải thu từ bán Chứng khoán',
    level: 2,
    source: { account: '131', balanceField: 'DebitBal2' },
  },
  {
    key: 'receivableDividend',
    label: '3.2.Phải thu cổ tức',
    level: 2,
    source: { type: 'balanceNet', account: '13211' },
  },
  {
    key: 'receivableOther',
    label: '3.3.Phải thu khác',
    level: 2,
    source: { account: '138', balanceField: 'DebitBal2' },
  },
  {
    key: 'receivableDepositInterest',
    label: '3.4.Phải thu lãi tiền gửi',
    level: 2,
    source: { account: '13215', balanceField: 'DebitBal2' },
  },
  { key: 'otherAssets', label: '4.Tài sản khác', level: 1, ratioToNav: true, children: ['stockPurchaseRights'] },
  {
    key: 'stockPurchaseRights',
    label: '4.1.Quyền mua cổ phiếu',
    level: 2,
    source: { account: '12100102', balanceField: 'DebitBal2' },
  },
  {
    key: 'liabilityTotal',
    label: 'B. PHẢI TRẢ',
    level: 0,
    type: 'section',
    children: ['payableVcsh', 'accruedFee', 'navFee', 'brokerSellFee', 'custodyProcessingFee', 'otherPayable'],
  },
  {
    key: 'payableVcsh',
    label: '4.Phải trả VCSH',
    level: 1,
    ratioToNav: true,
    children: ['payableInvestorBuy', 'payableInvestorSell', 'payableSellTax', 'payableEarlySellFee'],
  },
  {
    key: 'payableInvestorBuy',
    label: '4.1.Phải trả NĐT mua CCQ',
    level: 2,
    source: { type: 'payableInvestorBuy' },
    manualInputKey: 'investorBuyCcqOffset',
  },
  {
    key: 'payableInvestorSell',
    label: '4.2.Phải trả NĐT bán lại CCQ',
    level: 2,
    source: { type: 'payableInvestorSell' },
    manualInputKey: 'investorSellCcqOffset',
  },
  {
    key: 'payableSellTax',
    label: '4.3.Phải trả Thuế bán CCQ',
    level: 2,
    source: { type: 'creditNegativeSum', accounts: ['33351'] },
  },
  {
    key: 'payableEarlySellFee',
    label: '4.4.Phải trả phí bán trước hạn cho cty QLQ',
    level: 2,
    source: { type: 'creditNegativeSum', accounts: ['33222'] },
  },
  {
    key: 'accruedFee',
    label: '5.Phải trả phí trích trước',
    level: 1,
    ratioToNav: true,
    source: { type: 'creditNegativeSum', accounts: ['33353', '335305', '335308', '335310', '335399'] },
  },
  {
    key: 'navFee',
    label: '6.Phải trả phí theo NAV',
    level: 1,
    ratioToNav: true,
    source: { type: 'creditNegativeSum', accounts: ['335301', '3353022', '335303', '335304'] },
  },
  {
    key: 'brokerSellFee',
    label: '7.Phải trả phí môi giới bán chứng khoán',
    level: 1,
    ratioToNav: true,
    source: { type: 'creditNegativeSum', accounts: ['335201'] },
  },
  {
    key: 'custodyProcessingFee',
    label: '8.Phải trả phí dịch vụ lưu ký xử lý hồ sơ giao dịch bán',
    level: 1,
    ratioToNav: true,
    source: { type: 'creditNegativeSum', accounts: ['3352991'] },
  },
  {
    key: 'otherPayable',
    label: '9.Phải trả khác',
    level: 1,
    ratioToNav: true,
    children: ['unidentifiedInvestorDeposit'],
  },
  {
    key: 'unidentifiedInvestorDeposit',
    label: 'NĐT nộp tiền mua không xác định được đối',
    level: 1,
    italic: true,
    source: { type: 'creditNegativeSum', accounts: ['338'] },
  },
  { key: 'navTitle', label: 'NAV - NET ASSET VALUE', level: 0, type: 'navTitle' },
  {
    key: 'openFundNav',
    label: 'NAV của quỹ mở',
    level: 0,
    type: 'summary',
    italic: true,
    ratio: '100%',
    children: ['assetTotal', 'liabilityTotal'],
  },
  {
    key: 'outstandingFundCertificates',
    label: 'Số lượng CCQ đang lưu hành',
    level: 0,
    type: 'summary',
    source: { type: 'dlppOutstandingQuantity' },
    fractionDigits: 2,
  },
  {
    key: 'unitNavPerCertificate',
    label: 'NAV trên một chứng chỉ quỹ',
    level: 0,
    type: 'summary',
    italic: true,
    formula: {
      type: 'divide',
      numeratorKey: 'openFundNav',
      denominatorKey: 'outstandingFundCertificates',
      fractionDigits: 2,
    },
  },
];

export interface TcgfNavContext {
  readonly proTradeMarketValue: Decimal;
  readonly manualInputs: Readonly<Record<string, Decimal>>;
  readonly dlppOutstandingQuantity: Decimal;
}

function bal(rows: readonly BravoRow[], account: string, field: string, multiplier = 1): Decimal {
  const exact = rows.filter((r) => String(r.Account ?? '').trim() === account);
  const src = exact.length
    ? exact
    : rows.filter((r) =>
        String(r.Account ?? '')
          .trim()
          .startsWith(account),
      );
  return src.reduce((a, r) => a.plus(n(r[field]).times(multiplier)), Z);
}

function sourceValue(rows: readonly BravoRow[], ctx: TcgfNavContext, source: Source): Decimal {
  if ('type' in source) {
    switch (source.type) {
      case 'debitSum':
        return source.accounts.reduce((a, acc) => a.plus(bal(rows, acc, 'DebitBal2')), Z);
      case 'creditNegativeSum':
        return source.accounts.reduce((a, acc) => a.plus(bal(rows, acc, 'CreditBal2').negated()), Z);
      case 'balanceNet':
        return bal(rows, source.account, 'DebitBal2').minus(bal(rows, source.account, 'CreditBal2'));
      case 'proTradeMarketValue':
        return ctx.proTradeMarketValue;
      case 'payableInvestorBuy':
        return bal(rows, '336', 'CreditBal2')
          .minus(ctx.manualInputs.investorBuyCcqOffset ?? Z)
          .negated();
      case 'payableInvestorSell':
        return bal(rows, '337', 'CreditBal2')
          .minus(ctx.manualInputs.investorSellCcqOffset ?? Z)
          .negated();
      case 'dlppOutstandingQuantity':
        return ctx.dlppOutstandingQuantity;
    }
  }
  return bal(rows, source.account, source.balanceField ?? 'DebitBal2', source.multiplier ?? 1);
}

export interface TcgfNavReportRow {
  readonly key: string;
  readonly label: string;
  readonly level: number;
  readonly type: string;
  readonly italic: boolean;
  readonly value: string;
  readonly ratio: string;
  readonly manualInputKey: string | null;
}

/** = buildTcgfNavReportRows (finsupport) */
export function buildTcgfNavReportRows(balanceRows: readonly BravoRow[], ctx: TcgfNavContext): TcgfNavReportRow[] {
  const defMap = new Map(ROW_DEFS.map((d) => [d.key, d]));
  const memo = new Map<string, Decimal>();
  const getValue = (key: string): Decimal => {
    if (memo.has(key)) return memo.get(key) ?? Z;
    const def = defMap.get(key);
    if (!def) return Z;
    let v = Z;
    if (def.children) v = def.children.reduce((a, c) => a.plus(getValue(c)), Z);
    else if (def.formula?.type === 'divide') {
      const num = getValue(def.formula.numeratorKey);
      const den = getValue(def.formula.denominatorKey);
      const digits = def.formula.fractionDigits ?? 0;
      v = den.isZero() ? Z : num.div(den).toDecimalPlaces(digits);
    } else if (def.source) v = sourceValue(balanceRows, ctx, def.source);
    memo.set(key, v);
    return v;
  };
  const openFundNav = getValue('openFundNav');
  return ROW_DEFS.map((def) => {
    const value = def.type === 'navTitle' ? Z : getValue(def.key);
    const ratio =
      def.ratioToNav && !openFundNav.isZero()
        ? `${value.div(openFundNav).times(100).toDecimalPlaces(2).toFixed()}%`
        : (def.ratio ?? '');
    return {
      key: def.key,
      label: def.label,
      level: def.level,
      type: def.type ?? 'line',
      italic: !!def.italic,
      value: def.type === 'navTitle' ? '' : value.toFixed(),
      ratio,
      manualInputKey: def.manualInputKey ?? null,
    };
  });
}
