// Cấu hình migrate-mongo. Đọc MONGODB_URI từ env (hoặc .env ở thư mục gốc).
const path = require('node:path');
try {
  process.loadEnvFile?.(path.join(__dirname, '..', '.env'));
} catch {
  /* không có .env cũng được */
}

const url = process.env.MONGODB_URI;
if (!url) throw new Error('MONGODB_URI chưa được đặt');

module.exports = {
  mongodb: { url, options: {} },
  migrationsDir: path.join(__dirname, 'migrations'),
  changelogCollectionName: 'migrations_changelog',
  lockCollectionName: 'migrations_lock',
  lockTtl: 300,
  migrationFileExtension: '.js',
  useFileHash: false,
  moduleSystem: 'commonjs',
};
