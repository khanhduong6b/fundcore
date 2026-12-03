// Tiện ích cho migration: tạo hoặc cập nhật collection với JSON Schema validator.
async function ensureCollection(db, name, validator, { validationLevel = 'strict', validationAction = 'error' } = {}) {
  const exists = await db.listCollections({ name }, { nameOnly: true }).hasNext();
  if (!exists) {
    await db.createCollection(name, { validator, validationLevel, validationAction });
  } else {
    await db.command({ collMod: name, validator, validationLevel, validationAction });
  }
  return db.collection(name);
}

const isoDate = { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const decimal = { bsonType: 'decimal' };

module.exports = { ensureCollection, isoDate, decimal };
