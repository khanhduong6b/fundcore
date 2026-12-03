import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ReferenceFacade } from './application/reference.facade';
import {
  ACCOUNT_MODEL,
  AccountSchema,
  BUSINESS_DAY_MODEL,
  BusinessDaySchema,
  FUND_MODEL,
  FundSchema,
  SECURITY_MODEL,
  SecuritySchema,
} from './infra/schemas/reference.schemas';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FUND_MODEL, schema: FundSchema },
      { name: SECURITY_MODEL, schema: SecuritySchema },
      { name: BUSINESS_DAY_MODEL, schema: BusinessDaySchema },
      { name: ACCOUNT_MODEL, schema: AccountSchema },
    ]),
  ],
  providers: [ReferenceFacade],
  exports: [ReferenceFacade],
})
export class ReferenceModule {}
