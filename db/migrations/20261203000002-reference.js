const { ensureCollection, isoDate } = require('../lib');

module.exports = {
  async up(db) {
    const funds = await ensureCollection(db, 'funds', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['code', 'name', 'kind', 'baseCurrency', 'legacySource'],
        properties: {
          code: { bsonType: 'string' },
          name: { bsonType: 'string' },
          kind: { enum: ['discretionary', 'investment_company', 'open_ended_fund'] },
          baseCurrency: { enum: ['VND', 'USD'] },
          legacySource: { enum: ['BRAVO', 'MISA', 'NONE'] },
          active: { bsonType: 'bool' },
        },
      },
    });
    await funds.createIndex({ code: 1 }, { unique: true, name: 'uq_fund_code' });

    const securities = await ensureCollection(db, 'securities', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['symbol', 'name', 'type'],
        properties: {
          symbol: { bsonType: 'string' },
          type: { enum: ['STOCK', 'BOND', 'FUND_CERT', 'DEPOSIT', 'CW', 'ETF', 'OTHER'] },
          exchange: { enum: ['HOSE', 'HNX', 'UPCOM', 'OTC'] },
        },
      },
    });
    await securities.createIndex({ symbol: 1 }, { unique: true, name: 'uq_security_symbol' });

    const days = await ensureCollection(db, 'business_days', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['calendar', 'date', 'isBusinessDay', 'source'],
        properties: {
          calendar: { bsonType: 'string' },
          date: isoDate,
          isBusinessDay: { bsonType: 'bool' },
          source: { bsonType: 'string' },
        },
      },
    });
    await days.createIndex({ calendar: 1, date: 1 }, { unique: true, name: 'uq_calendar_date' });

    const accounts = await ensureCollection(db, 'accounts', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['fundCode', 'code', 'name', 'type'],
        properties: {
          fundCode: { bsonType: 'string' },
          code: { bsonType: 'string' },
          name: { bsonType: 'string' },
          type: { enum: ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE', 'OFF_BALANCE'] },
          parentCode: { bsonType: 'string' },
          postable: { bsonType: 'bool' },
        },
      },
    });
    await accounts.createIndex({ fundCode: 1, code: 1 }, { unique: true, name: 'uq_fund_account' });
  },

  async down(db) {
    for (const c of ['funds', 'securities', 'business_days', 'accounts']) {
      await db
        .collection(c)
        .drop()
        .catch(() => {});
    }
  },
};
