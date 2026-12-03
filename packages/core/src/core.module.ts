import { type DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IntegrationModule } from './integration';
import { MarketDataModule } from './marketdata';
import { loadConfig, PlatformModule } from './platform';
import { ReferenceModule } from './reference';
import { ReportingModule } from './reporting';

/** Gom các module phase 0 + kết nối Mongo. api và worker cùng import. */
@Module({})
export class FundcoreCoreModule {
  static forRoot(): DynamicModule {
    return {
      module: FundcoreCoreModule,
      imports: [
        MongooseModule.forRootAsync({
          useFactory: () => {
            const cfg = loadConfig();
            return { uri: cfg.MONGODB_URI, autoIndex: cfg.MONGO_AUTO_INDEX, retryWrites: true };
          },
        }),
        PlatformModule,
        ReferenceModule,
        MarketDataModule,
        IntegrationModule,
        ReportingModule,
      ],
      exports: [PlatformModule, ReferenceModule, MarketDataModule, IntegrationModule, ReportingModule],
    };
  }
}
