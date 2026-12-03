const { ensureCollection } = require('../lib');

/**
 * F5: số liệu lịch sử TCIF trước khi có sổ Misa đầy đủ (finsupport hard-code trong
 * getDataReportPerformenceTCIF.valueNAVFixed và getDataReportPerformanceLuyKe.hardcodedData).
 * Lưu ở collection cấu hình fundcore, chuỗi thập phân – không để trong code.
 */
const NAV_FIXED = [
  ['2022-12', '50000000000'],
  ['2023-1', '50230272503'],
  ['2023-2', '50334695358'],
  ['2023-3', '51009856444'],
  ['2023-4', '51981257240'],
  ['2023-5', '54604571837'],
  ['2023-6', '59060533896.819'],
  ['2023-7', '61301500623.8202'],
  ['2023-8', '61989355810.8202'],
  ['2023-9', '59147219331.8202'],
  ['2023-10', '54666599600.8202'],
  ['2023-11', '56038874143'],
  ['2023-12', '58969869552'],
];
const LUYKE = [
  ['2022-12', '50000000000', '1007.1', '0', '0'],
  ['2023-1', '50230272503', '1111.2', '0.005', '0.103'],
  ['2023-2', '50334695358', '1024.7', '0.007', '0.017'],
  ['2023-3', '51009856444', '1064.6', '0.020', '0.057'],
  ['2023-4', '51981257240', '1049.1', '0.040', '0.042'],
  ['2023-5', '54604571837', '1075.2', '0.092', '0.068'],
  ['2023-6', '59060533897', '1120.2', '0.181', '0.112'],
  ['2023-7', '61301500624', '1222.9', '0.226', '0.214'],
  ['2023-8', '61989355811', '1224.1', '0.240', '0.215'],
  ['2023-9', '59147219332', '1154.2', '0.183', '0.146'],
  ['2023-10', '54666599601', '1028.2', '0.093', '0.021'],
  ['2023-11', '56038874143', '1094.1', '0.121', '0.086'],
  ['2023-12', '58969869552', '1129.93', '0.179', '0.122'],
];

const ym = (k) => k.split('-').map(Number);

module.exports = {
  async up(db) {
    const col = await ensureCollection(db, 'tcif_performance_baselines', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['kind', 'year', 'month'],
        properties: {
          kind: { enum: ['navFixed', 'luykeHistory', 'vnindexBase'] },
          year: { bsonType: ['int', 'long', 'double'] },
          month: { bsonType: ['int', 'long', 'double'] },
          nav: { bsonType: 'string' },
          vnindexValue: { bsonType: 'string' },
          percentDM: { bsonType: 'string' },
          percentVNIndex: { bsonType: 'string' },
        },
      },
    });
    await col.createIndex({ kind: 1, year: 1, month: 1 }, { unique: true, name: 'uq_kind_ym' });
    const docs = [
      ...NAV_FIXED.map(([k, nav]) => {
        const [year, month] = ym(k);
        return { kind: 'navFixed', year, month, nav };
      }),
      ...LUYKE.map(([k, nav, vnindexValue, percentDM, percentVNIndex]) => {
        const [year, month] = ym(k);
        return { kind: 'luykeHistory', year, month, nav, vnindexValue, percentDM, percentVNIndex };
      }),
      // getDataReportPerformenceTCIF: VNINDEX 31/12/2022 (thứ Bảy, không có dữ liệu) → fallback 1007.09
      { kind: 'vnindexBase', year: 2022, month: 12, vnindexValue: '1007.09' },
    ];
    for (const d of docs)
      await col.updateOne({ kind: d.kind, year: d.year, month: d.month }, { $setOnInsert: d }, { upsert: true });
  },
  async down(db) {
    await db
      .collection('tcif_performance_baselines')
      .drop()
      .catch(() => undefined);
  },
};
