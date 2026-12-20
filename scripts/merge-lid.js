import fs from 'fs';
import Database from 'better-sqlite3';

const [,, rawOld, rawNew] = process.argv;
if (!rawOld || !rawNew) {
  console.log('Uso: node scripts/merge-lid.js <id@lid> <numero@s.whatsapp.net>');
  process.exit(1);
}
const OLD_ID = rawOld.includes('@') ? rawOld : rawOld + '@lid';
const NEW_ID = rawNew.includes('@') ? rawNew : rawNew + '@s.whatsapp.net';

const db = new Database('./core/db/database.db');
const tx = db.transaction(() => {
  const oldRows = db.prepare('SELECT * FROM chat_users WHERE user_id = ?').all(OLD_ID);
  for (const oldRow of oldRows) {
    const newRow = db.prepare('SELECT * FROM chat_users WHERE chat_id = ? AND user_id = ?').get(oldRow.chat_id, NEW_ID);
    const oldChars = JSON.parse(oldRow.characters || '[]');
    if (newRow) {
      const newChars = JSON.parse(newRow.characters || '[]');
      const mergedChars = [...new Set([...newChars, ...oldChars])];
      db.prepare('UPDATE chat_users SET coins = ?, bank = ?, characters = ? WHERE chat_id = ? AND user_id = ?')
        .run((newRow.coins || 0) + (oldRow.coins || 0), (newRow.bank || 0) + (oldRow.bank || 0), JSON.stringify(mergedChars), oldRow.chat_id, NEW_ID);
      db.prepare('DELETE FROM chat_users WHERE chat_id = ? AND user_id = ?').run(oldRow.chat_id, OLD_ID);
      console.log(`Fusionado en ${oldRow.chat_id}: ${mergedChars.length} chars | bank: ${(newRow.bank || 0) + (oldRow.bank || 0)}`);
    } else {
      db.prepare('UPDATE chat_users SET user_id = ? WHERE chat_id = ? AND user_id = ?').run(NEW_ID, oldRow.chat_id, OLD_ID);
      console.log(`Movido en ${oldRow.chat_id}: ${oldChars.length} chars`);
    }
  }
  const chars = db.prepare('SELECT id, data FROM characters WHERE data LIKE ?').all(`%${OLD_ID}%`);
  for (const c of chars) {
    db.prepare('UPDATE characters SET data = ? WHERE id = ?').run(c.data.split(OLD_ID).join(NEW_ID), c.id);
  }
  console.log(`Referencias en characters actualizadas: ${chars.length}`);
});
tx();
db.close();

const ovPath = './data/lid_overrides.json';
const ov = fs.existsSync(ovPath) ? JSON.parse(fs.readFileSync(ovPath, 'utf8')) : {};
ov[OLD_ID] = NEW_ID;
fs.writeFileSync(ovPath, JSON.stringify(ov, null, 2));
console.log(`Guardado en ${ovPath}: ${OLD_ID} -> ${NEW_ID}`);
