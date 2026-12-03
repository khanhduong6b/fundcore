const { ensureCollection } = require('../lib');

/**
 * PL5: tên ngân hàng/tổ chức lưu ký theo product_type hợp đồng (finsupport custodianMap hard-code).
 * Chỉ tạo collection + index; KHÔNG seed dữ liệu thật – vận hành nhập { productType, name } qua Mongo/admin.
 */
module.exports = {
  async up(db) {
    const col = await ensureCollection(db, 'tcam_custodian_names', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['productType', 'name'],
        properties: { productType: { bsonType: 'string' }, name: { bsonType: 'string' } },
      },
    });
    await col.createIndex({ productType: 1 }, { unique: true, name: 'uq_product_type' });
  },
  async down(db) {
    await db
      .collection('tcam_custodian_names')
      .drop()
      .catch(() => undefined);
  },
};
