import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  type MembershipSummary,
  type OnboardingStatus,
  type Organization as OrganizationDto,
  TRIAL_DAYS,
} from '@stayledger/contracts';
import type { Connection, Model, Types } from 'mongoose';
import { ActivityService } from '../activity/activity.service.js';
import { ACTIVE_FEED } from '../channels/schemas/export-feed.schema.js';
import { AppException } from '../common/http/app-exception.js';
import type { AuthContext, TenantContext } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import { COLLECTIONS } from '../database/collections.js';
import { MembershipDirectory } from '../tenancy/membership-directory.js';
import type { CreateOrganizationDto, UpdateOrganizationDto } from './dto.js';
import { EntitlementsService } from './entitlements.service.js';
import { Membership } from './schemas/membership.schema.js';
import { Organization, type OrganizationRecord } from './schemas/organization.schema.js';

const DAY_MS = 86_400_000;

export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'workspace';
}

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(
    @InjectModel(Organization.name) private readonly organizations: Model<Organization>,
    @InjectModel(Membership.name) private readonly memberships: Model<Membership>,
    @InjectConnection() private readonly connection: Connection,
    private readonly entitlements: EntitlementsService,
    private readonly directory: MembershipDirectory,
    private readonly activity: ActivityService,
    private readonly clock: Clock,
  ) {}

  listForUser(auth: AuthContext): Promise<MembershipSummary[]> {
    return this.directory.listForUser(auth.user.id);
  }

  /** Creates a workspace on a trial plan with the creator as owner. */
  async create(auth: AuthContext, dto: CreateOrganizationDto): Promise<OrganizationDto> {
    const now = this.clock.now();
    const organization = await this.insertWithUniqueSlug({
      name: dto.name,
      timezone: dto.timezone,
      country: dto.country,
      plan: { tier: 'trial', trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * DAY_MS) },
      hasDemoData: false,
      createdBy: toObjectId(auth.user.id),
    });
    try {
      await this.memberships.create({
        organizationId: organization._id,
        userId: toObjectId(auth.user.id),
        role: 'owner',
      });
    } catch (error) {
      // Without its owner membership the workspace would be unreachable; undo it.
      await this.organizations.deleteOne({ _id: organization._id });
      throw error;
    }
    this.logger.log({ organizationId: organization._id.toHexString() }, 'Organization created');
    return this.toDto(organization);
  }

  async get(tenant: TenantContext): Promise<OrganizationDto> {
    return this.toDto(await this.load(tenant.organizationObjectId));
  }

  async update(tenant: TenantContext, dto: UpdateOrganizationDto): Promise<OrganizationDto> {
    const updated = await this.organizations
      .findByIdAndUpdate(
        tenant.organizationObjectId,
        { $set: { ...dto } },
        { returnDocument: 'after' },
      )
      .lean<OrganizationRecord>();
    if (!updated) throw AppException.notFound('Workspace');
    await this.activity.byMember(tenant, {
      type: 'organization.updated',
      summary: 'Workspace settings updated',
      entity: { type: 'organization', id: updated._id },
    });
    return this.toDto(updated);
  }

  /** Setup checklist computed from real data, so it never drifts from what exists. */
  async onboarding(tenant: TenantContext): Promise<OnboardingStatus> {
    const organizationId = tenant.organizationObjectId;
    const has = async (collection: string, filter: object = {}) =>
      (await this.connection
        .collection(collection)
        .countDocuments({ organizationId, ...filter }, { limit: 1 })) > 0;
    const [property, channel, exportFeed, compliance, invited, members] = await Promise.all([
      has(COLLECTIONS.properties),
      has(COLLECTIONS.connections),
      // Deleted (retired) feeds no longer count, though they are kept for a grace period.
      has(COLLECTIONS.exportFeeds, ACTIVE_FEED),
      has(COLLECTIONS.compliance, { jurisdiction: { $ne: null } }),
      has(COLLECTIONS.invitations),
      this.memberships.countDocuments({ organizationId }),
    ]);
    const steps: OnboardingStatus['steps'] = [
      { key: 'property', done: property },
      { key: 'channel', done: channel },
      { key: 'export', done: exportFeed },
      { key: 'compliance', done: compliance },
      { key: 'team', done: invited || members > 1 },
    ];
    return { steps, essentialsComplete: property && channel && exportFeed };
  }

  async setDemoFlag(organizationId: Types.ObjectId, hasDemoData: boolean): Promise<void> {
    await this.organizations.updateOne({ _id: organizationId }, { $set: { hasDemoData } });
  }

  async load(organizationId: Types.ObjectId): Promise<OrganizationRecord> {
    const organization = await this.organizations
      .findById(organizationId)
      .lean<OrganizationRecord>();
    if (!organization) throw AppException.notFound('Workspace');
    return organization;
  }

  async toDto(organization: OrganizationRecord): Promise<OrganizationDto> {
    return {
      id: organization._id.toHexString(),
      name: organization.name,
      slug: organization.slug,
      timezone: organization.timezone,
      country: organization.country,
      plan: await this.entitlements.summary(organization),
      hasDemoData: organization.hasDemoData,
      createdAt: organization.createdAt.toISOString(),
    };
  }

  private async insertWithUniqueSlug(
    data: Omit<Organization, 'slug' | 'createdAt' | 'updatedAt'>,
  ): Promise<OrganizationRecord> {
    const base = slugify(data.name);
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 7)}`;
      try {
        const created = await this.organizations.create({ ...data, slug });
        return created.toObject<OrganizationRecord>();
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
    throw AppException.conflict('Could not allocate a workspace address. Try a different name.');
  }
}
