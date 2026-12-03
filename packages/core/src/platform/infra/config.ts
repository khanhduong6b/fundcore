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
  /** Flex qua API nội bộ TCSC (chỉ đọc: aggregate báo cáo/collection). off = báo cáo phụ thuộc báo lỗi rõ ràng.
   * Lịch làm việc vẫn dùng FlexStubAdapter (quy tắc T2–T6) cho tới khi có nguồn lịch thật. */
  FLEX_MODE: z.enum(['off', 'http']).default('off'),
  FLEX_API_URL: z.string().optional(),
  FLEX_API_KEY: z.string().optional(),
  /** TK lưu ký đặc biệt (finsupport hard-code userSpecial): không tính phí phân bổ. Danh sách cách nhau dấu phẩy */
  FLEX_CUSTODY_ACCOUNTS: z.string().default(''),
  /** TK lưu ký có giao dịch nằm ở Flex (ROD0040/RCI1020) – finsupport userSpecial[1] */
  FLEX_TRADE_CUSTODY_ACCOUNT: z.string().default(''),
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
  /** Misa SQL Server TCIF (chỉ đọc stored procedure/SELECT đã duyệt). MISA_MODE=off|sql */
  MISA_MODE: z.enum(['off', 'sql']).default('off'),
  MISA_SQL_HOST: z.string().optional(),
  MISA_SQL_PORT: z.coerce.number().int().positive().default(1433), // allow-number
  MISA_SQL_DATABASE: z.string().optional(),
  MISA_SQL_USER: z.string().optional(),
  MISA_SQL_PASSWORD: z.string().optional(),
  MISA_SQL_ENCRYPT: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Khoá StockCode khi lấy StockID cho Proc_INR_GetINInventoryBalanceSummary (finsupport: KCP-BIDV) */
  MISA_STOCK_KEYWORD: z.string().default('KCP-BIDV'),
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
