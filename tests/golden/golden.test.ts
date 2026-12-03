import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

interface GoldenFixture {
  name: string;
  calculator: string;
  businessDate: string;
  input: unknown;
  expected: Record<string, string>;
}

/** Đăng ký calculator thuần (domain) khi module tương ứng được port (phase 2+). */
const CALCULATORS: Record<string, (input: unknown) => Record<string, string>> = {};

const KINDS = ['nav', 'twr', 'fees', 'xnt'] as const;

for (const kind of KINDS) {
  const dir = join(__dirname, kind);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  describe(`golden/${kind}`, () => {
    if (files.length === 0) {
      it.todo(`chưa có fixture ${kind} - xuất từ finsupport (tests/golden/README.md)`);
      return;
    }
    for (const file of files) {
      const fx = JSON.parse(readFileSync(join(dir, file), 'utf8')) as GoldenFixture;
      const calc = CALCULATORS[fx.calculator];
      if (!calc) {
        it.todo(`${fx.name} (calculator '${fx.calculator}' chưa port)`);
        continue;
      }
      it(fx.name, () => {
        expect(calc(fx.input)).toEqual(fx.expected);
      });
    }
  });
}
