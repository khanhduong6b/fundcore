/** C4 tab KQHĐKD: kế hoạch LNTT (tỷ đồng) – finsupport hard-code keHoach {lnttNam 30, lnttQuy 2.6, lnttThang 1.17}. Chỉ đặt khi chưa có. */
module.exports = {
  async up(db) {
    const col = db.collection('tcam_ic_report_settings');
    for (const [k, v] of [
      ['keHoachLnttNam', '30'],
      ['keHoachLnttQuy', '2.6'],
      ['keHoachLnttThang', '1.17'],
    ])
      await col.updateOne({ key: 'default', [k]: { $exists: false } }, { $set: { [k]: v } });
  },
  async down(db) {
    await db
      .collection('tcam_ic_report_settings')
      .updateOne({ key: 'default' }, { $unset: { keHoachLnttNam: '', keHoachLnttQuy: '', keHoachLnttThang: '' } });
  },
};
