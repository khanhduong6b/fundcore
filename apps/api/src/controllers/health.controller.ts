import { Public } from '@fundcore/core';
import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly conn: Connection) {}

  @Public()
  @Get()
  async health(): Promise<{ ok: boolean; mongo: string; replicaSet: boolean }> {
    const db = this.conn.db;
    if (!db) return { ok: false, mongo: 'disconnected', replicaSet: false };
    const hello = (await db.admin().command({ hello: 1 })) as { setName?: string };
    return { ok: true, mongo: 'up', replicaSet: Boolean(hello.setName) };
  }
}
