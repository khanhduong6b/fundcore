import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../platform';
import { ReferenceModule } from '../reference';
import { SyncBusinessDaysJob } from './application/sync-business-days.job';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from './domain/finsupport-ports';
import { BRAVO_READ_PORT, type BravoReadPort, FLEX_READ_PORT } from './domain/ports';
import { BravoSqlAdapter, MssqlRunner } from './infra/bravo-sql.adapter';
import { FinsupportMongoAdapter } from './infra/finsupport-mongo.adapter';
import { FlexStubAdapter } from './infra/flex-stub.adapter';
import { LegacyConnections, lazyPort, notConfiguredPort } from './infra/legacy-connections';

@Module({
  imports: [ReferenceModule],
  providers: [
    LegacyConnections,
    {
      provide: FLEX_READ_PORT,
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig) => {
        if (cfg.FLEX_MODE === 'live') throw new Error('FLEX_MODE=live chưa được triển khai (phase 1)');
        return new FlexStubAdapter();
      },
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
    SyncBusinessDaysJob,
  ],
  exports: [FLEX_READ_PORT, FINSUPPORT_READ_PORT, BRAVO_READ_PORT, SyncBusinessDaysJob],
})
export class IntegrationModule {}
