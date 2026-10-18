import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  CONFLICT_STATUSES,
  type ConflictListQuery,
  type ConflictStatus,
} from '@stayledger/contracts';
import { IsIn, IsMongoId, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination.js';

export class ConflictListQueryDto extends PageQueryDto implements ConflictListQuery {
  /** Without a status, open conflicts come first. */
  @ApiPropertyOptional({ enum: CONFLICT_STATUSES })
  @IsOptional()
  @IsIn(CONFLICT_STATUSES)
  status?: ConflictStatus;

  @IsOptional()
  @IsMongoId()
  propertyId?: string;
}
