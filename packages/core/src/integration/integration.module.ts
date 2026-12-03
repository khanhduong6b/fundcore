import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../platform';
import { ReferenceModule } from '../reference';
import { SyncBusinessDaysJob } from './application/sync-business-days.job';
import { FLEX_READ_PORT } from './domain/ports';
import { FlexStubAdapter } from './infra/flex-stub.adapter';

@Module({
  imports: [ReferenceModule],
  providers: [
    {
      provide: FLEX_READ_PORT,
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig) => {
        if (cfg.FLEX_MODE === 'live') throw new Error('FLEX_MODE=live chưa được triển khai (phase 1)');
        return new FlexStubAdapter();
      },
    },
    SyncBusinessDaysJob,
  ],
  exports: [FLEX_READ_PORT, SyncBusinessDaysJob],
})
export class IntegrationModule {}
