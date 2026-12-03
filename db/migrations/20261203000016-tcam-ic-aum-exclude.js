/**
 * C4 AUM (getNavs): danh sách client_id loại khỏi NAV khách. finsupport hard-code 1 tài khoản trong code;
 * fundcore không commit mã tài khoản thật → khởi tạo rỗng, vận hành cập nhật qua cấu hình. Chỉ đặt khi chưa có.
 */
module.exports = {
  async up(db) {
    await db
      .collection('tcam_ic_report_settings')
      .updateOne({ key: 'default', aumExcludeClientIds: { $exists: false } }, { $set: { aumExcludeClientIds: [] } });
  },
  async down(db) {
    await db
      .collection('tcam_ic_report_settings')
      .updateOne({ key: 'default' }, { $unset: { aumExcludeClientIds: '' } });
  },
};
