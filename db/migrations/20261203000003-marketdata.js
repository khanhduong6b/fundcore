const { ensureCollection, isoDate, decimal } = require('../lib');

module.exports = {
  async up(db) {
    const prices = await ensureCollection(db, 'prices', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['symbol', 'date', 'source', 'close'],
        properties: {
          symbol: { bsonType: 'string' },
          date: isoDate,
          source: { bsonType: 'string' },
          // Tiền/khối lượng BẮT BUỘC là Decimal128 - chặn double ở tầng DB
          close: decimal,
          open: decimal,
          high: decimal,
          low: decimal,
          volume: decimal,
        },
      },
    });
    await prices.createIndex({ symbol: 1, date: 1, source: 1 }, { unique: true, name: 'uq_symbol_date_source' });
    await prices.createIndex({ date: 1 }, { name: 'ix_date' });
  },

  async down(db) {
    await db
      .collection('prices')
      .drop()
      .catch(() => {});
  },
};
