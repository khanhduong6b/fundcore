const { ensureCollection } = require('../lib');

/** G4: nhập tay NAV TCGF trên Mongo fundcore – không ghi finsupport. */
module.exports = {
  async up(db) {
    const col = await ensureCollection(db, 'tcgf_nav_manual_inputs', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['dateInt', 'inputKey', 'value', 'updatedAt', 'updatedByEmail'],
        properties: {
          dateInt: { bsonType: ['int', 'long', 'double'] },
          inputKey: { bsonType: 'string' },
          label: { bsonType: 'string' },
          value: { bsonType: 'string' },
          updatedAt: { bsonType: 'date' },
          updatedByEmail: { bsonType: 'string' },
        },
      },
    });
    await col.createIndex({ dateInt: 1, inputKey: 1 }, { unique: true, name: 'uq_date_input' });
  },
  async down(db) {
    await db
      .collection('tcgf_nav_manual_inputs')
      .drop()
      .catch(() => undefined);
  },
};
