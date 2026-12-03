import type { FlexReportKey, FlexReportPort, FlexRow } from '../domain/ports';

/** stage aggregate được phép gửi sang Flex (không cho $out/$merge/... => chỉ đọc) */
export const FLEX_ALLOWED_STAGES: ReadonlySet<string> = new Set(['$match', '$group', '$sort', '$project', '$limit']);

export class FlexReadOnlyViolation extends Error {
  constructor(stage: string) {
    super(`Flex adapter chỉ đọc: stage ${stage} không được phép`);
    this.name = 'FlexReadOnlyViolation';
  }
}

export function assertReadOnlyPipeline(pipeline: readonly Record<string, unknown>[]): void {
  for (const st of pipeline) {
    const keys = Object.keys(st);
    if (keys.length !== 1 || !FLEX_ALLOWED_STAGES.has(keys[0] ?? '')) throw new FlexReadOnlyViolation(keys.join(','));
  }
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/**
 * Port của TcscService.crawlFlex/callApi (finsupport): POST {FLEX_API_URL}/flex/{key} body {dateStr, pipeline}, trả `data`.
 * FLEX_API_KEY (nếu có) gửi trong header x-api-key. Không bao giờ log giá trị key.
 */
export class FlexHttpAdapter implements FlexReportPort {
  readonly system = 'FLEX' as const;
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string | undefined,
    private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike,
  ) {}

  async aggregate(
    key: FlexReportKey,
    dateStr: string,
    pipeline: readonly Record<string, unknown>[],
  ): Promise<FlexRow[]> {
    assertReadOnlyPipeline(pipeline);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers['x-api-key'] = this.apiKey;
    const res = await this.fetchImpl(`${this.baseUrl.replace(/\/+$/, '')}/flex/${key}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ dateStr, pipeline }),
    });
    if (!res.ok) throw new Error(`Flex API ${key} lỗi HTTP ${res.status}`);
    const body = (await res.json()) as { data?: unknown };
    return Array.isArray(body?.data) ? (body.data as FlexRow[]) : [];
  }
}
