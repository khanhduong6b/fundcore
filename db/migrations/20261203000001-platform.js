const { ensureCollection, isoDate } = require('../lib');

module.exports = {
  async up(db) {
    const jobRuns = await ensureCollection(db, 'job_runs', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['job', 'entity', 'businessDate', 'status', 'attempt', 'startedAt', 'leaseUntil'],
        properties: {
          job: { bsonType: 'string' },
          entity: { bsonType: 'string' },
          businessDate: isoDate,
          status: { enum: ['running', 'succeeded', 'failed'] },
          attempt: { bsonType: ['int', 'long', 'double'], minimum: 1 },
          startedAt: { bsonType: 'date' },
          leaseUntil: { bsonType: 'date' },
          finishedAt: { bsonType: 'date' },
          error: { bsonType: 'string' },
        },
      },
    });
    await jobRuns.createIndex({ job: 1, entity: 1, businessDate: 1 }, { unique: true, name: 'uq_job_entity_date' });
    await jobRuns.createIndex({ startedAt: -1 }, { name: 'ix_started_at' });

    const audit = await ensureCollection(db, 'audit_log', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['at', 'actor', 'action'],
        properties: {
          at: { bsonType: 'date' },
          actor: { bsonType: 'string' },
          action: { bsonType: 'string' },
          entity: { bsonType: 'string' },
        },
      },
    });
    await audit.createIndex({ at: -1 }, { name: 'ix_at' });
    await audit.createIndex({ 'target.type': 1, 'target.id': 1, at: -1 }, { name: 'ix_target' });
  },

  async down(db) {
    await db
      .collection('job_runs')
      .drop()
      .catch(() => {});
    // audit_log cố ý không drop (append-only, phục vụ kiểm toán)
  },
};
