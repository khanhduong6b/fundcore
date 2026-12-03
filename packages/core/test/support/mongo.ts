import { MongoMemoryReplSet } from 'mongodb-memory-server';

/** Mongo replica set 1 node trong bộ nhớ (cần cho transaction). */
export async function startReplSet(): Promise<{ uri: string; stop: () => Promise<void> }> {
  const rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await rs.waitUntilRunning();
  const uri = rs.getUri('fundcore_test');
  return { uri, stop: () => rs.stop() };
}
