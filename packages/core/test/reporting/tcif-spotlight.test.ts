import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import {
  incomeStatementSpotlight,
  investmentSpotlight,
  jsRound,
  spotlightPct,
} from '../../src/reporting/domain/tcif/spotlight';

const j = (a: string, c: string, v: string) => ({ AccountNumber: a, CorrespondingAccountNumber: c, DebitAmount: v });
const b = (a: string, d: string, c: string) => ({ AccountNumber: a, ClosingDebitAmount: d, ClosingCreditAmount: c });

describe('TCIF spotlight', () => {
  it('làm tròn như Math.round', () => {
    expect(jsRound(new Decimal('-2.5'), 0).toFixed()).toBe('-2');
    expect(jsRound(new Decimal('2.5'), 0).toFixed()).toBe('3');
    expect(spotlightPct(new Decimal(150), new Decimal(-100)).toFixed()).toBe('250');
    expect(spotlightPct(new Decimal(1), new Decimal(0)).toFixed()).toBe('0');
  });
  it('investment spotlight D1/D7/D14/D22', () => {
    const cur = [j('5111', '9111', '100'), j('9111', '63111', '10'), j('5115', '9112', '40'), j('9112', '6315', '15')];
    const prev = [j('5111', '9111', '80')];
    const r = investmentSpotlight([cur, prev, cur, []]);
    expect(r.get('D0')).toBeNull();
    expect(r.get('D1')?.cur.toFixed()).toBe('100');
    expect(r.get('D1')?.percent.toFixed()).toBe('25');
    expect(r.get('D14')?.cur.toFixed()).toBe('90');
    expect(r.get('D22')?.cur.toFixed()).toBe('25');
    expect(r.get('D1')?.accPercent.toFixed()).toBe('0');
  });
  it('income statement spotlight + ROAA', () => {
    const y0 = [b('112', '600', '0'), b('121', '400', '0'), b('3311', '0', '100'), b('41111', '0', '10000000')];
    const y1 = [b('112', '800', '0')];
    const r = incomeStatementSpotlight([y0, y1, [], []], [[j('9111', '4211', '90')], [], [], []]);
    expect(r.get('D8')?.values[0]?.toFixed()).toBe('1000');
    expect(r.get('D10')?.values[0]?.toFixed()).toBe('900');
    expect(r.get('D12')?.values[0]?.toFixed()).toBe('0.11');
    expect(r.get('D18')?.values[0]?.toFixed()).toBe('1000');
    expect(r.get('D19')?.values[0]?.toFixed()).toBe('0.9');
    expect(r.get('D15')?.values[0]?.toFixed()).toBe('0.1');
    expect(r.get('D15')?.values[3]?.toFixed()).toBe('0');
  });
});
