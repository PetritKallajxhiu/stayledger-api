import type { Invitation, Member, Organization, PlanTier } from '@stayledger/contracts';
import { Types } from 'mongoose';
import { Invitation as InvitationModel } from '../src/organizations/schemas/invitation.schema.js';
import { addMember, createOrganization, signUpVerified, uniqueEmail } from './support/factories.js';
import { createTestApp, type TestApp } from './support/test-app.js';

const DAY_MS = 86_400_000;

describe('Organizations, members and tenant isolation', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  /** Plans cannot be changed through the API yet (no billing); set the tier directly. */
  function setPlan(org: Organization, tier: PlanTier) {
    return t.connection
      .collection('organizations')
      .updateOne({ _id: new Types.ObjectId(org.id) }, { $set: { 'plan.tier': tier } });
  }

  const invitations = () => t.connection.model<InvitationModel>(InvitationModel.name);

  it('creates a workspace on a trial plan with the creator as owner', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client, 'Ålesund Cabins & Co');
    expect(org).toMatchObject({
      name: 'Ålesund Cabins & Co',
      slug: 'alesund-cabins-co',
      timezone: 'Europe/Amsterdam',
    });
    expect(org.plan.tier).toBe('trial');
    expect(org.plan.usage).toEqual({ properties: 0, members: 1 });

    const session = await client.get('/auth/session');
    expect(session.body.memberships).toEqual([
      {
        organizationId: org.id,
        organizationName: org.name,
        organizationSlug: org.slug,
        role: 'owner',
      },
    ]);

    const invalid = await client.post('/orgs', {
      name: 'X',
      timezone: 'Mars/Olympus',
      country: 'gb',
    });
    expect(invalid.status).toBe(422);
    expect((invalid.body.errors as { field: string }[]).map((e) => e.field).sort()).toEqual([
      'country',
      'timezone',
    ]);
  });

  it('hides other tenants completely (404, not 403)', async () => {
    const alice = await signUpVerified(t, { name: 'Alice' });
    const bob = await signUpVerified(t, { name: 'Bob' });
    const aliceOrg = await createOrganization(alice.client, 'Alice Homes');

    for (const path of [``, `/members`, `/invitations`, `/onboarding`, `/alerts`, `/activity`]) {
      const response = await bob.client.get(`/orgs/${aliceOrg.id}${path}`);
      expect(response.status, path).toBe(404);
      expect(response.body.code).toBe('not_found');
    }
    expect((await bob.client.patch(`/orgs/${aliceOrg.id}`, { name: 'Hijacked' })).status).toBe(404);
    expect((await bob.client.get('/orgs/not-an-id')).status).toBe(404);
    expect((await bob.client.get('/orgs/0123456789abcdef01234567')).status).toBe(404);

    const unchanged = await alice.client.get(`/orgs/${aliceOrg.id}`);
    expect((unchanged.body as Organization).name).toBe('Alice Homes');
  });

  it('enforces role permissions', async () => {
    const owner = await signUpVerified(t, { name: 'Owner' });
    const org = await createOrganization(owner.client);
    const viewer = await addMember(t, owner.client, org.id, 'viewer');
    const manager = await addMember(t, owner.client, org.id, 'manager');

    expect((await viewer.client.get(`/orgs/${org.id}`)).status).toBe(200);
    expect((await viewer.client.patch(`/orgs/${org.id}`, { name: 'Nope' })).status).toBe(403);
    expect(
      (
        await viewer.client.post(`/orgs/${org.id}/invitations`, {
          email: uniqueEmail(),
          role: 'viewer',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await manager.client.post(`/orgs/${org.id}/invitations`, {
          email: uniqueEmail(),
          role: 'viewer',
        })
      ).status,
    ).toBe(403);
    expect((await manager.client.patch(`/orgs/${org.id}`, { name: 'Nope' })).status).toBe(403);
    expect((await owner.client.patch(`/orgs/${org.id}`, { name: 'Renamed' })).status).toBe(200);
  });

  it('runs the invitation flow end to end', async () => {
    const owner = await signUpVerified(t, { name: 'Olivia Owner' });
    const org = await createOrganization(owner.client, 'Harbour Lets');
    const invitee = await signUpVerified(t, { name: 'Ivan Invitee' });

    const created = await owner.client.post(`/orgs/${org.id}/invitations`, {
      email: invitee.email.toUpperCase(),
      role: 'manager',
    });
    expect(created.status).toBe(201);
    expect((created.body as Invitation).email).toBe(invitee.email);

    const duplicate = await owner.client.post(`/orgs/${org.id}/invitations`, {
      email: invitee.email,
      role: 'viewer',
    });
    expect(duplicate.status).toBe(409);

    const token = t.mailbox.token(invitee.email, 'invited you');
    const preview = await t.client().get(`/invitations/${token}`);
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({
      organizationName: 'Harbour Lets',
      inviterName: 'Olivia Owner',
      role: 'manager',
      accountExists: true,
    });

    // Someone else signed in cannot use the link.
    const intruder = await signUpVerified(t);
    const stolen = await intruder.client.post('/invitations/accept', { token });
    expect(stolen.status).toBe(403);
    expect(stolen.body.code).toBe('invitation_email_mismatch');

    const accepted = await invitee.client.post('/invitations/accept', { token });
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({ organizationId: org.id, role: 'manager' });
    expect((await invitee.client.get(`/orgs/${org.id}`)).status).toBe(200);
    expect((await t.client().get(`/invitations/${token}`)).status).toBe(404);

    const members = (await owner.client.get(`/orgs/${org.id}/members`)).body as Member[];
    expect(members.map((m) => m.role).sort()).toEqual(['manager', 'owner']);
  });

  it('protects role changes and the last owner', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client);
    const admin = await addMember(t, owner.client, org.id, 'admin');
    const members = (await owner.client.get(`/orgs/${org.id}/members`)).body as Member[];
    const ownerMember = members.find((m) => m.role === 'owner')!;
    const adminMember = members.find((m) => m.role === 'admin')!;

    // Admins cannot promote themselves to owner or touch the owner.
    expect(
      (await admin.client.patch(`/orgs/${org.id}/members/${adminMember.id}`, { role: 'owner' }))
        .status,
    ).toBe(403);
    expect(
      (await admin.client.patch(`/orgs/${org.id}/members/${ownerMember.id}`, { role: 'viewer' }))
        .status,
    ).toBe(403);
    expect((await admin.client.delete(`/orgs/${org.id}/members/${ownerMember.id}`)).status).toBe(
      403,
    );

    // The only owner cannot demote or remove themselves.
    const demote = await owner.client.patch(`/orgs/${org.id}/members/${ownerMember.id}`, {
      role: 'admin',
    });
    expect(demote.status).toBe(409);
    expect(demote.body.code).toBe('last_owner');
    expect((await owner.client.delete(`/orgs/${org.id}/members/${ownerMember.id}`)).status).toBe(
      409,
    );

    // Any member may leave.
    expect((await admin.client.delete(`/orgs/${org.id}/members/${adminMember.id}`)).status).toBe(
      204,
    );
    expect((await admin.client.get(`/orgs/${org.id}`)).status).toBe(404);
  });

  it('withdraws invitations once their sender is removed or demoted', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client, 'Backdoor Check');
    const removed = await addMember(t, owner.client, org.id, 'admin');
    const demoted = await addMember(t, owner.client, org.id, 'admin');
    const removedAlt = await signUpVerified(t, { name: 'Alt of removed admin' });
    const demotedAlt = await signUpVerified(t, { name: 'Alt of demoted admin' });

    // Each admin invites a second address they control before losing their role.
    for (const [admin, alt] of [
      [removed, removedAlt],
      [demoted, demotedAlt],
    ] as const) {
      const invited = await admin.client.post(`/orgs/${org.id}/invitations`, {
        email: alt.email,
        role: 'admin',
      });
      expect(invited.status).toBe(201);
    }
    const members = (await owner.client.get(`/orgs/${org.id}/members`)).body as Member[];
    const memberOf = (email: string) => members.find((m) => m.email === email)!;
    expect(
      (await owner.client.delete(`/orgs/${org.id}/members/${memberOf(removed.email).id}`)).status,
    ).toBe(204);
    expect(
      (
        await owner.client.patch(`/orgs/${org.id}/members/${memberOf(demoted.email).id}`, {
          role: 'viewer',
        })
      ).status,
    ).toBe(200);

    const listed = (await owner.client.get(`/orgs/${org.id}/invitations`)).body as Invitation[];
    expect(
      listed
        .filter((i) => [removedAlt.email, demotedAlt.email].includes(i.email))
        .map((i) => i.status),
    ).toEqual(['revoked', 'revoked']);
    for (const alt of [removedAlt, demotedAlt]) {
      const token = t.mailbox.token(alt.email, 'invited you');
      const accepted = await alt.client.post('/invitations/accept', { token });
      expect(accepted.status).toBe(404);
      expect(accepted.body.code).toBe('token_invalid');
    }

    // Even an invitation still pending (e.g. sent while the removal ran) needs a sender who may send it.
    await invitations().updateMany(
      { organizationId: new Types.ObjectId(org.id) },
      { $set: { status: 'pending' } },
    );
    const backdoor = t.mailbox.token(removedAlt.email, 'invited you');
    expect((await t.client().get(`/invitations/${backdoor}`)).status).toBe(404);
    expect((await removedAlt.client.post('/invitations/accept', { token: backdoor })).status).toBe(
      404,
    );
    expect((await removedAlt.client.get(`/orgs/${org.id}`)).status).toBe(404);
  });

  it('resends invitations only up to the resender’s role, on their authority', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client, 'Owner Offers');
    const admin = await addMember(t, owner.client, org.id, 'admin');
    const coOwner = await signUpVerified(t, { name: 'Prospective co-owner' });
    const manager = await signUpVerified(t, { name: 'Prospective manager' });
    const invite = (email: string, role: string) =>
      owner.client.post(`/orgs/${org.id}/invitations`, { email, role });
    const resend = (invitation: Invitation) =>
      admin.client.post(`/orgs/${org.id}/invitations/${invitation.id}/resend`);

    // An admin cannot invite owners, so they cannot revive an owner's lapsed owner offer either.
    const ownerOffer = (await invite(coOwner.email, 'owner')).body as Invitation;
    await invitations().updateOne(
      { _id: new Types.ObjectId(ownerOffer.id) },
      { $set: { expiresAt: new Date(t.clock.now().getTime() - DAY_MS) } },
    );
    const refused = await resend(ownerOffer);
    expect(refused.status).toBe(403);
    expect(refused.body.detail).toBe('You cannot invite someone with a role above your own.');
    const lapsed = t.mailbox.token(coOwner.email, 'invited you');
    expect((await coOwner.client.post('/invitations/accept', { token: lapsed })).status).toBe(404);

    // A role they may grant can be resent; the new link is theirs and goes when they are demoted.
    const managerOffer = (await invite(manager.email, 'manager')).body as Invitation;
    const resent = await resend(managerOffer);
    expect(resent.status).toBe(200);
    expect((resent.body as Invitation).invitedBy.name).toBe(admin.session.user.name);
    const members = (await owner.client.get(`/orgs/${org.id}/members`)).body as Member[];
    const adminMember = members.find((m) => m.email === admin.email)!;
    expect(
      (await owner.client.patch(`/orgs/${org.id}/members/${adminMember.id}`, { role: 'viewer' }))
        .status,
    ).toBe(200);
    const token = t.mailbox.token(manager.email, 'invited you');
    expect((await manager.client.post('/invitations/accept', { token })).status).toBe(404);
  });

  it('keeps members within the plan’s seats, also when invitations are resent', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client, 'Three Seats');
    await setPlan(org, 'host'); // 3 members
    const [a, b, c, d, e] = await Promise.all([1, 2, 3, 4, 5].map(() => signUpVerified(t)));
    const invite = (email: string) =>
      owner.client.post(`/orgs/${org.id}/invitations`, { email, role: 'viewer' });

    const first = (await invite(a!.email)).body as Invitation;
    expect((await invite(b!.email)).status).toBe(201);
    expect((await invite(c!.email)).status).toBe(409); // owner + 2 pending

    // Both invitations expire unanswered, freeing their seats for two others.
    await invitations().updateMany(
      { organizationId: new Types.ObjectId(org.id) },
      { $set: { expiresAt: new Date(t.clock.now().getTime() - DAY_MS) } },
    );
    expect((await invite(c!.email)).status).toBe(201);
    expect((await invite(d!.email)).status).toBe(201);
    const revived = await owner.client.post(`/orgs/${org.id}/invitations/${first.id}/resend`);
    expect(revived.status).toBe(409);
    expect(revived.body.code).toBe('plan_limit_reached');

    for (const invitee of [c!, d!]) {
      const token = t.mailbox.token(invitee.email, 'invited you');
      expect((await invitee.client.post('/invitations/accept', { token })).status).toBe(200);
    }

    // Joining is checked too: an invitation sent before a smaller plan cannot add a fourth member.
    await setPlan(org, 'trial');
    expect((await invite(e!.email)).status).toBe(201);
    await setPlan(org, 'host');
    const token = t.mailbox.token(e!.email, 'invited you');
    const over = await e!.client.post('/invitations/accept', { token });
    expect(over.status).toBe(409);
    expect(over.body.code).toBe('plan_limit_reached');
    expect((await e!.client.get(`/orgs/${org.id}`)).status).toBe(404);
    expect(((await owner.client.get(`/orgs/${org.id}/members`)).body as Member[]).length).toBe(3);
  });

  it('records activity for membership changes', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client);
    await addMember(t, owner.client, org.id, 'viewer');
    const activity = await owner.client.get(`/orgs/${org.id}/activity`);
    expect(activity.status).toBe(200);
    const types = (activity.body.items as { type: string }[]).map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(['member.invited', 'member.joined']));
  });
});
