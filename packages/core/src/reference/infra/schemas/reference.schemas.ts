import type { AccountDto, BusinessDayDto, FundDto, SecurityDto } from '@fundcore/contracts';
import { Schema } from 'mongoose';

export const FUND_MODEL = 'Fund';
export const SECURITY_MODEL = 'Security';
export const BUSINESS_DAY_MODEL = 'BusinessDay';
export const ACCOUNT_MODEL = 'Account';

export const FundSchema = new Schema<FundDto>(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    kind: { type: String, required: true, enum: ['discretionary', 'investment_company', 'open_ended_fund'] },
    baseCurrency: { type: String, required: true, default: 'VND' },
    legacySource: { type: String, required: true, enum: ['BRAVO', 'MISA', 'NONE'] },
    active: { type: Boolean, default: true },
  },
  { collection: 'funds', versionKey: false, timestamps: true },
);
FundSchema.index({ code: 1 }, { unique: true, name: 'uq_fund_code' });

export const SecuritySchema = new Schema<SecurityDto>(
  {
    symbol: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, required: true, enum: ['STOCK', 'BOND', 'FUND_CERT', 'DEPOSIT', 'CW', 'ETF', 'OTHER'] },
    exchange: { type: String, enum: ['HOSE', 'HNX', 'UPCOM', 'OTC'] },
    isin: { type: String },
    sector: { type: String },
    active: { type: Boolean, default: true },
  },
  { collection: 'securities', versionKey: false, timestamps: true },
);
SecuritySchema.index({ symbol: 1 }, { unique: true, name: 'uq_security_symbol' });

export const BusinessDaySchema = new Schema<BusinessDayDto>(
  {
    calendar: { type: String, required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    isBusinessDay: { type: Boolean, required: true },
    source: { type: String, required: true },
    note: { type: String },
  },
  { collection: 'business_days', versionKey: false, timestamps: true },
);
BusinessDaySchema.index({ calendar: 1, date: 1 }, { unique: true, name: 'uq_calendar_date' });

export const AccountSchema = new Schema<AccountDto>(
  {
    fundCode: { type: String, required: true },
    code: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, required: true, enum: ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE', 'OFF_BALANCE'] },
    parentCode: { type: String },
    postable: { type: Boolean, default: true },
  },
  { collection: 'accounts', versionKey: false, timestamps: true },
);
AccountSchema.index({ fundCode: 1, code: 1 }, { unique: true, name: 'uq_fund_account' });
