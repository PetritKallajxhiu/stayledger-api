import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ALERT_SEVERITIES,
  ALERT_STATUSES,
  type ActivityListQuery,
  type AlertListQuery,
  type AlertSeverity,
  type AlertStatus,
} from '@stayledger/contracts';
import { IsIn, IsMongoId, IsOptional } from 'class-validator';
import { PageQueryDto } from '../common/http/pagination.js';

export class AlertListQueryDto extends PageQueryDto implements AlertListQuery {
  @ApiPropertyOptional({ enum: ALERT_STATUSES })
  @IsOptional()
  @IsIn(ALERT_STATUSES)
  status?: AlertStatus;

  @ApiPropertyOptional({ enum: ALERT_SEVERITIES })
  @IsOptional()
  @IsIn(ALERT_SEVERITIES)
  severity?: AlertSeverity;

  @IsOptional()
  @IsMongoId()
  propertyId?: string;
}

export class ActivityListQueryDto extends PageQueryDto implements ActivityListQuery {
  @IsOptional()
  @IsMongoId()
  propertyId?: string;
}
