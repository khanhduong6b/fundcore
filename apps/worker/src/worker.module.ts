import { FundcoreCoreModule } from '@fundcore/core';
import { Module } from '@nestjs/common';
import { JobRegistry } from './job-registry';

@Module({
  imports: [FundcoreCoreModule.forRoot()],
  providers: [JobRegistry],
  exports: [JobRegistry],
})
export class WorkerModule {}
