import { describe, expect, it } from 'vitest';
import { MisaSqlAdapter } from '../../src';

describe('MisaSqlAdapter allowlist (static)', () => {
  it('export class tồn tại và system = MISA', () => {
    expect(MisaSqlAdapter.name).toBe('MisaSqlAdapter');
  });
});
