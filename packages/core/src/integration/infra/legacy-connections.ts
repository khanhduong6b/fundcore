import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import mongoose from 'mongoose';
import sql from 'mssql';
import { APP_CONFIG, type AppConfig } from '../../platform';
import { SourceNotConfiguredError } from '../domain/finsupport-ports';

/** Giữ kết nối tới hệ thống cũ (mở lười, đóng khi tắt app). Chỉ dùng để đọc. */
@Injectable()
export class LegacyConnections implements OnModuleDestroy {
  private readonly log = new Logger('LegacyConnections');
  private finsupport?: Promise<mongoose.Connection>;
  private bravo?: Promise<sql.ConnectionPool>;
  private misa?: Promise<sql.ConnectionPool>;

  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  finsupportDb(): Promise<mongoose.mongo.Db> {
    if (!this.cfg.FINSUPPORT_MONGODB_URI)
      throw new SourceNotConfiguredError('finsupport Mongo', 'FINSUPPORT_MONGODB_URI');
    this.finsupport ??= mongoose
      .createConnection(this.cfg.FINSUPPORT_MONGODB_URI, {
        readPreference: 'secondaryPreferred',
        autoIndex: false,
        autoCreate: false,
      })
      .asPromise();
    return this.finsupport.then((c) => {
      if (!c.db) throw new Error('finsupport: kết nối chưa sẵn sàng');
      return c.db;
    });
  }

  bravoPool(): Promise<sql.ConnectionPool> {
    const c = this.cfg;
    if (!c.BRAVO_SQL_HOST || !c.BRAVO_SQL_DATABASE)
      throw new SourceNotConfiguredError('Bravo SQL', 'BRAVO_SQL_HOST/BRAVO_SQL_DATABASE');
    this.bravo ??= new sql.ConnectionPool({
      server: c.BRAVO_SQL_HOST,
      port: c.BRAVO_SQL_PORT,
      database: c.BRAVO_SQL_DATABASE,
      user: c.BRAVO_SQL_USER,
      password: c.BRAVO_SQL_PASSWORD,
      options: { encrypt: c.BRAVO_SQL_ENCRYPT, trustServerCertificate: true, readOnlyIntent: true },
    }).connect();
    return this.bravo;
  }

  misaPool(): Promise<sql.ConnectionPool> {
    const c = this.cfg;
    if (!c.MISA_SQL_HOST || !c.MISA_SQL_DATABASE)
      throw new SourceNotConfiguredError('Misa SQL', 'MISA_SQL_HOST/MISA_SQL_DATABASE');
    this.misa ??= new sql.ConnectionPool({
      server: c.MISA_SQL_HOST,
      port: c.MISA_SQL_PORT,
      database: c.MISA_SQL_DATABASE,
      user: c.MISA_SQL_USER,
      password: c.MISA_SQL_PASSWORD,
      options: { encrypt: c.MISA_SQL_ENCRYPT, trustServerCertificate: true, readOnlyIntent: true },
    }).connect();
    return this.misa;
  }

  async onModuleDestroy(): Promise<void> {
    try {
      if (this.finsupport) await (await this.finsupport).close();
      if (this.bravo) await (await this.bravo).close();
      if (this.misa) await (await this.misa).close();
    } catch (e) {
      this.log.warn(`Đóng kết nối legacy lỗi: ${(e as Error).message}`);
    }
  }
}

/** Thuộc tính không được coi là method của port (hook vòng đời Nest, Promise, symbol…) */
const NON_METHODS = new Set<PropertyKey>([
  'then',
  'constructor',
  'toJSON',
  'onModuleInit',
  'onApplicationBootstrap',
  'onModuleDestroy',
  'beforeApplicationShutdown',
  'onApplicationShutdown',
]);
const isNonMethod = (prop: PropertyKey) => typeof prop === 'symbol' || NON_METHODS.has(prop);

/** Port chưa cấu hình: mọi lời gọi ném SourceNotConfiguredError (báo cáo hiện thông báo rõ ràng). */
export function notConfiguredPort<T extends object>(system: string, envKey: string): T {
  return new Proxy({} as T, {
    get(_t, prop) {
      if (prop === 'system') return system;
      if (isNonMethod(prop)) return undefined;
      return () => Promise.reject(new SourceNotConfiguredError(system, envKey));
    },
  });
}

/** Bọc port: lấy kết nối lười ở lần gọi đầu, giữ nguyên interface. */
export function lazyPort<T extends object>(system: string, create: () => Promise<T>): T {
  let p: Promise<T> | undefined;
  return new Proxy({} as T, {
    get(_t, prop) {
      if (prop === 'system') return system;
      if (isNonMethod(prop)) return undefined;
      return async (...args: unknown[]) => {
        p ??= create();
        const target = (await p) as Record<PropertyKey, unknown>;
        const fn = target[prop];
        if (typeof fn !== 'function') throw new TypeError(`${system}.${String(prop)} không tồn tại`);
        return (fn as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}
