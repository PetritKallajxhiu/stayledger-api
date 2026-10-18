import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  SYNC_RUN_STATUSES,
  type SyncRunListQuery,
  type SyncRunStatus,
} from '@stayledger/contracts';
import { IsIn, IsMongoId, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination.js';

export class SyncRunListQueryDto extends PageQueryDto implements SyncRunListQuery {
  @IsOptional()
  @IsMongoId()
  connectionId?: string;

  @IsOptional()
  @IsMongoId()
  propertyId?: string;

  @ApiPropertyOptional({ enum: SYNC_RUN_STATUSES })
  @IsOptional()
  @IsIn(SYNC_RUN_STATUSES)
  status?: SyncRunStatus;
}
