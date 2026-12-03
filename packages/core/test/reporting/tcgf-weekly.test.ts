import { describe, expect, it } from 'vitest';
import {
  countNdtByThursday,
  groupCcqByWeek,
  mongoWeekKey,
  nearest5Weeks,
  sevenWeeksAgo,
  wednesdayOfWeek,
  weekDatesInfo,
} from '../../src/reporting/domain/tcgf/weekly';

describe('G2 TCGF weekly – lịch tuần', () => {
  it('khoá tuần Mongo, nearest5Weeks, thứ 4 ISO', () => {
    expect(mongoWeekKey(20261203)).toEqual({ year: 2026, week: 49 });
    expect(mongoWeekKey(20261206)).toEqual({ year: 2026, week: 49 }); // CN → thứ 2 cùng tuần
    expect(mongoWeekKey(20260101)).toEqual({ year: 2025, week: 53 }); // thứ 2 = 29/12/2025
    const w = nearest5Weeks(20261203);
    expect(w).toHaveLength(6);
    expect(w[5]).toBe('49/2026');
    expect(w[0]).toBe('44/2026');
    expect(wednesdayOfWeek('49/2026')).toBe(20261202);
    expect(sevenWeeksAgo(20261203)).toBe(20261015);
  });
  it('weekDates + countDate/thisWeek', () => {
    const d = weekDatesInfo(20261203);
    expect(d.monday).toBe('30/11/2026');
    expect(d.friday).toBe('04/12/2026');
    expect(d.mondayLastWeek).toBe('23/11/2026');
    expect(d.fridayLastWeek).toBe('27/11/2026');
    expect(d.countDate).toBe(787);
    expect(d.thisWeek).toBe('48/2026');
    expect(d.lastWeek).toBe('47/2026');
  });
  it('nhóm tuần + NĐT thứ 5', () => {
    const rows = [
      { dateInt: 20261130, Amount: 100, Amount2: 5, AgentCode: 'FINCORP', CustomerCode: 'CN1', Quantity: 10 },
      { dateInt: 20261203, Amount: 50, Amount3: 0, AgentCode: 'FINCORP', CustomerCode: 'TC1', Quantity: 4 },
      { dateInt: 20261203, Amount: '7', AgentCode: 'TCSC_DLPP', CustomerCode: 'CN2', Quantity: 3 },
      { dateInt: 20261124, Amount: 1 },
    ];
    const all = groupCcqByWeek(rows, 20261015, 20261203, { toExclusive: true });
    expect(all.map((g) => `${g.week}:${g.sums.Amount.toFixed()}`)).toEqual(['48:1', '49:100']);
    const fm = groupCcqByWeek(rows, 20261015, 20261203, { agentCode: 'FINCORP' });
    expect(fm[0]?.sums.Amount.toFixed()).toBe('150');
    expect(fm[0]?.countNDTJoin.toFixed()).toBe('1');
    const th = countNdtByThursday(rows, 20261015, 20261203);
    expect(th).toHaveLength(1);
    expect(th[0]?.countCaNhan.toFixed()).toBe('1');
    expect(th[0]?.countToChuc.toFixed()).toBe('1');
    expect(th[0]?.sumAmountToChuc.toFixed()).toBe('4');
  });
});
