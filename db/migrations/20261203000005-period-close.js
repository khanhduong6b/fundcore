const { ensureCollection } = require('../lib');

/** Chốt sổ báo cáo TCAM – lưu trên Mongo fundcore (không ghi finsupport). */
module.exports = {
  async up(db) {
    const col = await ensureCollection(db, 'period_closes', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['tabName', 'periodKey', 'isCheckedByFin', 'checkedAt', 'checkedByEmail'],
        properties: {
          tabName: { bsonType: 'string' },
          periodKey: { bsonType: 'string' },
          isCheckedByFin: { bsonType: 'bool' },
          checkedAt: { bsonType: 'date' },
          checkedByEmail: { bsonType: 'string' },
          checkedByName: { bsonType: 'string' },
        },
      },
    });
    await col.createIndex({ tabName: 1, periodKey: 1 }, { unique: true, name: 'uq_tab_period' });
  },
  async down(db) {
    await db
      .collection('period_closes')
      .drop()
      .catch(() => undefined);
  },
};
