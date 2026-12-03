import type sql from 'mssql';
import { describe, expect, it } from 'vitest';
import { BRAVO_REPORT_SQL, MssqlRunner } from '../../src/integration/infra/bravo-sql.adapter';

describe('Bravo runner chỉ đọc', () => {
  const runner = new MssqlRunner({} as sql.ConnectionPool);
  it('từ chối câu lệnh ngoài SELECT / danh sách procedure cho phép', async () => {
    await expect(runner.query('exec xp_cmdshell @x', { x: 'dir' })).rejects.toThrow(/chỉ cho phép/);
    await expect(runner.query('delete from vB30VSD', {})).rejects.toThrow(/chỉ cho phép/);
    await expect(runner.query(`${BRAVO_REPORT_SQL.BangKeChungTuTD}; drop table x`, {})).rejects.toThrow(/chỉ cho phép/);
  });
  it('danh sách cho phép gồm exec usp_* hoặc SELECT cố định', () => {
    for (const [name, q] of Object.entries(BRAVO_REPORT_SQL)) {
      if (name === 'InvestorCcqTrans' || name === 'LaiLoCoTucTCGF' || name === 'ExpenseCatgList') {
        expect(q.trim().toLowerCase().startsWith('select')).toBe(true);
        continue;
      }
      expect(q).toMatch(/^exec (\[dbo\]\.)?\[?usp_[A-Za-z_]+\]? /);
    }
  });
});
