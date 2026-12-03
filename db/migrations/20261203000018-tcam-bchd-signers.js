/** C6 – setting bchdSigners (họ tên người ký Word BCHĐ). Khởi tạo rỗng; chủ sở hữu nhập trong DB. */
module.exports = {
  async up(db) {
    await db
      .collection('tcam_ic_report_settings')
      .updateOne(
        { key: 'default', bchdSigners: { $exists: false } },
        { $set: { bchdSigners: { nguoiLap: '', kiemSoatNoiBo: '', nguoiKy: '' } } },
      );
  },
  async down(db) {
    await db.collection('tcam_ic_report_settings').updateMany({}, { $unset: { bchdSigners: '' } });
  },
};
