const { ensureCollection } = require('../lib');

/** C4 BC KQKD gửi IC: NAV gốc các quỹ (tỷ đồng) để tính tăng trưởng – finsupport hard-code originNavTCIF/originNavTCGF. */
module.exports = {
  async up(db) {
    const col = await ensureCollection(db, 'tcam_ic_report_settings', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['key', 'originNavTCIF', 'originNavTCGF'],
        properties: {
          key: { bsonType: 'string' },
          originNavTCIF: { bsonType: 'string' },
          originNavTCGF: { bsonType: 'string' },
        },
      },
    });
    await col.createIndex({ key: 1 }, { unique: true, name: 'uq_key' });
    await col.updateOne(
      { key: 'default' },
      { $setOnInsert: { key: 'default', originNavTCIF: '50', originNavTCGF: '50.33' } },
      { upsert: true },
    );
  },
  async down(db) {
    await db
      .collection('tcam_ic_report_settings')
      .drop()
      .catch(() => undefined);
  },
};
