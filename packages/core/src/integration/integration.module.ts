import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../platform';
import { ReferenceModule } from '../reference';
import { SyncBusinessDaysJob } from './application/sync-business-days.job';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from './domain/finsupport-ports';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FLEX_READ_PORT,
  FLEX_REPORT_PORT,
  type FlexReportPort,
  MISA_READ_PORT,
  type MisaReadPort,
} from './domain/ports';
import { BravoSqlAdapter, MssqlRunner } from './infra/bravo-sql.adapter';
import { FinsupportMongoAdapter } from './infra/finsupport-mongo.adapter';
import { FlexHttpAdapter } from './infra/flex-http.adapter';
import { FlexStubAdapter } from './infra/flex-stub.adapter';
import { LegacyConnections, lazyPort, notConfiguredPort } from './infra/legacy-connections';
import { MisaSqlAdapter } from './infra/misa-sql.adapter';

@Module({
  imports: [ReferenceModule],
  providers: [
    LegacyConnections,
    {
      provide: FLEX_READ_PORT,
      inject: [APP_CONFIG],
      useFactory: () => new FlexStubAdapter(),
    },
    {
      provide: FLEX_REPORT_PORT,
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig): FlexReportPort =>
        cfg.FLEX_MODE === 'http' && cfg.FLEX_API_URL
          ? new FlexHttpAdapter(cfg.FLEX_API_URL, cfg.FLEX_API_KEY)
          : notConfiguredPort<FlexReportPort>('FLEX', 'FLEX_MODE=http + FLEX_API_URL'),
    },
    {
      provide: FINSUPPORT_READ_PORT,
      inject: [APP_CONFIG, LegacyConnections],
      useFactory: (cfg: AppConfig, conns: LegacyConnections): FinsupportReadPort =>
        cfg.FINSUPPORT_MODE === 'mongo'
          ? lazyPort<FinsupportReadPort>(
              'FINSUPPORT',
              async () => new FinsupportMongoAdapter(await conns.finsupportDb(), cfg.FINSUPPORT_USERS_COLLECTION),
            )
          : notConfiguredPort<FinsupportReadPort>('FINSUPPORT', 'FINSUPPORT_MODE=mongo + FINSUPPORT_MONGODB_URI'),
    },
    {
      provide: BRAVO_READ_PORT,
      inject: [APP_CONFIG, LegacyConnections],
      useFactory: (cfg: AppConfig, conns: LegacyConnections): BravoReadPort =>
        cfg.BRAVO_MODE === 'sql'
          ? lazyPort<BravoReadPort>(
              'BRAVO',
              async () => new BravoSqlAdapter(new MssqlRunner(await conns.bravoPool()), cfg.BRAVO_TCAM_BRANCH_CODE),
            )
          : notConfiguredPort<BravoReadPort>('BRAVO', 'BRAVO_MODE=sql + BRAVO_SQL_*'),
    },
    {
      provide: MISA_READ_PORT,
      inject: [APP_CONFIG, LegacyConnections],
      useFactory: (cfg: AppConfig, conns: LegacyConnections): MisaReadPort =>
        cfg.MISA_MODE === 'sql'
          ? lazyPort<MisaReadPort>(
              'MISA',
              async () => new MisaSqlAdapter(await conns.misaPool(), cfg.MISA_STOCK_KEYWORD),
            )
          : notConfiguredPort<MisaReadPort>('MISA', 'MISA_MODE=sql + MISA_SQL_*'),
    },
    SyncBusinessDaysJob,
  ],
  exports: [
    FLEX_READ_PORT,
    FLEX_REPORT_PORT,
    FINSUPPORT_READ_PORT,
    BRAVO_READ_PORT,
    MISA_READ_PORT,
    SyncBusinessDaysJob,
  ],
})
export class IntegrationModule {}
