import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3100),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI bắt buộc (replica set để dùng transaction)'),
  MONGO_AUTO_INDEX: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  BUSINESS_TZ: z.string().default('Asia/Ho_Chi_Minh'),
  AUTH_MODE: z.enum(['dev', 'oidc']).default('dev'),
  DEV_USER: z.string().default('dev@local'),
  OIDC_TENANT_ID: z.string().optional(),
  OIDC_CLIENT_ID: z.string().optional(),
  FLEX_MODE: z.enum(['stub', 'live']).default('stub'),
  JOB_SYNC_BUSINESS_DAYS_CRON: z.string().default('0 6 * * 1-5'),
});

export type AppConfig = z.infer<typeof schema>;
export const APP_CONFIG = Symbol('APP_CONFIG');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Cấu hình không hợp lệ: ${msg}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.AUTH_MODE === 'dev') {
    throw new Error('AUTH_MODE=dev không được phép khi NODE_ENV=production');
  }
  return parsed.data;
}
