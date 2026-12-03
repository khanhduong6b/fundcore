import { describe, expect, it, vi } from 'vitest';
import { assertReadOnlyPipeline, FlexHttpAdapter, FlexReadOnlyViolation } from '../../src';

describe('FlexHttpAdapter', () => {
  it('từ chối stage ghi ($out/$merge)', () => {
    expect(() => assertReadOnlyPipeline([{ $match: { a: 1 } }, { $out: 'x' }])).toThrow(FlexReadOnlyViolation);
  });
  it('POST /flex/{key} với dateStr + pipeline, đọc data', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ ItemCode: 'AAA', ReceiptAmount: 1 }] }),
    }));
    const a = new FlexHttpAdapter('https://flex.test/v1/', 'secret', fetchImpl as never);
    const rows = await a.aggregate('ROD0040', '30/09/2026', [{ $match: { CUSTODYCD: 'X' } }]);
    expect(rows).toEqual([{ ItemCode: 'AAA', ReceiptAmount: 1 }]);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://flex.test/v1/flex/ROD0040',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'x-api-key': 'secret' }),
      }),
    );
  });
});
