import { Controller, Get, Headers, Param, Res } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../../common/http/request-context.js';
import { ExportCalendarService } from './export-calendar.service.js';
import { etagMatches } from './etag.js';

/**
 * Export calendars fetched by Airbnb, Booking.com, Vrbo and other platforms.
 * The token in the file name is the only credential.
 */
@ApiTags('export-feeds')
@Public()
@Controller('feeds')
export class PublicFeedsController {
  constructor(private readonly calendars: ExportCalendarService) {}

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get(':file')
  @ApiProduces('text/calendar')
  @ApiOkResponse({ description: 'iCalendar (RFC 5545) feed.' })
  @ApiNotFoundResponse({ description: 'Unknown or revoked link, or the property is archived.' })
  async download(
    @Param('file') file: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const calendar = await this.calendars.render(file);
    res.set({
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'private, max-age=300',
      ETag: calendar.etag,
      'X-Robots-Tag': 'noindex, nofollow',
    });
    if (etagMatches(ifNoneMatch, calendar.etag)) {
      res.status(304).end();
      return;
    }
    res.status(200).send(calendar.body);
  }
}
