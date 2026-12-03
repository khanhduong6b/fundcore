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
  /** Nguồn dữ liệu finsupport (Mongo, chỉ đọc). off = không cấu hình, báo cáo phụ thuộc sẽ báo lỗi rõ ràng */
  FINSUPPORT_MODE: z.enum(['off', 'mongo']).default('off'),
  FINSUPPORT_MONGODB_URI: z.string().optional(),
  /** Múi giờ server finsupport dùng khi đổi Date -> YYYYMMDD (TimeUtil.getDateISO) */
  FINSUPPORT_LEGACY_TZ: z.string().default('Asia/Ho_Chi_Minh'),
  FINSUPPORT_USERS_COLLECTION: z.string().default('users'),
  /** Bravo SQL Server (chỉ SELECT/view) */
  BRAVO_MODE: z.enum(['off', 'sql']).default('off'),
  BRAVO_SQL_HOST: z.string().optional(),
  BRAVO_SQL_PORT: z.coerce.number().int().positive().default(1433), // allow-number
  BRAVO_SQL_DATABASE: z.string().optional(),
  BRAVO_SQL_USER: z.string().optional(),
  BRAVO_SQL_PASSWORD: z.string().optional(),
  BRAVO_SQL_ENCRYPT: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  BRAVO_TCAM_BRANCH_CODE: z.string().default('A02'),
  /** PDF: đường dẫn Chrome/Edge có sẵn trên máy (puppeteer-core không tải browser) */
  PDF_BROWSER_PATH: z.string().optional(),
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
