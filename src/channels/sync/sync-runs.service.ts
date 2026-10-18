import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Paginated, SyncRun as SyncRunDto } from '@stayledger/contracts';
import type { Model } from 'mongoose';
import { pageWindow, toPage } from '../../common/http/pagination.js';
import type { TenantContext } from '../../common/http/request-context.js';
import { toObjectId } from '../../common/mongo/object-id.js';
import { scoped } from '../../tenancy/tenant-scope.js';
import { SyncRun, type SyncRunRecord } from '../schemas/sync-run.schema.js';
import type { SyncRunListQueryDto } from './sync-run.dto.js';
import { toSyncRunDto } from './sync-run.presenter.js';

/** Sync history (kept 90 days), newest first. */
@Injectable()
export class SyncRunsService {
  constructor(@InjectModel(SyncRun.name) private readonly runs: Model<SyncRun>) {}

  async list(tenant: TenantContext, query: SyncRunListQueryDto): Promise<Paginated<SyncRunDto>> {
    const window = pageWindow(query);
    const filter = scoped(tenant, {
      ...(query.connectionId ? { connectionId: toObjectId(query.connectionId) } : {}),
      ...(query.propertyId ? { propertyId: toObjectId(query.propertyId) } : {}),
      ...(query.status ? { status: query.status } : {}),
    });
    const [items, total] = await Promise.all([
      this.runs
        .find(filter)
        .sort({ startedAt: -1, _id: -1 })
        .skip(window.skip)
        .limit(window.pageSize)
        .lean<SyncRunRecord[]>(),
      this.runs.countDocuments(filter),
    ]);
    return toPage(items.map(toSyncRunDto), total, window);
  }
}
