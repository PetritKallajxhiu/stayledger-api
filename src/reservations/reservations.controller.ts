import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Paginated, Reservation } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../common/http/request-context.js';
import { ParseObjectIdPipe } from '../common/mongo/object-id.js';
import { OrgScoped, RequirePermission } from '../tenancy/decorators.js';
import { CreateReservationDto, ReservationListQueryDto, UpdateReservationDto } from './dto.js';
import { ReservationsService } from './reservations.service.js';

@ApiTags('reservations')
@OrgScoped()
@Controller('orgs/:orgId/reservations')
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  /** Reservations and blocks from every source, sorted by check-in by default. */
  @RequirePermission('reservations:read')
  @Get()
  list(
    @Tenant() tenant: TenantContext,
    @Query() query: ReservationListQueryDto,
  ): Promise<Paginated<Reservation>> {
    return this.reservations.list(tenant, query);
  }

  /** Records a direct booking, owner stay or block. */
  @RequirePermission('reservations:write')
  @Post()
  create(@Tenant() tenant: TenantContext, @Body() dto: CreateReservationDto): Promise<Reservation> {
    return this.reservations.create(tenant, dto);
  }

  @RequirePermission('reservations:read')
  @Get(':reservationId')
  get(
    @Tenant() tenant: TenantContext,
    @Param('reservationId', ParseObjectIdPipe) reservationId: string,
  ): Promise<Reservation> {
    return this.reservations.get(tenant, reservationId);
  }

  /**
   * Manual entries: any field. Imported entries: guest name, guest count and
   * notes, plus `kind` for date-only platforms (kept across syncs).
   */
  @RequirePermission('reservations:write')
  @Patch(':reservationId')
  update(
    @Tenant() tenant: TenantContext,
    @Param('reservationId', ParseObjectIdPipe) reservationId: string,
    @Body() dto: UpdateReservationDto,
  ): Promise<Reservation> {
    return this.reservations.update(tenant, reservationId, dto);
  }

  /** Manual entries only. */
  @RequirePermission('reservations:write')
  @Post(':reservationId/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Tenant() tenant: TenantContext,
    @Param('reservationId', ParseObjectIdPipe) reservationId: string,
  ): Promise<Reservation> {
    return this.reservations.cancel(tenant, reservationId);
  }

  /** Manual entries only; for entries created by mistake. */
  @RequirePermission('reservations:write')
  @Delete(':reservationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Tenant() tenant: TenantContext,
    @Param('reservationId', ParseObjectIdPipe) reservationId: string,
  ): Promise<void> {
    return this.reservations.remove(tenant, reservationId);
  }
}
