/**
 * C8 KSNB: danh sách mã KH loại khỏi số HĐ / GTTT. finsupport hard-code 1 khách trong code; fundcore không commit
 * mã khách thật → khởi tạo rỗng, vận hành cập nhật qua cấu hình. Chỉ đặt khi chưa có.
 */
module.exports = {
  async up(db) {
    await db
      .collection('tcam_ic_report_settings')
      .updateOne(
        { key: 'default', ksnbExcludeCustomerCodes: { $exists: false } },
        { $set: { ksnbExcludeCustomerCodes: [] } },
      );
  },
  async down(db) {
    await db
      .collection('tcam_ic_report_settings')
      .updateOne({ key: 'default' }, { $unset: { ksnbExcludeCustomerCodes: '' } });
  },
};
