import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MarketDataFacade } from './application/marketdata.facade';
import { PRICE_MODEL, PriceSchema } from './infra/schemas/price.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: PRICE_MODEL, schema: PriceSchema }])],
  providers: [MarketDataFacade],
  exports: [MarketDataFacade],
})
export class MarketDataModule {}
