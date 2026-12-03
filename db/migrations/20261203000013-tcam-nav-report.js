const { ensureCollection } = require('../lib');

/** C3 NAV report: số nhập tay (R17/R14 + lý do) và bản đã xác nhận – collection fundcore, không ghi finsupport. */
module.exports = {
  async up(db) {
    const settings = await ensureCollection(db, 'tcam_nav_report_settings', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['dateInt', 'updatedBy', 'updatedAt'],
        properties: {
          dateInt: { bsonType: ['int', 'long', 'double'] },
          phaiThuPhaiTraKhac: { bsonType: ['string', 'null'] },
          phiTuVan: { bsonType: ['string', 'null'] },
          reasonR17: { bsonType: 'string' },
          reasonR14: { bsonType: 'string' },
          updatedBy: { bsonType: 'string' },
          updatedAt: { bsonType: 'date' },
        },
      },
    });
    await settings.createIndex({ dateInt: 1 }, { unique: true, name: 'uq_date' });
    const snaps = await ensureCollection(db, 'tcam_nav_report_snapshots', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['dateInt', 'lines', 'confirmedBy', 'confirmedAt'],
        properties: {
          dateInt: { bsonType: ['int', 'long', 'double'] },
          lines: { bsonType: 'array' },
          confirmedBy: { bsonType: 'string' },
          confirmedAt: { bsonType: 'date' },
        },
      },
    });
    await snaps.createIndex({ dateInt: 1 }, { unique: true, name: 'uq_date' });
  },
  async down(db) {
    for (const c of ['tcam_nav_report_settings', 'tcam_nav_report_snapshots'])
      await db
        .collection(c)
        .drop()
        .catch(() => undefined);
  },
};
