const { ensureCollection } = require('../lib');

/** Q23: file upload / confirm metadata trên Mongo fundcore – không ghi finsupport. */
module.exports = {
  async up(db) {
    const col = await ensureCollection(db, 'data_check_uploads', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['kind', 'sourceType', 'createdAt', 'createdByEmail'],
        properties: {
          kind: { enum: ['protrade', 'cash', 'nav'] },
          sourceType: { bsonType: 'string' },
          originalName: { bsonType: 'string' },
          storedPath: { bsonType: 'string' },
          confirmed: { bsonType: 'bool' },
          confirmedAt: { bsonType: 'date' },
          confirmedByEmail: { bsonType: 'string' },
          runDateInt: { bsonType: ['int', 'long', 'double'] },
          createdAt: { bsonType: 'date' },
          createdByEmail: { bsonType: 'string' },
          meta: { bsonType: 'object' },
        },
      },
    });
    await col.createIndex({ kind: 1, sourceType: 1, createdAt: -1 }, { name: 'ix_kind_source_created' });
    await col.createIndex({ runDateInt: 1, kind: 1 }, { name: 'ix_run_kind' });
  },
  async down(db) {
    await db
      .collection('data_check_uploads')
      .drop()
      .catch(() => undefined);
  },
};
