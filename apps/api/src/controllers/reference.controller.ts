import type { ApiResponse, BusinessDayDto, FundDto } from '@fundcore/contracts';
import { ReferenceFacade } from '@fundcore/core';
import { BusinessDate } from '@fundcore/kernel';
import { BadRequestException, Controller, Get, Query } from '@nestjs/common';

@Controller('api/v1/reference')
export class ReferenceController {
  constructor(private readonly reference: ReferenceFacade) {}

  @Get('funds')
  async funds(): Promise<ApiResponse<FundDto[]>> {
    return { ok: true, data: await this.reference.listFunds() };
  }

  @Get('business-days')
  async businessDays(@Query('from') from?: string, @Query('to') to?: string): Promise<ApiResponse<BusinessDayDto[]>> {
    try {
      const f = from ? BusinessDate.parse(from) : BusinessDate.today();
      const t = to ? BusinessDate.parse(to) : f.addDays(30);
      return { ok: true, data: await this.reference.listBusinessDays(f, t) };
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }
}
