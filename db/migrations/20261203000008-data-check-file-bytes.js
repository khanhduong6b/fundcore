/** Q23: thêm fileBytes/sha256/reconcile trên data_check_uploads (fundcore). */
module.exports = {
  async up(db) {
    // Mongo schema validator nới lỏng: không bắt buộc recreate; chỉ đảm bảo index
    const col = db.collection('data_check_uploads');
    await col.createIndex({ sha256: 1 }, { name: 'ix_sha256', sparse: true });
  },
  async down(db) {
    await db
      .collection('data_check_uploads')
      .dropIndex('ix_sha256')
      .catch(() => undefined);
  },
};
