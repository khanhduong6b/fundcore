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

import {
  chartWeekRanges,
  jsLocale,
  latestPerMonthByCustomer,
  looseNe0,
  pickCdktPerWeek,
  top10Codes,
  weekCalc,
} from '../../src/reporting/domain/tcgf/weekly-calc';

describe('G2 TCGF weekly – processWeekDataCalculations', () => {
  const lw = { monday: 20261123, friday: 20261127, mondayLastWeek: 20261116, fridayLastWeek: 20261120 };
  const wed = [20261021, 20261028, 20261104, 20261111, 20261118, 20261125];
  const rows = [
    // tuần này (23–27/11)
    {
      dateInt: 20261125,
      CustomerCode: 'CN1',
      AgentCode: 'FINCORP',
      Quantity: 300,
      Amount: 9,
      Quantity2: 10,
      Amount2: 100,
    },
    { dateInt: 20261127, CustomerCode: 'CN1', AgentCode: 'FINCORP', Quantity: 300, Amount2: 0, Amount3: 0 },
    { dateInt: 20261127, CustomerCode: 'CN2', AgentCode: 'TCSC_DLPP', Quantity: 50_000, Quantity3: 5, Amount3: 60 },
    { dateInt: 20261127, CustomerCode: 'TC1', AgentCode: 'TCBS_DLPP', Quantity: 1000 },
    // tuần trước
    { dateInt: 20261120, CustomerCode: 'CN1', AgentCode: 'FINCORP', Quantity: 280, Quantity2: 4, Amount2: 40 },
  ];
  const navs = [
    { dateInt: 20261127, unitNav: '10000' },
    { dateInt: 20261125, unitNav: '10000' },
    { dateInt: 20261118, unitNav: '9000' },
  ];
  const c = weekCalc({ ccqRows: rows, lastWeek: lw, wednesdays: wed, navs });

  it('so sánh lỏng != 0', () => {
    expect(looseNe0(undefined)).toBe(true);
    expect(looseNe0(0)).toBe(false);
    expect(looseNe0('0')).toBe(false);
    expect(looseNe0('')).toBe(false);
    expect(
      jsLocale(
        new (c.totals.ccqIssuance.constructor as never as typeof c.totals.ccqIssuance.constructor)(
          1234567.12345,
        ) as never,
      ),
    ).toBe('1,234,567.123');
  });
  it('tổng tuần + đổi %', () => {
    // dòng 20261127 CN1 có Amount2=0, Amount3=0 → không tham gia; TC1 thiếu Amount → tham gia (undefined != 0)
    expect(c.totals.countNDTJoin).toBe(3);
    expect(c.totals.ccqIssuance.toFixed()).toBe('10');
    expect(c.totals.ccqIssuanceLastWeek.toFixed()).toBe('4');
    expect(c.totals.ccqIssuanceChange).toBe('tăng 150.00%');
    expect(c.totals.ccqRedemptionChange).toBe('tăng Infinity%');
    const fm = c.agents.find((a) => a.key === 'fmarket');
    expect(fm?.ndtChangeShow).toBe('giảm 0.00%');
    expect(fm?.ccqIssuanceValue.toFixed()).toBe('1000');
    expect(fm?.ccqIssuanceChange).toBe('tăng 6');
    const tcam = c.agents.find((a) => a.key === 'tcam');
    expect(tcam?.ndtChangeShow).toBe('tăng Infinity%');
    const tcbs = c.agents.find((a) => a.key === 'tcbs');
    expect(tcbs?.ndtChangeShow).toBe('');
  });
  it('AUM tuần, cơ cấu, top, phân tích NAV', () => {
    const w6 = c.weeks[5]?.agents.find((a) => a.agent === 'tcam');
    expect(w6?.ccq.toFixed()).toBe('50000');
    expect(w6?.aum?.toFixed()).toBe('0.5');
    const w5 = c.weeks[4]?.agents.find((a) => a.agent === 'fmarket');
    expect(w5?.aum?.toFixed()).toBe('0.00252');
    expect(c.cocaundt.countNDT).toBe(3);
    expect(c.friday).toBe(20261127);
    expect(c.topndt.map((r) => r.CustomerCode)).toEqual(['CN2', 'CN1']);
    expect(c.buckets.find((b) => b.key === 'lessThan5')?.countNDT).toBe(1); // 300×10000 = 3tr
    expect(c.buckets.find((b) => b.key === 'moreThan299')?.countNDT).toBe(1); // 50000×10000 = 500tr ≥ 299tr
  });
  it('top 10, lịch sử tháng, CĐKT tuần', () => {
    expect(top10Codes(c.week, 20261125)).toEqual(['CN1']);
    const g = latestPerMonthByCustomer([
      { dateInt: 20261020, CustomerCode: 'CN1', Quantity: 1 },
      { dateInt: 20261028, CustomerCode: 'CN1', Quantity: 2 },
      { dateInt: 20261125, CustomerCode: 'CN1', Quantity: 3 },
    ]);
    expect(g[0]?.documents.map((d) => d.maxDateInt)).toEqual([20261028, 20261125]);
    const r = chartWeekRanges(['49/2026']);
    expect(r[0]).toMatchObject({ wed: 20261202, from: 20261130, to: 20261206 });
    const p = pickCdktPerWeek(r, [{ dateInt: 20261201 }, { dateInt: 20261204 }]);
    expect(p.wednesdays).toEqual(['20261204']);
  });
});
