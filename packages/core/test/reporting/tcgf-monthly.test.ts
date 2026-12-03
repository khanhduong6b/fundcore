import { describe, expect, it } from 'vitest';
import { dailyCcqAgents, normalizeLegacyCcqMonth, thirteenMonths } from '../../src/reporting/domain/tcgf/monthly';

describe('G1 TCGF monthly (getDataMonthReportTCFG)', () => {
  it('13 tháng lùi qua năm', () => {
    const m = thirteenMonths(2026, 2);
    expect(m).toHaveLength(13);
    expect(m[0]).toEqual({ year: 2026, month: 2 });
    expect(m[2]).toEqual({ year: 2025, month: 12 });
    expect(m[12]).toEqual({ year: 2025, month: 2 });
  });
  it('ccqMonth dạng cũ → agents + totals (tổng rỗng thì cộng đại lý)', () => {
    const r = normalizeLegacyCcqMonth(
      { slccqCaNhanFmarket: 100, slccqToChucVnsc: '50', slndtCaNhanFmarket: 3 },
      { legacy: true },
    );
    expect(Object.keys(r.agents)).toEqual(['FMARKET', 'VNSC']);
    expect(r.totals.slccqTong.toFixed()).toBe('150');
    expect(r.totals.slndtTong.toFixed()).toBe('3');
    expect(normalizeLegacyCcqMonth(null).totals.slccqTong.toFixed()).toBe('0');
    const kept = normalizeLegacyCcqMonth({ slccqCaNhan: 7, slccqCaNhanMas: 100 }, { legacy: true });
    expect(kept.totals.slccqCaNhan.toFixed()).toBe('7');
  });
  it('ccq ngày dạng cũ → agents khác 0', () => {
    const a = dailyCcqAgents({ gtTcamWealthPhatHanh: 1000, slNdtTcbs: 2 }, { legacy: true });
    expect(a.map((x) => x.key)).toEqual(['TCSC', 'TCBS']);
    expect(a[0]?.label).toBe('TCAM WEALTH');
    expect(dailyCcqAgents({ agents: { X: { label: 'X', gtMuaVao: 5 } } })[0]?.gtMuaVao.toFixed()).toBe('5');
  });
  it('finsupport main: không chuẩn hoá dạng cũ (mặc định)', () => {
    const m = normalizeLegacyCcqMonth({ slccqCaNhanFmarket: 100, slccqCaNhan: 7 });
    expect(Object.keys(m.agents)).toEqual([]);
    expect(m.totals.slccqTong.toFixed()).toBe('0');
    expect(dailyCcqAgents({ gtTcamWealthPhatHanh: 1000 })).toEqual([]);
  });
});
