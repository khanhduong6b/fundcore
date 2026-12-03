const { ensureCollection } = require('../lib');

/**
 * G7: TcgfController.DEFAULT_CTV_SETTINGS của finsupport (lãi suất phí quản lý, thuế TNCN,
 * ngưỡng/tỷ lệ hợp đồng CTV, bậc hoa hồng theo AUM). Lưu cấu hình fundcore, chuỗi thập phân.
 */
const DOC = {
  key: 'default',
  interest: '0.015',
  taxRate: '0.1',
  commissionFeeThreshold: '1000000',
  contractRate: '30',
  commissionRateRanges: [
    { lowerBound: null, upperBound: '10000000000', rate: '30' },
    { lowerBound: '10000000000', upperBound: '20000000000', rate: '40' },
    { lowerBound: '20000000000', upperBound: null, rate: '50' },
  ],
};

module.exports = {
  async up(db) {
    const col = await ensureCollection(db, 'tcgf_ctv_default_settings', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['key', 'interest', 'taxRate', 'commissionFeeThreshold', 'contractRate', 'commissionRateRanges'],
        properties: {
          key: { bsonType: 'string' },
          interest: { bsonType: 'string' },
          taxRate: { bsonType: 'string' },
          commissionFeeThreshold: { bsonType: 'string' },
          contractRate: { bsonType: 'string' },
          commissionRateRanges: { bsonType: 'array' },
        },
      },
    });
    await col.createIndex({ key: 1 }, { unique: true, name: 'uq_key' });
    await col.updateOne({ key: DOC.key }, { $setOnInsert: DOC }, { upsert: true });
  },
  async down(db) {
    await db
      .collection('tcgf_ctv_default_settings')
      .drop()
      .catch(() => undefined);
  },
};
