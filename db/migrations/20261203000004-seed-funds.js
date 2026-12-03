// Seed 3 sổ của công ty (không multi-tenant).
const FUNDS = [
  { code: 'TCAM-QLDM', name: 'TCAM - Quản lý danh mục ủy thác', kind: 'discretionary', legacySource: 'BRAVO' },
  { code: 'TCIF', name: 'TCIF', kind: 'investment_company', legacySource: 'MISA' },
  { code: 'TCGF', name: 'TCGF - Quỹ mở', kind: 'open_ended_fund', legacySource: 'BRAVO' },
];

module.exports = {
  async up(db) {
    const now = new Date();
    for (const f of FUNDS) {
      await db
        .collection('funds')
        .updateOne(
          { code: f.code },
          { $setOnInsert: { ...f, baseCurrency: 'VND', active: true, createdAt: now, updatedAt: now } },
          { upsert: true },
        );
    }
  },

  async down(db) {
    await db.collection('funds').deleteMany({ code: { $in: FUNDS.map((f) => f.code) } });
  },
};
