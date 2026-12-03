import type { ClientSession, Connection } from 'mongoose';

/**
 * Chạy fn trong multi-document transaction (cần replica set).
 * Dùng cho mọi ghi sổ cái: kiểm tra bất biến (assertBalanced) trong domain service TRƯỚC khi gọi hàm này,
 * rồi insert journal_entry + journal_lines + cập nhật số dư trong cùng 1 transaction.
 */
export async function runInTransaction<T>(conn: Connection, fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await conn.startSession();
  try {
    let out: T | undefined;
    await session.withTransaction(
      async () => {
        out = await fn(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' },
    );
    return out as T;
  } finally {
    await session.endSession();
  }
}
