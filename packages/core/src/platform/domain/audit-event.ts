export interface AuditEvent {
  readonly actor: string;
  readonly action: string;
  readonly entity?: string;
  readonly target?: { type: string; id: string };
  readonly before?: unknown;
  readonly after?: unknown;
  readonly meta?: Record<string, unknown>;
}
