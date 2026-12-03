// Chặn JS Number trong schema Mongoose (tiền/khối lượng phải là Decimal128).
// Ngoại lệ có chủ đích: thêm comment `allow-number` trên cùng dòng (vd. bộ đếm attempt).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const targets = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.schema(s)?\.ts$/.test(name)) targets.push(p);
  }
};
walk(join(root, 'packages'));

const bad = [];
for (const file of targets) {
  readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .forEach((line, i) => {
      if (/\btype:\s*Number\b|Schema\.Types\.Number\b/.test(line) && !line.includes('allow-number')) {
        bad.push(`${relative(root, file)}:${i + 1}: ${line.trim()}`);
      }
    });
}
if (bad.length) {
  console.error(`Không dùng Number trong schema (dùng Schema.Types.Decimal128):\n${bad.join('\n')}`);
  process.exit(1);
}
console.log(`check-no-number-money: OK (${targets.length} schema files)`);
