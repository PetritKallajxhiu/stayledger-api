import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CHANNEL_KEYS,
  type ChannelConnectionListQuery,
  type ChannelKey,
  type CreateChannelConnectionRequest,
  type TestFeedRequest,
  type UpdateChannelConnectionRequest,
} from '@stayledger/contracts';
import {
  IsBoolean,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Trim, TrimToNull } from '../../common/http/transforms.js';
import { FEED_URL_MAX_LENGTH } from '../fetching/feed-url.js';

const LABEL_MAX_LENGTH = 80;

export class CreateConnectionDto implements CreateChannelConnectionRequest {
  @IsMongoId()
  propertyId!: string;

  @ApiProperty({ enum: CHANNEL_KEYS })
  @IsIn(CHANNEL_KEYS)
  channel!: ChannelKey;

  /** The platform's calendar export link (https or webcal). Stored encrypted, never returned. */
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(FEED_URL_MAX_LENGTH)
  url!: string;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(LABEL_MAX_LENGTH)
  label?: string;
}

export class UpdateConnectionDto implements UpdateChannelConnectionRequest {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(LABEL_MAX_LENGTH)
  label?: string | null;

  /** Replaces the feed link, e.g. after the platform reset it. */
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(FEED_URL_MAX_LENGTH)
  url?: string;

  @IsOptional()
  @IsBoolean()
  paused?: boolean;
}

export class TestFeedDto implements TestFeedRequest {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(FEED_URL_MAX_LENGTH)
  url!: string;

  @ApiProperty({ enum: CHANNEL_KEYS })
  @IsIn(CHANNEL_KEYS)
  channel!: ChannelKey;
}

export class ConnectionListQueryDto implements ChannelConnectionListQuery {
  @IsOptional()
  @IsMongoId()
  propertyId?: string;
}
