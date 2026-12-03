const { ensureCollection } = require('../lib');

/**
 * C2 OPEX: ánh xạ mã phòng Bravo → phòng báo cáo và tên phòng (finsupport DEPT_CODE_MAPPING / DEPT_NAME_MAPPING).
 * Mã nội bộ, không phải dữ liệu cá nhân.
 */
const CODE_MAPPING = {
  'PB01.1': 'PB01',
  'PB01.2': 'PB02',
  'PB01.3': 'PB03',
  'PB02.1': 'PB04',
  'PB02.2': 'PB05',
  'PB02.3': 'PB06',
  'PB05.1': 'PB07',
  'PB05.2': 'PB08',
  PB03: 'PB09',
  PB06: 'PB10',
  'PB04.2': 'PB11',
  'PB05.3': 'PB12',
  'PB05.5': 'PB12.1',
  'PB05.6': 'PB12.2',
  'PB05.4': 'PB13',
  PB08: 'PB14',
  PB09: 'PB15',
  PB14: 'PB16',
  PB10: 'PB17',
  PB07: 'PB18',
  PB05: 'PB19',
  PB15: 'PB20',
  PB11: 'PB21',
  PB12: 'PB22',
  PB16: 'PB24',
  PB04: 'PB11',
  PB25: 'PB25',
  PB26: 'PB26',
  'PB04.1': 'PB100',
  PB01: 'PB01',
  'PB04.3': 'PB104',
  PB02: 'PB04',
  'PB02-TCAM': 'PB03',
  'PB05.6-TCAM': 'PB100',
  'PB05.8-TCAM': 'PB104',
  'PB05.7-TCAM': 'PB108',
  'PB05.5-TCAM': 'PB104',
  'PB11-TCAM': 'PB21',
  'PB03-TCAM': 'PB09',
  'PB09-TCAM': 'PB15',
  'PB01.4-TCAM': 'PB26',
  'PB08-TCAM': 'PB14',
  'PB14-TCAM': 'PB16',
  'PB15-TCAM': 'PB22',
  'PB16-TCAM': 'PB17',
  'PB05.4-TCAM': 'PB03',
  'TPB05.7-TCGF': 'PB108',
  'PB05.9-TCAM': 'PB104',
};
const NAME_MAPPING = {
  PB108: 'QUẢN LÝ QUỸ',
  PB03: 'PCT điều hành',
  PB100: 'TỰ DOANH',
  PB104: 'QUẢN LÝ TÀI SẢN',
  PB21: 'Chung',
  PB09: 'Phòng Tài Chính Kế Toán',
  PB14: 'Phòng Hành Chính - Nhân Sự',
  PB16: 'Phòng QTRR',
};

module.exports = {
  async up(db) {
    const col = await ensureCollection(db, 'tcam_opex_dept_settings', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['key', 'codeMapping', 'nameMapping'],
        properties: {
          key: { bsonType: 'string' },
          codeMapping: { bsonType: 'object' },
          nameMapping: { bsonType: 'object' },
        },
      },
    });
    await col.createIndex({ key: 1 }, { unique: true, name: 'uq_key' });
    await col.updateOne(
      { key: 'default' },
      { $setOnInsert: { key: 'default', codeMapping: CODE_MAPPING, nameMapping: NAME_MAPPING } },
      { upsert: true },
    );
  },
  async down(db) {
    await db
      .collection('tcam_opex_dept_settings')
      .drop()
      .catch(() => undefined);
  },
};
