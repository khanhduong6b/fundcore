import { resolve } from 'node:path';

interface MigrateMongo {
  config: { set(c: unknown): void };
  database: { connect(): Promise<{ db: unknown; client: { close(): Promise<void> } }> };
  up(db: unknown, client: unknown): Promise<string[]>;
}

/** Chạy toàn bộ migration (db/migrations) lên DB rỗng - giống `pnpm migrate:up`. */
export async function migrateUp(uri: string): Promise<string[]> {
  const mm = require('migrate-mongo') as MigrateMongo;
  mm.config.set({
    mongodb: { url: uri, options: {} },
    migrationsDir: resolve(__dirname, '../../../../db/migrations'),
    changelogCollectionName: 'migrations_changelog',
    lockCollectionName: 'migrations_lock',
    lockTtl: 0,
    migrationFileExtension: '.js',
    useFileHash: false,
    moduleSystem: 'commonjs',
  });
  const { db, client } = await mm.database.connect();
  try {
    return await mm.up(db, client);
  } finally {
    await client.close();
  }
}
