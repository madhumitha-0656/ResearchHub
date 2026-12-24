import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  users,
  researcherProfiles,
  academicQualifications,
  researchProjects,
  projectMembers,
  projectMilestones,
  collaborations,
  collaborationInvitations,
  researchPapers,
  paperAuthors,
  paperVersions,
  researchSubmissions,
  reviewerFeedback,
  datasets,
  datasetVersions,
  mentors,
  messages,
  notifications,
  publications,
  userSettings,
  activityLog,
} from '../db/schema.ts';
import { getOrCreateUserWithSampleData } from '../db/seed.ts';
import { normalizeRole, requireAuth, requireRole, type AuthRequest, type UserRole } from '../middleware/auth.ts';
import {
  computeProfileCompletion,
  createUserNotification,
  getExtension,
  handleDbError,
  logUserActivity,
  parseNumericId,
  sanitizeDownloadFilename,
} from './helpers.ts';
import { searchExternalDatasets } from './discovery.ts';
import phase26Router, { publicLibraryRouter } from './phase2-6-routes.ts';

const ALLOWED_PAPER_EXT = new Set(['.pdf']);
const ALLOWED_DATASET_EXT = new Set(['.csv', '.json', '.tsv', '.txt', '.xlsx', '.zip', '.pdf']);
const ALLOWED_DOC_EXT = new Set(['.pdf', '.csv', '.json', '.txt', '.docx']);
const ALLOWED_AVATAR_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const AVATAR_MIME_BY_EXT = new Map<string, string>([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
]);
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ORCID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES },
});

const router = Router();

// Public health check
router.get('/health', (_req, res) => {
  res.json({ ok: true });
});

// Public Dataset Discovery (OpenAIRE Graph v2 & Zenodo — no private user data exposed)
router.get('/discovery/datasets', async (req, res) => {
  try {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const rawDomain = typeof req.query.domain === 'string' ? req.query.domain.slice(0, 80) : 'All';
    const rawSource = typeof req.query.source === 'string' ? req.query.source : 'all';
    const rawAccess = typeof req.query.access === 'string' ? req.query.access : 'all';
    const pageNum = Number(req.query.page ?? 1);
    const sizeNum = Number(req.query.pageSize ?? 12);

    const source = rawSource === 'openaire' || rawSource === 'zenodo' ? rawSource : 'all';
    const access =
      rawAccess === 'open' || rawAccess === 'restricted' || rawAccess === 'closed'
        ? rawAccess
        : 'all';
    const page = Number.isInteger(pageNum) && pageNum >= 1 && pageNum <= 50 ? pageNum : 1;
    const pageSize = Number.isInteger(sizeNum) && sizeNum >= 4 && sizeNum <= 24 ? sizeNum : 12;

    const result = await searchExternalDatasets({
      query: rawQ,
      domain: rawDomain || 'All',
      source,
      access,
      page,
      pageSize,
    });
    res.json(result);
  } catch (error) {
    handleDbError(res, 'Dataset discovery failed', error);
  }
});

// Public read-only External Research Library (OpenAlex, Crossref, OpenAIRE, Europe PMC, arXiv, Zenodo)
router.use(publicLibraryRouter);

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '';
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

function normalizeOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function isDevPreviewHost(origin: string): boolean {
  try {
    return /^ais-dev-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(new URL(origin).hostname);
  } catch {
    return false;
  }
}

function getRequestOrigin(req: { protocol?: string; get: (h: string) => string | undefined }): string | null {
  const rawHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0]?.trim();
  if (!rawHost || !/^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost)) return null;
  const rawProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0]?.trim().toLowerCase();
  const proto = rawProto === 'http' ? 'http' : 'https';
  return normalizeOrigin(`${proto}://${rawHost}`);
}

function resolvePublicInviteOrigin(req: { protocol?: string; get: (h: string) => string | undefined }): {
  origin: string;
  warning: string | null;
} {
  const publicEnv = normalizeOrigin(process.env['PUBLIC_APP_URL']);
  if (publicEnv) {
    return {
      origin: publicEnv,
      warning: isDevPreviewHost(publicEnv)
        ? 'PUBLIC_APP_URL points to an owner-only development preview domain. Set it to your shared or published URL before inviting teammates.'
        : null,
    };
  }

  const reqOrigin = getRequestOrigin(req);
  if (reqOrigin && !isDevPreviewHost(reqOrigin)) {
    return { origin: reqOrigin, warning: null };
  }

  const appEnv = normalizeOrigin(process.env['APP_URL']);
  if (appEnv && !isDevPreviewHost(appEnv)) {
    return { origin: appEnv, warning: null };
  }

  const devOrigin = reqOrigin || appEnv;
  if (devOrigin && isDevPreviewHost(devOrigin)) {
    const parsed = new URL(devOrigin);
    const sharedOrigin = `${parsed.protocol}//${parsed.hostname.replace(/^ais-dev-/i, 'ais-pre-')}`;
    return {
      origin: sharedOrigin,
      warning:
        'Using the shared preview URL because this session is on an owner-only dev URL and PUBLIC_APP_URL is not set. Confirm the app is shared/published and set PUBLIC_APP_URL for a custom deployment.',
    };
  }

  return { origin: 'http://localhost:3000', warning: null };
}

function buildInviteUrl(
  req: { protocol?: string; get: (h: string) => string | undefined },
  token: string
): { inviteUrl: string; inviteUrlWarning: string | null } {
  const { origin, warning } = resolvePublicInviteOrigin(req);
  return {
    inviteUrl: `${origin}/?invite=${encodeURIComponent(token)}`,
    inviteUrlWarning: warning,
  };
}

async function queryRegisteredDirectory(params: {
  viewerUserId: number | null;
  includeNetwork: boolean;
  q?: string;
  domain?: string;
  institution?: string;
}) {
  const allowedVisibilities = params.includeNetwork ? ['Public', 'Academic Network'] : ['Public'];
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      role: users.role,
      accountStatus: users.accountStatus,
      fullName: researcherProfiles.fullName,
      designation: researcherProfiles.designation,
      institution: researcherProfiles.institution,
      department: researcherProfiles.department,
      researchDomains: researcherProfiles.researchDomains,
      researchInterests: researcherProfiles.researchInterests,
      orcidId: researcherProfiles.orcidId,
      avatarUrl: researcherProfiles.avatarUrl,
      biography: researcherProfiles.biography,
      profileVisibility: userSettings.profileVisibility,
      orcidPublicSync: userSettings.orcidPublicSync,
      showEmailInDirectory: userSettings.showEmailInDirectory,
    })
    .from(users)
    .innerJoin(researcherProfiles, eq(researcherProfiles.userId, users.id))
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.accountStatus, 'Active'))
    .orderBy(asc(researcherProfiles.fullName));

  const visible = rows.filter((r) => {
    const vis = r.profileVisibility ?? 'Academic Network';
    if (!allowedVisibilities.includes(vis)) return false;
    return true;
  });

  const ids = visible.map((r) => r.userId);
  const [pubCounts, memberCounts] = ids.length
    ? await Promise.all([
        db
          .select({ userId: publications.userId, cnt: sql<number>`count(*)::int` })
          .from(publications)
          .where(inArray(publications.userId, ids))
          .groupBy(publications.userId),
        db
          .select({ userId: projectMembers.userId, cnt: sql<number>`count(*)::int` })
          .from(projectMembers)
          .where(inArray(projectMembers.userId, ids))
          .groupBy(projectMembers.userId),
      ])
    : [[], []];

  const pubMap = new Map<number, number>(pubCounts.map((p) => [p.userId, Number(p.cnt)]));
  const memMap = new Map<number, number>(
    memberCounts.filter((m) => m.userId !== null).map((m) => [m.userId as number, Number(m.cnt)])
  );

  const qNorm = (params.q ?? '').trim().toLowerCase();
  const domainNorm = (params.domain ?? '').trim().toLowerCase();
  const instNorm = (params.institution ?? '').trim().toLowerCase();

  return visible
    .filter((r) => {
      if (domainNorm && domainNorm !== 'all') {
        const hay = `${r.researchDomains} ${r.researchInterests}`.toLowerCase();
        if (!hay.includes(domainNorm)) return false;
      }
      if (instNorm) {
        if (!r.institution.toLowerCase().includes(instNorm)) return false;
      }
      if (qNorm) {
        const hay = [
          r.fullName,
          r.designation,
          r.institution,
          r.department,
          r.researchDomains,
          r.researchInterests,
          r.biography,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    })
    .map((r) => {
      const isSelf = params.viewerUserId !== null && r.userId === params.viewerUserId;
      const vis = r.profileVisibility ?? 'Academic Network';
      const allowEmail = isSelf || Boolean(r.showEmailInDirectory);
      const allowOrcid = isSelf || (r.orcidPublicSync ?? true);
      return {
        id: r.userId,
        userId: r.userId,
        role: normalizeRole(r.role),
        fullName: r.fullName,
        designation: r.designation,
        institution: r.institution,
        department: r.department,
        domain: r.researchDomains.split(',')[0]?.trim() || 'Interdisciplinary',
        interests: r.researchInterests,
        orcidId: allowOrcid ? r.orcidId : '',
        email: allowEmail ? r.email : '',
        avatarUrl: r.avatarUrl,
        publicationsCount: pubMap.get(r.userId) ?? 0,
        sharedProjectsCount: memMap.get(r.userId) ?? 0,
        biography: r.biography,
        profileVisibility: vis,
        isSelf,
      };
    });
}

async function queryResearcherFullProfile(params: {
  targetUserId: number;
  viewerUserId: number | null;
  viewerRole: UserRole | null;
}) {
  const [row] = await db
    .select({
      userId: users.id,
      email: users.email,
      role: users.role,
      accountStatus: users.accountStatus,
      fullName: researcherProfiles.fullName,
      designation: researcherProfiles.designation,
      institution: researcherProfiles.institution,
      department: researcherProfiles.department,
      researchDomains: researcherProfiles.researchDomains,
      researchInterests: researcherProfiles.researchInterests,
      skills: researcherProfiles.skills,
      experience: researcherProfiles.experience,
      orcidId: researcherProfiles.orcidId,
      avatarUrl: researcherProfiles.avatarUrl,
      biography: researcherProfiles.biography,
      profileVisibility: userSettings.profileVisibility,
      orcidPublicSync: userSettings.orcidPublicSync,
      showEmailInDirectory: userSettings.showEmailInDirectory,
    })
    .from(users)
    .innerJoin(researcherProfiles, eq(researcherProfiles.userId, users.id))
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.id, params.targetUserId))
    .limit(1);

  if (!row || row.accountStatus !== 'Active') return null;

  const isSelf = params.viewerUserId !== null && params.viewerUserId === row.userId;
  const isAdmin = params.viewerRole === 'ADMIN';
  const vis = row.profileVisibility ?? 'Academic Network';

  let allowed = false;
  if (isSelf || isAdmin) {
    allowed = true;
  } else if (vis === 'Public') {
    allowed = true;
  } else if (vis === 'Academic Network' && params.viewerUserId !== null) {
    allowed = true;
  } else if (vis === 'Private' && params.viewerUserId !== null) {
    // Allow viewing if the two researchers collaborate on a shared project
    const [targetMemberships, viewerMemberships] = await Promise.all([
      db.select({ projectId: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.userId, row.userId)),
      db.select({ projectId: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.userId, params.viewerUserId)),
    ]);
    const viewerProjSet = new Set(viewerMemberships.map((m) => m.projectId));
    allowed = targetMemberships.some((m) => viewerProjSet.has(m.projectId));
  }

  if (!allowed) return null;

  const [quals, pubs, targetMemberships] = await Promise.all([
    db
      .select({
        id: academicQualifications.id,
        degree: academicQualifications.degree,
        field: academicQualifications.field,
        institution: academicQualifications.institution,
        year: academicQualifications.year,
        honors: academicQualifications.honors,
      })
      .from(academicQualifications)
      .where(eq(academicQualifications.userId, row.userId))
      .orderBy(desc(academicQualifications.year)),
    db
      .select({
        id: publications.id,
        title: publications.title,
        venue: publications.venue,
        venueType: publications.venueType,
        publishedDate: publications.publishedDate,
        doi: publications.doi,
        authorsText: publications.authorsText,
        domain: publications.domain,
        citationCount: publications.citationCount,
      })
      .from(publications)
      .where(eq(publications.userId, row.userId))
      .orderBy(desc(publications.publishedDate)),
    db
      .select({
        projectId: projectMembers.projectId,
        role: projectMembers.role,
        contributionNote: projectMembers.contributionNote,
        projectTitle: researchProjects.title,
        domain: researchProjects.domain,
        projectOwnerId: researchProjects.userId,
        isSample: researchProjects.isSample,
      })
      .from(projectMembers)
      .innerJoin(researchProjects, eq(researchProjects.id, projectMembers.projectId))
      .where(eq(projectMembers.userId, row.userId)),
  ]);

  // Only expose contributions on shared projects (or own projects if self/admin)
  let sharedProjectIds = new Set<number>();
  if (params.viewerUserId !== null && !isSelf && !isAdmin) {
    const viewerMemberships = await db
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(eq(projectMembers.userId, params.viewerUserId));
    sharedProjectIds = new Set(viewerMemberships.map((m) => m.projectId));
  }

  const contributions = targetMemberships
    .filter((m) => {
      if (m.isSample && !isSelf && !isAdmin) return false;
      if (isSelf || isAdmin) return true;
      return sharedProjectIds.has(m.projectId);
    })
    .map((m) => ({
      projectId: m.projectId,
      projectTitle: m.projectTitle,
      domain: m.domain,
      role: m.role,
      contributionNote: m.contributionNote,
    }));

  const allowEmail = isSelf || isAdmin || Boolean(row.showEmailInDirectory);
  const allowOrcid = isSelf || isAdmin || (row.orcidPublicSync ?? true);

  return {
    id: row.userId,
    userId: row.userId,
    role: normalizeRole(row.role),
    fullName: row.fullName,
    designation: row.designation,
    institution: row.institution,
    department: row.department,
    domain: row.researchDomains.split(',')[0]?.trim() || 'Interdisciplinary',
    researchDomains: row.researchDomains,
    interests: row.researchInterests,
    skills: row.skills,
    experience: row.experience,
    orcidId: allowOrcid ? row.orcidId : '',
    email: allowEmail ? row.email : '',
    avatarUrl: row.avatarUrl,
    publicationsCount: pubs.length,
    sharedProjectsCount: targetMemberships.length,
    biography: row.biography,
    profileVisibility: vis,
    isSelf,
    qualifications: quals,
    publications: pubs,
    contributions,
  };
}

// Public Researcher Directory (ONLY opted-in "Public" active profiles; zero private data)
router.get('/public/researchers', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const domain = typeof req.query.domain === 'string' ? req.query.domain.slice(0, 80) : '';
    const institution = typeof req.query.institution === 'string' ? req.query.institution.slice(0, 120) : '';
    const results = await queryRegisteredDirectory({
      viewerUserId: null,
      includeNetwork: false,
      q,
      domain,
      institution,
    });
    res.json(results);
  } catch (error) {
    handleDbError(res, 'Public directory fetch failed', error);
  }
});

router.get('/public/researchers/:userId', async (req, res) => {
  try {
    const targetUserId = parseNumericId(req.params.userId);
    if (!targetUserId) {
      res.status(400).json({ error: 'Invalid researcher ID.' });
      return;
    }
    const profile = await queryResearcherFullProfile({
      targetUserId,
      viewerUserId: null,
      viewerRole: null,
    });
    if (!profile) {
      res.status(404).json({ error: 'Public researcher profile not found.' });
      return;
    }
    res.json(profile);
  } catch (error) {
    handleDbError(res, 'Public researcher profile fetch failed', error);
  }
});

// Public Collaboration Invitation Preview (safe preview for ?invite=<token>)
router.get('/public/invitations/:token', async (req, res) => {
  try {
    const token = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!token || token.length < 16 || token.length > 128) {
      res.status(404).json({ error: 'Invitation link is invalid.' });
      return;
    }
    const [inv] = await db
      .select({
        inviteToken: collaborationInvitations.inviteToken,
        senderUserId: collaborationInvitations.senderUserId,
        userId: collaborationInvitations.userId,
        counterpartName: collaborationInvitations.counterpartName,
        counterpartEmail: collaborationInvitations.counterpartEmail,
        projectTitle: collaborationInvitations.projectTitle,
        domain: collaborationInvitations.domain,
        proposedRole: collaborationInvitations.proposedRole,
        message: collaborationInvitations.message,
        status: collaborationInvitations.status,
        expiresAt: collaborationInvitations.expiresAt,
      })
      .from(collaborationInvitations)
      .where(eq(collaborationInvitations.inviteToken, token))
      .limit(1);

    if (!inv || !inv.inviteToken) {
      res.status(404).json({ error: 'Invitation link not found or revoked.' });
      return;
    }

    const senderId = inv.senderUserId ?? inv.userId;
    const [senderProfile] = await db
      .select({ fullName: researcherProfiles.fullName, institution: researcherProfiles.institution })
      .from(researcherProfiles)
      .where(eq(researcherProfiles.userId, senderId))
      .limit(1);

    const expired = Boolean(inv.expiresAt && inv.expiresAt.getTime() < Date.now());
    res.json({
      token: inv.inviteToken,
      senderName: senderProfile?.fullName || 'ResearchHub Researcher',
      senderInstitution: senderProfile?.institution || '',
      recipientName: inv.counterpartName,
      recipientEmail: maskEmail(inv.counterpartEmail),
      projectTitle: inv.projectTitle,
      domain: inv.domain,
      proposedRole: inv.proposedRole,
      message: inv.message,
      status: inv.status,
      expiresAt: inv.expiresAt ? inv.expiresAt.toISOString() : null,
      expired,
    });
  } catch (error) {
    handleDbError(res, 'Invitation preview failed', error);
  }
});

// Require Firebase ID token & resolve PostgreSQL user on all remaining /api routes
router.use(requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? 'researcher@university.edu';
    const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
    const user = await getOrCreateUserWithSampleData(uid, email, name);
    if (user.accountStatus === 'Suspended') {
      res.status(403).json({ error: 'Your account has been suspended. Please contact an administrator.' });
      return;
    }
    const [profileRow] = await db
      .select({ fullName: researcherProfiles.fullName })
      .from(researcherProfiles)
      .where(eq(researcherProfiles.userId, user.id))
      .limit(1);
    req.dbUserId = user.id;
    req.dbUserRole = normalizeRole(user.role);
    req.dbUserEmail = user.email;
    req.dbUserStatus = user.accountStatus;
    req.dbUserName = profileRow?.fullName || name || email.split('@')[0] || 'Researcher';
    next();
  } catch (error) {
    handleDbError(res, 'User provisioning failed', error);
  }
});

router.get('/auth/me', (req: AuthRequest, res) => {
  res.json({
    id: req.dbUserId,
    email: req.dbUserEmail,
    role: req.dbUserRole,
    accountStatus: req.dbUserStatus,
    fullName: req.dbUserName,
  });
});

// Backend-enforced RBAC verification endpoint (Phase 1 — no Admin UI built yet)
router.get('/admin/overview', requireRole('ADMIN'), async (_req: AuthRequest, res) => {
  try {
    const [[userAgg], [activeAgg], [projAgg], [invAgg]] = await Promise.all([
      db.select({ cnt: sql<number>`count(*)::int` }).from(users),
      db.select({ cnt: sql<number>`count(*)::int` }).from(users).where(eq(users.accountStatus, 'Active')),
      db.select({ cnt: sql<number>`count(*)::int` }).from(researchProjects),
      db.select({ cnt: sql<number>`count(*)::int` }).from(collaborationInvitations).where(eq(collaborationInvitations.status, 'Pending')),
    ]);
    res.json({
      totalUsers: Number(userAgg?.cnt ?? 0),
      activeUsers: Number(activeAgg?.cnt ?? 0),
      totalProjects: Number(projAgg?.cnt ?? 0),
      pendingInvitations: Number(invAgg?.cnt ?? 0),
    });
  } catch (error) {
    handleDbError(res, 'Admin overview failed', error);
  }
});

// Authenticated Researcher Directory (Public + Academic Network opted-in active users)
router.get('/directory/researchers', async (req: AuthRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const domain = typeof req.query.domain === 'string' ? req.query.domain.slice(0, 80) : '';
    const institution = typeof req.query.institution === 'string' ? req.query.institution.slice(0, 120) : '';
    const results = await queryRegisteredDirectory({
      viewerUserId: req.dbUserId!,
      includeNetwork: true,
      q,
      domain,
      institution,
    });
    res.json(results);
  } catch (error) {
    handleDbError(res, 'Researcher directory fetch failed', error);
  }
});

router.get('/researchers/:userId/profile', async (req: AuthRequest, res) => {
  try {
    const targetUserId = parseNumericId(req.params.userId);
    if (!targetUserId) {
      res.status(400).json({ error: 'Invalid researcher ID.' });
      return;
    }
    const profile = await queryResearcherFullProfile({
      targetUserId,
      viewerUserId: req.dbUserId!,
      viewerRole: req.dbUserRole ?? 'RESEARCHER',
    });
    if (!profile) {
      res.status(404).json({ error: 'Researcher profile is not accessible or does not exist.' });
      return;
    }
    res.json(profile);
  } catch (error) {
    handleDbError(res, 'Researcher profile fetch failed', error);
  }
});

async function verifyOwnedProjectId(userId: number, projectId: number | null | undefined): Promise<boolean> {
  if (!projectId) return true;
  const rows = await db
    .select({ id: researchProjects.id })
    .from(researchProjects)
    .where(and(eq(researchProjects.id, projectId), eq(researchProjects.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

async function getProjectAccess(
  userId: number,
  _role: UserRole | undefined,
  projectId: number
): Promise<'owner' | 'member' | 'none'> {
  const [proj] = await db
    .select({ id: researchProjects.id, ownerId: researchProjects.userId })
    .from(researchProjects)
    .where(eq(researchProjects.id, projectId))
    .limit(1);
  if (!proj) return 'none';
  if (proj.ownerId === userId) return 'owner';
  const [mem] = await db
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);
  return mem ? 'member' : 'none';
}

async function getAccessibleProjectIds(userId: number): Promise<{ ownedIds: number[]; sharedIds: number[] }> {
  const [ownedRows, memberRows] = await Promise.all([
    db.select({ id: researchProjects.id }).from(researchProjects).where(eq(researchProjects.userId, userId)),
    db.select({ projectId: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.userId, userId)),
  ]);
  const ownedIds = ownedRows.map((r) => r.id);
  const ownedSet = new Set(ownedIds);
  const sharedIds = Array.from(new Set(memberRows.map((m) => m.projectId).filter((id) => !ownedSet.has(id))));
  return { ownedIds, sharedIds };
}

function getTrailingMonths(count: number): Array<{ year: number; monthIndex: number; label: string; key: string }> {
  const now = new Date();
  const result: Array<{ year: number; monthIndex: number; label: string; key: string }> = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const label = d.toLocaleDateString('en-US', { month: 'short' });
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    result.push({ year: d.getFullYear(), monthIndex: d.getMonth(), label, key });
  }
  return result;
}

function toMonthKey(input: string | Date | null | undefined): string | null {
  if (!input) return null;
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function safeJsonParse(raw: string): Array<{ status: string; date: string; note: string; actor: string }> {
  try {
    const val = JSON.parse(raw);
    return Array.isArray(val) ? val : [];
  } catch {
    return [];
  }
}

// ==================== DASHBOARD & ANALYTICS ====================

router.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [
      projectRows,
      paperRows,
      submissionRows,
      collabRows,
      datasetRows,
      notifRows,
      activityRows,
      pubRows,
      feedbackRows,
    ] = await Promise.all([
      db.select({
        id: researchProjects.id,
        title: researchProjects.title,
        description: researchProjects.description,
        objectives: researchProjects.objectives,
        domain: researchProjects.domain,
        methodology: researchProjects.methodology,
        leaderName: researchProjects.leaderName,
        startDate: researchProjects.startDate,
        expectedEndDate: researchProjects.expectedEndDate,
        progress: researchProjects.progress,
        status: researchProjects.status,
        supportingDocName: researchProjects.supportingDocName,
        supportingDocSize: researchProjects.supportingDocSize,
        archived: researchProjects.archived,
        isSample: researchProjects.isSample,
        createdAt: researchProjects.createdAt,
        updatedAt: researchProjects.updatedAt,
      }).from(researchProjects).where(eq(researchProjects.userId, userId)).orderBy(desc(researchProjects.updatedAt)),
      db.select({
        id: researchPapers.id,
        title: researchPapers.title,
        domain: researchPapers.domain,
        status: researchPapers.status,
        createdAt: researchPapers.createdAt,
      }).from(researchPapers).where(eq(researchPapers.userId, userId)),
      db.select().from(researchSubmissions).where(eq(researchSubmissions.userId, userId)).orderBy(desc(researchSubmissions.updatedAt)),
      db.select({ id: collaborations.id }).from(collaborations).where(eq(collaborations.userId, userId)),
      db.select({ id: datasets.id, createdAt: datasets.createdAt }).from(datasets).where(eq(datasets.userId, userId)),
      db.select({ id: notifications.id, isRead: notifications.isRead }).from(notifications).where(eq(notifications.userId, userId)),
      db.select().from(activityLog).where(eq(activityLog.userId, userId)).orderBy(desc(activityLog.createdAt)).limit(10),
      db.select({ id: publications.id }).from(publications).where(eq(publications.userId, userId)),
      db.select().from(reviewerFeedback).where(eq(reviewerFeedback.userId, userId)),
    ]);

    const activeProjectsList = projectRows.filter((p) => !p.archived);
    const projectIds = activeProjectsList.map((p) => p.id);
    const milestoneRows = projectIds.length
      ? await db.select().from(projectMilestones).where(inArray(projectMilestones.projectId, projectIds))
      : [];

    const paperTitleMap = new Map(paperRows.map((p) => [p.id, { title: p.title, domain: p.domain }]));
    const pendingReviewStatuses = new Set(['Submitted', 'Under Initial Review', 'Under Peer Review', 'Revision Required', 'Resubmitted']);

    const deadlines: Array<{
      id: string;
      title: string;
      type: string;
      dueDate: string;
      targetModule: string;
      targetId: number | null;
    }> = [];

    for (const m of milestoneRows) {
      if (!m.completed && m.dueDate) {
        deadlines.push({
          id: `ms-${m.id}`,
          title: m.title,
          type: 'Milestone',
          dueDate: m.dueDate,
          targetModule: 'projects',
          targetId: m.projectId,
        });
      }
    }
    for (const fb of feedbackRows) {
      if (!fb.isResolved && fb.revisionDeadline) {
        deadlines.push({
          id: `fb-${fb.id}`,
          title: `Revision due: ${paperTitleMap.get(fb.paperId)?.title ?? 'Manuscript'}`,
          type: 'Revision',
          dueDate: fb.revisionDeadline,
          targetModule: 'feedback',
          targetId: fb.submissionId,
        });
      }
    }
    deadlines.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    // Proper YYYY-MM comparison over the trailing 6 months
    const trailingSix = getTrailingMonths(6);
    const activitySeries = trailingSix.map(({ label, key }) => {
      const pCount = activeProjectsList.filter((p) => {
        const startKey = toMonthKey(p.startDate);
        return startKey !== null && startKey <= key;
      }).length;
      const sCount = submissionRows.filter((s) => toMonthKey(s.submissionDate) === key).length;
      const draftCount = paperRows.filter((p) => p.status === 'Draft' && toMonthKey(p.createdAt) === key).length;
      const dCount = datasetRows.filter((ds) => toMonthKey(ds.createdAt) === key).length;
      return {
        month: label,
        projects: pCount,
        papers: sCount + draftCount,
        datasets: dCount,
      };
    });

    res.json({
      stats: {
        totalProjects: activeProjectsList.length,
        activeProjects: activeProjectsList.filter((p) => p.status === 'Active' || p.status === 'Under Review').length,
        completedProjects: activeProjectsList.filter((p) => p.status === 'Completed').length,
        papersSubmitted: submissionRows.length,
        publishedPapers: pubRows.length,
        pendingReviews: submissionRows.filter((s) => pendingReviewStatuses.has(s.status)).length,
        collaborations: collabRows.length,
        totalDatasets: datasetRows.length,
        unreadNotifications: notifRows.filter((n) => !n.isRead).length,
      },
      recentProjects: activeProjectsList.slice(0, 5),
      submissions: submissionRows.map((s) => ({
        ...s,
        paperTitle: paperTitleMap.get(s.paperId)?.title ?? 'Research Manuscript',
        paperDomain: paperTitleMap.get(s.paperId)?.domain ?? 'General',
        statusHistory: safeJsonParse(s.statusHistoryJson),
      })),
      activities: activityRows,
      deadlines: deadlines.slice(0, 6),
      activitySeries,
    });
  } catch (error) {
    handleDbError(res, 'Dashboard query failed', error);
  }
});

router.get('/analytics', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [projectRows, paperRows, submissionRows, collabRows, datasetRows, pubRows, notifRows] =
      await Promise.all([
        db.select({
          id: researchProjects.id,
          title: researchProjects.title,
          domain: researchProjects.domain,
          progress: researchProjects.progress,
          status: researchProjects.status,
          archived: researchProjects.archived,
        }).from(researchProjects).where(eq(researchProjects.userId, userId)),
        db.select({ id: researchPapers.id, domain: researchPapers.domain, status: researchPapers.status }).from(researchPapers).where(eq(researchPapers.userId, userId)),
        db.select({ id: researchSubmissions.id, submissionDate: researchSubmissions.submissionDate, status: researchSubmissions.status }).from(researchSubmissions).where(eq(researchSubmissions.userId, userId)),
        db.select({ id: collaborations.id }).from(collaborations).where(eq(collaborations.userId, userId)),
        db.select({ id: datasets.id, category: datasets.category, projectId: datasets.projectId }).from(datasets).where(eq(datasets.userId, userId)),
        db.select({ id: publications.id, publishedDate: publications.publishedDate, domain: publications.domain }).from(publications).where(eq(publications.userId, userId)),
        db.select({ id: notifications.id, isRead: notifications.isRead }).from(notifications).where(eq(notifications.userId, userId)),
      ]);

    const activeList = projectRows.filter((p) => !p.archived);
    const pendingStatuses = new Set(['Submitted', 'Under Initial Review', 'Under Peer Review', 'Revision Required', 'Resubmitted']);

    const projectProgressSeries = activeList.map((p) => ({
      name: p.title.length > 26 ? `${p.title.slice(0, 26)}…` : p.title,
      progress: p.progress,
      domain: p.domain,
    }));

    const trailingNine = getTrailingMonths(9);
    const monthlySubmissions = trailingNine.map(({ label, key }) => ({
      month: label,
      submissions: submissionRows.filter((s) => toMonthKey(s.submissionDate) === key).length,
      publications: pubRows.filter((p) => toMonthKey(p.publishedDate) === key).length,
    }));

    const domainMap = new Map<string, { domain: string; projects: number; papers: number; datasets: number }>();
    const bump = (domain: string, key: 'projects' | 'papers' | 'datasets') => {
      const entry = domainMap.get(domain) ?? { domain, projects: 0, papers: 0, datasets: 0 };
      entry[key] += 1;
      domainMap.set(domain, entry);
    };
    activeList.forEach((p) => bump(p.domain, 'projects'));
    paperRows.forEach((p) => bump(p.domain, 'papers'));
    const projectDomainLookup = new Map(projectRows.map((p) => [p.id, p.domain]));
    datasetRows.forEach((d) => bump(d.projectId ? projectDomainLookup.get(d.projectId) ?? 'Data Science' : 'Data Science', 'datasets'));

    const completionBreakdown = [
      { name: 'Active', value: activeList.filter((p) => p.status === 'Active').length },
      { name: 'Under Review', value: activeList.filter((p) => p.status === 'Under Review').length },
      { name: 'Completed', value: activeList.filter((p) => p.status === 'Completed').length },
      { name: 'Draft', value: activeList.filter((p) => p.status === 'Draft').length },
      { name: 'On Hold', value: activeList.filter((p) => p.status === 'On Hold').length },
    ].filter((item) => item.value > 0);

    res.json({
      summary: {
        totalProjects: activeList.length,
        activeProjects: activeList.filter((p) => p.status === 'Active' || p.status === 'Under Review').length,
        completedProjects: activeList.filter((p) => p.status === 'Completed').length,
        papersSubmitted: submissionRows.length,
        publishedPapers: pubRows.length,
        pendingReviews: submissionRows.filter((s) => pendingStatuses.has(s.status)).length,
        collaborations: collabRows.length,
        totalDatasets: datasetRows.length,
        unreadNotifications: notifRows.filter((n) => !n.isRead).length,
      },
      projectProgressSeries,
      monthlySubmissions,
      domainDistribution: Array.from(domainMap.values()),
      completionBreakdown,
    });
  } catch (error) {
    handleDbError(res, 'Analytics query failed', error);
  }
});

// ==================== PROFILE & QUALIFICATIONS ====================

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  designation: z.string().trim().max(120).optional(),
  contactPhone: z.string().trim().max(60).optional(),
  biography: z.string().trim().max(3000).optional(),
  institution: z.string().trim().max(200).optional(),
  department: z.string().trim().max(200).optional(),
  orcidId: z.string().trim().max(60).optional(),
  researchInterests: z.string().trim().max(1000).optional(),
  researchDomains: z.string().trim().max(1000).optional(),
  skills: z.string().trim().max(1000).optional(),
  experience: z.string().trim().max(3000).optional(),
});

router.get('/profile', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [[userRow], [profileRow], quals] = await Promise.all([
      db.select({ id: users.id, email: users.email, role: users.role }).from(users).where(eq(users.id, userId)).limit(1),
      db.select().from(researcherProfiles).where(eq(researcherProfiles.userId, userId)).limit(1),
      db.select().from(academicQualifications).where(eq(academicQualifications.userId, userId)).orderBy(desc(academicQualifications.year)),
    ]);

    if (!profileRow || !userRow) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }

    res.json({
      ...profileRow,
      email: userRow.email,
      role: userRow.role,
      qualifications: quals,
      completionPercent: computeProfileCompletion(profileRow, quals.length),
    });
  } catch (error) {
    handleDbError(res, 'Profile fetch failed', error);
  }
});

router.put('/profile', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please check your profile details and try again.' });
      return;
    }
    const data = parsed.data;
    if (data.orcidId && !ORCID_REGEX.test(data.orcidId)) {
      res.status(400).json({ error: 'ORCID iD must follow the format 0000-0000-0000-0000.' });
      return;
    }
    const [updated] = await db
      .update(researcherProfiles)
      .set({
        fullName: data.fullName,
        designation: data.designation ?? '',
        contactPhone: data.contactPhone ?? '',
        biography: data.biography ?? '',
        institution: data.institution ?? '',
        department: data.department ?? '',
        orcidId: data.orcidId ?? '',
        researchInterests: data.researchInterests ?? '',
        researchDomains: data.researchDomains ?? '',
        skills: data.skills ?? '',
        experience: data.experience ?? '',
        updatedAt: new Date(),
      })
      .where(eq(researcherProfiles.userId, userId))
      .returning();

    const [userRow] = await db.select({ email: users.email, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
    const quals = await db.select().from(academicQualifications).where(eq(academicQualifications.userId, userId));
    await logUserActivity(userId, 'Profile', 'Researcher profile updated', `Updated academic profile for ${data.fullName}.`, 'profile', null);

    res.json({
      ...updated,
      email: userRow?.email ?? '',
      role: userRow?.role ?? 'RESEARCHER',
      qualifications: quals,
      completionPercent: computeProfileCompletion(updated, quals.length),
    });
  } catch (error) {
    handleDbError(res, 'Profile update failed', error);
  }
});

router.post('/profile/avatar', upload.single('avatar'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    if (!req.file) {
      res.status(400).json({ error: 'Please select an image file.' });
      return;
    }
    if (req.file.size > MAX_AVATAR_BYTES) {
      res.status(413).json({ error: 'Profile picture must be 2 MB or smaller.' });
      return;
    }
    const ext = getExtension(req.file.originalname);
    if (!ALLOWED_AVATAR_EXT.has(ext)) {
      res.status(400).json({ error: 'Supported image formats: PNG, JPG, JPEG, or WebP.' });
      return;
    }
    const safeMime = AVATAR_MIME_BY_EXT.get(ext) ?? 'image/png';
    const dataUri = `data:${safeMime};base64,${req.file.buffer.toString('base64')}`;

    const [updated] = await db
      .update(researcherProfiles)
      .set({ avatarUrl: dataUri, updatedAt: new Date() })
      .where(eq(researcherProfiles.userId, userId))
      .returning();

    await logUserActivity(userId, 'Profile', 'Profile photo updated', 'Uploaded a new researcher profile picture.', 'profile', null);
    res.json({ avatarUrl: updated.avatarUrl });
  } catch (error) {
    handleDbError(res, 'Avatar upload failed', error);
  }
});

router.delete('/profile/avatar', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    await db
      .update(researcherProfiles)
      .set({ avatarUrl: '', updatedAt: new Date() })
      .where(eq(researcherProfiles.userId, userId));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Avatar removal failed', error);
  }
});

const qualSchema = z.object({
  degree: z.string().trim().min(2).max(160),
  field: z.string().trim().min(2).max(160),
  institution: z.string().trim().min(2).max(200),
  year: z.string().trim().regex(/^\d{4}$/, 'Year must be a 4-digit year'),
  honors: z.string().trim().max(200).optional(),
});

router.post('/profile/qualifications', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = qualSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'All qualification fields except honors are required (4-digit year).' });
      return;
    }
    const [row] = await db
      .insert(academicQualifications)
      .values({
        userId,
        degree: parsed.data.degree,
        field: parsed.data.field,
        institution: parsed.data.institution,
        year: parsed.data.year,
        honors: parsed.data.honors ?? '',
        isSample: false,
      })
      .returning();
    res.status(201).json(row);
  } catch (error) {
    handleDbError(res, 'Qualification create failed', error);
  }
});

router.delete('/profile/qualifications/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid qualification ID.' });
      return;
    }
    await db
      .delete(academicQualifications)
      .where(and(eq(academicQualifications.id, id), eq(academicQualifications.userId, userId)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Qualification delete failed', error);
  }
});

// ==================== RESEARCH PROJECTS ====================

const projectSchema = z.object({
  title: z.string().trim().min(3).max(220),
  description: z.string().trim().min(10).max(4000),
  objectives: z.string().trim().max(3000).optional(),
  domain: z.string().trim().min(2).max(120),
  methodology: z.string().trim().max(3000).optional(),
  leaderName: z.string().trim().min(2).max(120),
  startDate: z.string().trim().min(4).max(30),
  expectedEndDate: z.string().trim().min(4).max(30),
  progress: z.number().int().min(0).max(100).optional(),
  status: z.enum(['Draft', 'Active', 'Under Review', 'On Hold', 'Completed', 'Archived']).optional(),
  teamMembers: z.string().trim().max(1500).optional(),
});

router.get('/projects', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const { ownedIds, sharedIds } = await getAccessibleProjectIds(userId);
    const allIds = [...ownedIds, ...sharedIds];
    if (allIds.length === 0) {
      res.json([]);
      return;
    }

    const ownedSet = new Set(ownedIds);
    const rows = await db
      .select({
        id: researchProjects.id,
        userId: researchProjects.userId,
        title: researchProjects.title,
        description: researchProjects.description,
        objectives: researchProjects.objectives,
        domain: researchProjects.domain,
        methodology: researchProjects.methodology,
        leaderName: researchProjects.leaderName,
        startDate: researchProjects.startDate,
        expectedEndDate: researchProjects.expectedEndDate,
        progress: researchProjects.progress,
        status: researchProjects.status,
        supportingDocName: researchProjects.supportingDocName,
        supportingDocSize: researchProjects.supportingDocSize,
        archived: researchProjects.archived,
        isSample: researchProjects.isSample,
        createdAt: researchProjects.createdAt,
        updatedAt: researchProjects.updatedAt,
      })
      .from(researchProjects)
      .where(inArray(researchProjects.id, allIds))
      .orderBy(desc(researchProjects.updatedAt));

    const ownerIds = Array.from(new Set(rows.map((r) => r.userId)));
    const [members, milestones, projectActivities, ownerProfiles] = await Promise.all([
      db.select().from(projectMembers).where(inArray(projectMembers.projectId, allIds)),
      db.select().from(projectMilestones).where(inArray(projectMilestones.projectId, allIds)).orderBy(asc(projectMilestones.dueDate)),
      db
        .select()
        .from(activityLog)
        .where(and(eq(activityLog.targetModule, 'projects'), inArray(activityLog.targetId, allIds)))
        .orderBy(desc(activityLog.createdAt)),
      ownerIds.length
        ? db
            .select({ userId: researcherProfiles.userId, fullName: researcherProfiles.fullName })
            .from(researcherProfiles)
            .where(inArray(researcherProfiles.userId, ownerIds))
        : Promise.resolve([]),
    ]);

    const ownerNameMap = new Map(ownerProfiles.map((o) => [o.userId, o.fullName]));

    const memberMap = new Map<number, typeof members>();
    for (const m of members) {
      const list = memberMap.get(m.projectId) ?? [];
      list.push(m);
      memberMap.set(m.projectId, list);
    }

    const msMap = new Map<number, typeof milestones>();
    for (const ms of milestones) {
      const list = msMap.get(ms.projectId) ?? [];
      list.push(ms);
      msMap.set(ms.projectId, list);
    }

    const actMap = new Map<number, typeof projectActivities>();
    for (const act of projectActivities) {
      if (act.targetId) {
        const list = actMap.get(act.targetId) ?? [];
        list.push(act);
        actMap.set(act.targetId, list);
      }
    }

    res.json(
      rows.map((p) => ({
        ...p,
        accessRole: ownedSet.has(p.id) ? 'owner' : 'member',
        ownerName: ownerNameMap.get(p.userId) ?? p.leaderName,
        members: (memberMap.get(p.id) ?? []).map((m) => ({
          ...m,
          email: ownedSet.has(p.id) || m.userId === userId ? m.email : '',
        })),
        milestones: msMap.get(p.id) ?? [],
        memberCount: (memberMap.get(p.id) ?? []).length,
        activities: (actMap.get(p.id) ?? []).slice(0, 8),
      }))
    );
  } catch (error) {
    handleDbError(res, 'Projects fetch failed', error);
  }
});

router.post('/projects', upload.single('supportingDoc'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rawProgress = req.body.progress !== undefined ? Number(req.body.progress) : 0;
    const parsed = projectSchema.safeParse({
      ...req.body,
      progress: Number.isFinite(rawProgress) ? rawProgress : 0,
    });
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required project fields.' });
      return;
    }
    if (parsed.data.expectedEndDate < parsed.data.startDate) {
      res.status(400).json({ error: 'Expected completion date must be on or after the start date.' });
      return;
    }

    let docName = '';
    let docMime = '';
    let docSize = 0;
    let docBase64 = '';
    if (req.file) {
      const ext = getExtension(req.file.originalname);
      if (!ALLOWED_DOC_EXT.has(ext)) {
        res.status(400).json({ error: 'Unsupported document format. Use PDF, CSV, JSON, TXT, or DOCX.' });
        return;
      }
      docName = sanitizeDownloadFilename(req.file.originalname, 'supporting-document.pdf');
      docMime = req.file.mimetype || 'application/octet-stream';
      docSize = req.file.size;
      docBase64 = req.file.buffer.toString('base64');
    }

    const [created] = await db
      .insert(researchProjects)
      .values({
        userId,
        title: parsed.data.title,
        description: parsed.data.description,
        objectives: parsed.data.objectives ?? '',
        domain: parsed.data.domain,
        methodology: parsed.data.methodology ?? '',
        leaderName: parsed.data.leaderName,
        startDate: parsed.data.startDate,
        expectedEndDate: parsed.data.expectedEndDate,
        progress: parsed.data.progress ?? 0,
        status: parsed.data.status ?? 'Active',
        supportingDocName: docName,
        supportingDocMime: docMime,
        supportingDocSize: docSize,
        supportingDocBase64: docBase64,
        archived: parsed.data.status === 'Archived',
        isSample: false,
      })
      .returning({
        id: researchProjects.id,
        title: researchProjects.title,
        description: researchProjects.description,
        objectives: researchProjects.objectives,
        domain: researchProjects.domain,
        methodology: researchProjects.methodology,
        leaderName: researchProjects.leaderName,
        startDate: researchProjects.startDate,
        expectedEndDate: researchProjects.expectedEndDate,
        progress: researchProjects.progress,
        status: researchProjects.status,
        supportingDocName: researchProjects.supportingDocName,
        supportingDocSize: researchProjects.supportingDocSize,
        archived: researchProjects.archived,
        isSample: researchProjects.isSample,
        createdAt: researchProjects.createdAt,
        updatedAt: researchProjects.updatedAt,
      });

    await db.insert(projectMembers).values({
      projectId: created.id,
      userId,
      fullName: parsed.data.leaderName,
      email: req.dbUserEmail ?? req.user!.email ?? '',
      role: 'Principal Investigator',
      responsibility: 'Project leadership and methodology oversight',
      contributionNote: 'Initiated project record.',
    });

    if (parsed.data.teamMembers) {
      const names = parsed.data.teamMembers
        .split(',')
        .map((n) => n.trim())
        .filter((n) => n.length > 1 && n.toLowerCase() !== parsed.data.leaderName.toLowerCase());
      for (const name of names) {
        await db.insert(projectMembers).values({
          projectId: created.id,
          fullName: name,
          role: 'Contributor',
          responsibility: 'Research execution and review',
        });
      }
    }

    await logUserActivity(
      userId,
      'Project',
      'New research project created',
      `Created "${created.title}" (${created.status}).`,
      'projects',
      created.id,
      req.dbUserName
    );

    res.status(201).json({ ...created, accessRole: 'owner', ownerName: req.dbUserName });
  } catch (error) {
    handleDbError(res, 'Project create failed', error);
  }
});

router.patch('/projects/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const updateSchema = projectSchema.partial().extend({
      archived: z.boolean().optional(),
    });
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project update fields.' });
      return;
    }

    const [existing] = await db
      .select({ id: researchProjects.id, startDate: researchProjects.startDate, expectedEndDate: researchProjects.expectedEndDate })
      .from(researchProjects)
      .where(and(eq(researchProjects.id, id), eq(researchProjects.userId, userId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const data = parsed.data;
    const effStart = data.startDate ?? existing.startDate;
    const effEnd = data.expectedEndDate ?? existing.expectedEndDate;
    if (effEnd < effStart) {
      res.status(400).json({ error: 'Expected completion date must be on or after the start date.' });
      return;
    }

    const updateValues: Record<string, unknown> = { updatedAt: new Date() };
    if (data.title !== undefined) updateValues.title = data.title;
    if (data.description !== undefined) updateValues.description = data.description;
    if (data.objectives !== undefined) updateValues.objectives = data.objectives;
    if (data.domain !== undefined) updateValues.domain = data.domain;
    if (data.methodology !== undefined) updateValues.methodology = data.methodology;
    if (data.leaderName !== undefined) updateValues.leaderName = data.leaderName;
    if (data.startDate !== undefined) updateValues.startDate = data.startDate;
    if (data.expectedEndDate !== undefined) updateValues.expectedEndDate = data.expectedEndDate;
    if (data.progress !== undefined) updateValues.progress = data.progress;
    if (data.status !== undefined) updateValues.status = data.status;
    if (data.archived !== undefined) updateValues.archived = data.archived;
    if (data.status === 'Archived') updateValues.archived = true;

    const [updated] = await db
      .update(researchProjects)
      .set(updateValues)
      .where(and(eq(researchProjects.id, id), eq(researchProjects.userId, userId)))
      .returning({
        id: researchProjects.id,
        title: researchProjects.title,
        description: researchProjects.description,
        objectives: researchProjects.objectives,
        domain: researchProjects.domain,
        methodology: researchProjects.methodology,
        leaderName: researchProjects.leaderName,
        startDate: researchProjects.startDate,
        expectedEndDate: researchProjects.expectedEndDate,
        progress: researchProjects.progress,
        status: researchProjects.status,
        supportingDocName: researchProjects.supportingDocName,
        supportingDocSize: researchProjects.supportingDocSize,
        archived: researchProjects.archived,
        isSample: researchProjects.isSample,
        createdAt: researchProjects.createdAt,
        updatedAt: researchProjects.updatedAt,
      });

    await logUserActivity(
      userId,
      'Project',
      'Project updated',
      `Updated "${updated.title}" — ${updated.progress}% complete (${updated.status}).`,
      'projects',
      updated.id,
      req.dbUserName
    );
    res.json({ ...updated, accessRole: 'owner' });
  } catch (error) {
    handleDbError(res, 'Project update failed', error);
  }
});

router.delete('/projects/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const [proj] = await db
      .select({ id: researchProjects.id, title: researchProjects.title, status: researchProjects.status, archived: researchProjects.archived })
      .from(researchProjects)
      .where(and(eq(researchProjects.id, id), eq(researchProjects.userId, userId)))
      .limit(1);
    if (!proj) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (proj.status !== 'Draft' && !proj.archived) {
      res.status(403).json({ error: 'Archive active projects before deleting, or delete draft projects directly.' });
      return;
    }
    await db.delete(researchProjects).where(and(eq(researchProjects.id, id), eq(researchProjects.userId, userId)));
    await logUserActivity(userId, 'Project', 'Project deleted', `Removed "${proj.title}".`, 'projects', null);
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Project delete failed', error);
  }
});

router.post('/projects/:id/document', upload.single('supportingDoc'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id || !req.file) {
      res.status(400).json({ error: 'Select a supporting document to upload.' });
      return;
    }
    const ext = getExtension(req.file.originalname);
    if (!ALLOWED_DOC_EXT.has(ext)) {
      res.status(400).json({ error: 'Unsupported document format. Use PDF, CSV, JSON, TXT, or DOCX.' });
      return;
    }
    const [existing] = await db
      .select({ id: researchProjects.id, title: researchProjects.title })
      .from(researchProjects)
      .where(and(eq(researchProjects.id, id), eq(researchProjects.userId, userId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const safeName = sanitizeDownloadFilename(req.file.originalname, 'supporting-document.pdf');
    await db
      .update(researchProjects)
      .set({
        supportingDocName: safeName,
        supportingDocMime: req.file.mimetype || 'application/octet-stream',
        supportingDocSize: req.file.size,
        supportingDocBase64: req.file.buffer.toString('base64'),
        updatedAt: new Date(),
      })
      .where(eq(researchProjects.id, id));

    await logUserActivity(userId, 'Project', 'Supporting document uploaded', `Attached "${safeName}" to "${existing.title}".`, 'projects', id);
    res.json({ supportingDocName: safeName, supportingDocSize: req.file.size });
  } catch (error) {
    handleDbError(res, 'Project document upload failed', error);
  }
});

router.get('/projects/:id/document', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const access = await getProjectAccess(userId, req.dbUserRole, id);
    if (access === 'none') {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const [proj] = await db
      .select({
        name: researchProjects.supportingDocName,
        mime: researchProjects.supportingDocMime,
        content: researchProjects.supportingDocBase64,
      })
      .from(researchProjects)
      .where(eq(researchProjects.id, id))
      .limit(1);

    if (!proj || !proj.content) {
      res.status(404).json({ error: 'Supporting document not found.' });
      return;
    }
    const buffer = Buffer.from(proj.content, 'base64');
    res.setHeader('Content-Type', proj.mime || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadFilename(proj.name, 'document.pdf')}"`);
    res.send(buffer);
  } catch (error) {
    handleDbError(res, 'Project document download failed', error);
  }
});

router.post('/projects/:id/milestones', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const projectId = parseNumericId(req.params.id);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const access = await getProjectAccess(userId, req.dbUserRole, projectId);
    if (access === 'none') {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const schema = z.object({
      title: z.string().trim().min(2).max(200),
      dueDate: z.string().trim().min(4).max(30),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Milestone title and due date are required.' });
      return;
    }
    const [row] = await db
      .insert(projectMilestones)
      .values({
        projectId,
        title: parsed.data.title,
        dueDate: parsed.data.dueDate,
        completed: false,
      })
      .returning();
    await logUserActivity(
      userId,
      'Project',
      'Milestone added',
      `Added milestone "${row.title}".`,
      'projects',
      projectId,
      req.dbUserName
    );
    res.status(201).json(row);
  } catch (error) {
    handleDbError(res, 'Milestone create failed', error);
  }
});

router.patch('/projects/:projectId/milestones/:milestoneId', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const projectId = parseNumericId(req.params.projectId);
    const milestoneId = parseNumericId(req.params.milestoneId);
    if (!projectId || !milestoneId) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    const access = await getProjectAccess(userId, req.dbUserRole, projectId);
    if (access === 'none') {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const completed = Boolean(req.body.completed);
    const [updated] = await db
      .update(projectMilestones)
      .set({
        completed,
        completedAt: completed ? new Date().toISOString().slice(0, 10) : '',
      })
      .where(and(eq(projectMilestones.id, milestoneId), eq(projectMilestones.projectId, projectId)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Milestone not found.' });
      return;
    }
    await logUserActivity(
      userId,
      'Project',
      completed ? 'Milestone completed' : 'Milestone reopened',
      `${updated.title}`,
      'projects',
      projectId,
      req.dbUserName
    );
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Milestone update failed', error);
  }
});

router.delete('/projects/:projectId/milestones/:milestoneId', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const projectId = parseNumericId(req.params.projectId);
    const milestoneId = parseNumericId(req.params.milestoneId);
    if (!projectId || !milestoneId) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    const owned = await verifyOwnedProjectId(userId, projectId);
    if (!owned) {
      res.status(403).json({ error: 'Only the project owner can delete milestones.' });
      return;
    }
    await db
      .delete(projectMilestones)
      .where(and(eq(projectMilestones.id, milestoneId), eq(projectMilestones.projectId, projectId)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Milestone delete failed', error);
  }
});

router.post('/projects/:id/members', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const projectId = parseNumericId(req.params.id);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const [proj] = await db
      .select({ id: researchProjects.id })
      .from(researchProjects)
      .where(and(eq(researchProjects.id, projectId), eq(researchProjects.userId, userId)))
      .limit(1);
    if (!proj) {
      res.status(403).json({ error: 'Only the project owner can add team members.' });
      return;
    }
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().or(z.literal('')).optional(),
      role: z.string().trim().min(2).max(80),
      responsibility: z.string().trim().max(300).optional(),
      contributionNote: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Member name and role are required.' });
      return;
    }
    let linkedUserId: number | null = null;
    if (parsed.data.email) {
      const [matchedUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = lower(${parsed.data.email})`)
        .limit(1);
      linkedUserId = matchedUser?.id ?? null;
    }
    const [row] = await db
      .insert(projectMembers)
      .values({
        projectId,
        userId: linkedUserId,
        fullName: parsed.data.fullName,
        email: parsed.data.email ?? '',
        role: parsed.data.role,
        responsibility: parsed.data.responsibility ?? '',
        contributionNote: parsed.data.contributionNote ?? '',
      })
      .returning();
    await logUserActivity(
      userId,
      'Project',
      'Team member added',
      `Added ${row.fullName} (${row.role}).`,
      'projects',
      projectId,
      req.dbUserName
    );
    res.status(201).json(row);
  } catch (error) {
    handleDbError(res, 'Member add failed', error);
  }
});

router.patch('/projects/:projectId/members/:memberId', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const projectId = parseNumericId(req.params.projectId);
    const memberId = parseNumericId(req.params.memberId);
    if (!projectId || !memberId) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    const access = await getProjectAccess(userId, req.dbUserRole, projectId);
    if (access === 'none') {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const [targetMember] = await db
      .select()
      .from(projectMembers)
      .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)))
      .limit(1);
    if (!targetMember) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    const isSelfMember = targetMember.userId === userId;
    if (access !== 'owner' && !isSelfMember) {
      res.status(403).json({ error: 'You can only update your own contribution note.' });
      return;
    }
    const schema = z.object({
      role: z.string().trim().min(2).max(80).optional(),
      responsibility: z.string().trim().max(300).optional(),
      contributionNote: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid member update fields.' });
      return;
    }
    const updateValues: Record<string, unknown> = {};
    if (parsed.data.contributionNote !== undefined) updateValues.contributionNote = parsed.data.contributionNote;
    if (access === 'owner') {
      if (parsed.data.role !== undefined) updateValues.role = parsed.data.role;
      if (parsed.data.responsibility !== undefined) updateValues.responsibility = parsed.data.responsibility;
    }
    if (Object.keys(updateValues).length === 0) {
      res.json(targetMember);
      return;
    }
    const [updated] = await db
      .update(projectMembers)
      .set(updateValues)
      .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)))
      .returning();

    await logUserActivity(
      userId,
      'Project',
      'Member contribution updated',
      `Updated contribution details for ${updated.fullName}.`,
      'projects',
      projectId,
      req.dbUserName
    );
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Member update failed', error);
  }
});

router.delete('/projects/:projectId/members/:memberId', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const projectId = parseNumericId(req.params.projectId);
    const memberId = parseNumericId(req.params.memberId);
    if (!projectId || !memberId) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    const owned = await verifyOwnedProjectId(userId, projectId);
    if (!owned) {
      res.status(403).json({ error: 'Only the project owner can remove team members.' });
      return;
    }
    await db
      .delete(projectMembers)
      .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Member delete failed', error);
  }
});

// ==================== COLLABORATIONS ====================

router.get('/collaborations', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const userEmail = (req.dbUserEmail ?? '').toLowerCase();
    const { ownedIds, sharedIds } = await getAccessibleProjectIds(userId);
    const accessibleProjIds = [...ownedIds, ...sharedIds];

    const [teams, rawInvites, directory, projectsList] = await Promise.all([
      db.select().from(collaborations).where(eq(collaborations.userId, userId)).orderBy(desc(collaborations.updatedAt)),
      db
        .select()
        .from(collaborationInvitations)
        .where(
          or(
            eq(collaborationInvitations.senderUserId, userId),
            eq(collaborationInvitations.recipientUserId, userId),
            eq(collaborationInvitations.userId, userId),
            userEmail ? sql`lower(${collaborationInvitations.counterpartEmail}) = ${userEmail}` : sql`false`
          )
        )
        .orderBy(desc(collaborationInvitations.createdAt)),
      queryRegisteredDirectory({ viewerUserId: userId, includeNetwork: true }),
      accessibleProjIds.length
        ? db
            .select({ id: researchProjects.id, title: researchProjects.title })
            .from(researchProjects)
            .where(inArray(researchProjects.id, accessibleProjIds))
        : Promise.resolve([]),
    ]);

    const senderIds = Array.from(
      new Set(rawInvites.map((inv) => inv.senderUserId ?? inv.userId).filter((id): id is number => Boolean(id)))
    );
    const recipientIds = Array.from(
      new Set(rawInvites.map((inv) => inv.recipientUserId).filter((id): id is number => Boolean(id)))
    );
    const profileLookupIds = Array.from(new Set([...senderIds, ...recipientIds]));

    const [profiles, settingsRows] = profileLookupIds.length
      ? await Promise.all([
          db
            .select({
              userId: researcherProfiles.userId,
              fullName: researcherProfiles.fullName,
              institution: researcherProfiles.institution,
            })
            .from(researcherProfiles)
            .where(inArray(researcherProfiles.userId, profileLookupIds)),
          db
            .select({
              userId: userSettings.userId,
              showEmailInDirectory: userSettings.showEmailInDirectory,
            })
            .from(userSettings)
            .where(inArray(userSettings.userId, profileLookupIds)),
        ])
      : [[], []];

    const profMap = new Map(profiles.map((p) => [p.userId, p]));
    const emailPrefMap = new Map(settingsRows.map((s) => [s.userId, s.showEmailInDirectory]));
    const projMap = new Map(projectsList.map((p) => [p.id, p.title]));

    const seenIds = new Set<number>();
    const formattedInvites = rawInvites
      .filter((inv) => {
        if (seenIds.has(inv.id)) return false;
        seenIds.add(inv.id);
        return true;
      })
      .map((inv) => {
        const senderId = inv.senderUserId ?? inv.userId;
        const isIncoming =
          inv.recipientUserId === userId ||
          (userEmail.length > 0 && inv.counterpartEmail.toLowerCase() === userEmail && senderId !== userId) ||
          (inv.userId === userId && inv.direction === 'incoming' && senderId !== userId);
        const senderProf = profMap.get(senderId);
        const recipientAllowsEmail = inv.recipientUserId ? Boolean(emailPrefMap.get(inv.recipientUserId)) : true;
        const showCounterpartEmail = isIncoming ? Boolean(emailPrefMap.get(senderId)) : recipientAllowsEmail;
        const generatedInvite =
          !isIncoming && inv.inviteToken && inv.status === 'Pending'
            ? buildInviteUrl(req, inv.inviteToken)
            : null;
        return {
          ...inv,
          direction: isIncoming ? ('incoming' as const) : ('outgoing' as const),
          senderName: senderProf?.fullName || inv.counterpartName,
          senderInstitution: senderProf?.institution || '',
          counterpartName: isIncoming ? (senderProf?.fullName || inv.counterpartName) : inv.counterpartName,
          counterpartInstitution: isIncoming ? (senderProf?.institution || inv.counterpartInstitution) : inv.counterpartInstitution,
          counterpartEmail: showCounterpartEmail ? inv.counterpartEmail : '',
          inviteToken: !isIncoming && inv.inviteToken ? inv.inviteToken : null,
          inviteUrl: generatedInvite ? generatedInvite.inviteUrl : null,
          inviteUrlWarning: generatedInvite ? generatedInvite.inviteUrlWarning : null,
          expiresAt: inv.expiresAt ? inv.expiresAt.toISOString() : null,
        };
      });

    res.json({
      teams: teams.map((t) => ({
        ...t,
        projectTitle: t.projectId ? projMap.get(t.projectId) ?? undefined : undefined,
      })),
      invitations: formattedInvites,
      directory: directory.filter((d) => !d.isSelf),
    });
  } catch (error) {
    handleDbError(res, 'Collaborations fetch failed', error);
  }
});

router.post('/collaborations', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const schema = z.object({
      teamName: z.string().trim().min(3).max(160),
      projectId: z.number().int().positive().nullable().optional(),
      domain: z.string().trim().min(2).max(120),
      description: z.string().trim().max(1000).optional(),
      leadName: z.string().trim().min(2).max(120),
      membersSummary: z.string().trim().max(600).optional(),
      sharedDocuments: z.string().trim().max(600).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide team name, domain, and lead.' });
      return;
    }
    if (!(await verifyOwnedProjectId(userId, parsed.data.projectId))) {
      res.status(403).json({ error: 'Selected project does not belong to your account.' });
      return;
    }
    const [created] = await db
      .insert(collaborations)
      .values({
        userId,
        teamName: parsed.data.teamName,
        projectId: parsed.data.projectId ?? null,
        domain: parsed.data.domain,
        description: parsed.data.description ?? '',
        leadName: parsed.data.leadName,
        membersSummary: parsed.data.membersSummary ?? parsed.data.leadName,
        sharedDocuments: parsed.data.sharedDocuments ?? '',
        recentActivity: `Team created on ${new Date().toISOString().slice(0, 10)}.`,
        status: 'Active',
        isSample: false,
      })
      .returning();
    await logUserActivity(userId, 'Collaboration', 'Research team created', `Created team "${created.teamName}".`, 'collaborations', created.id);
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Collaboration create failed', error);
  }
});

router.patch('/collaborations/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid team ID.' });
      return;
    }
    const schema = z.object({
      teamName: z.string().trim().min(3).max(160).optional(),
      description: z.string().trim().max(1000).optional(),
      membersSummary: z.string().trim().max(800).optional(),
      sharedDocuments: z.string().trim().max(800).optional(),
      recentActivity: z.string().trim().max(400).optional(),
      status: z.enum(['Active', 'Completed']).optional(),
      projectId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid team update payload.' });
      return;
    }
    if (parsed.data.projectId !== undefined && !(await verifyOwnedProjectId(userId, parsed.data.projectId))) {
      res.status(403).json({ error: 'Selected project does not belong to your account.' });
      return;
    }
    const [updated] = await db
      .update(collaborations)
      .set({
        ...parsed.data,
        recentActivity:
          parsed.data.recentActivity ?? `Team details updated on ${new Date().toISOString().slice(0, 10)}.`,
        updatedAt: new Date(),
      })
      .where(and(eq(collaborations.id, id), eq(collaborations.userId, userId)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Collaboration team not found.' });
      return;
    }
    await logUserActivity(userId, 'Collaboration', 'Research team updated', `Updated "${updated.teamName}".`, 'collaborations', updated.id);
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Collaboration update failed', error);
  }
});

router.delete('/collaborations/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid team ID.' });
      return;
    }
    await db
      .delete(collaborations)
      .where(and(eq(collaborations.id, id), eq(collaborations.userId, userId)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Collaboration delete failed', error);
  }
});

async function finalizeInvitationDecision(params: {
  existing: typeof collaborationInvitations.$inferSelect;
  decision: 'Accepted' | 'Declined';
  userId: number;
  userEmail: string;
  userName: string;
}) {
  const { existing, decision, userId, userEmail, userName } = params;
  const senderId = existing.senderUserId ?? existing.userId;

  const isRecipient =
    existing.recipientUserId === userId ||
    (userEmail.length > 0 && existing.counterpartEmail.toLowerCase() === userEmail && senderId !== userId) ||
    (existing.userId === userId && existing.direction === 'incoming');

  if (!isRecipient) {
    return { status: 403 as const, error: 'You are not authorized to respond to this invitation.' };
  }
  if (existing.status !== 'Pending') {
    return { status: 400 as const, error: 'This invitation has already been responded to.' };
  }
  if (existing.expiresAt && existing.expiresAt.getTime() < Date.now()) {
    return { status: 400 as const, error: 'This invitation link has expired.' };
  }

  const [updated] = await db
    .update(collaborationInvitations)
    .set({
      status: decision,
      recipientUserId: userId,
      updatedAt: new Date(),
    })
    .where(eq(collaborationInvitations.id, existing.id))
    .returning();

  const [senderProfile] = await db
    .select({ fullName: researcherProfiles.fullName, institution: researcherProfiles.institution })
    .from(researcherProfiles)
    .where(eq(researcherProfiles.userId, senderId))
    .limit(1);
  const senderName = senderProfile?.fullName || 'Project Lead';

  if (decision === 'Accepted') {
    // Grant real shared project access via project_members.user_id
    if (updated.projectId) {
      const existingMember = await db
        .select({ id: projectMembers.id })
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, updated.projectId),
            or(
              eq(projectMembers.userId, userId),
              userEmail ? sql`lower(${projectMembers.email}) = ${userEmail}` : sql`false`
            )
          )
        )
        .limit(1);

      if (existingMember.length > 0) {
        await db
          .update(projectMembers)
          .set({ userId, fullName: userName, role: updated.proposedRole })
          .where(eq(projectMembers.id, existingMember[0].id));
      } else {
        await db.insert(projectMembers).values({
          projectId: updated.projectId,
          userId,
          fullName: userName,
          email: userEmail,
          role: updated.proposedRole,
          responsibility: 'Research collaboration',
          contributionNote: 'Joined via accepted collaboration invitation.',
        });
      }

      await logUserActivity(
        userId,
        'Project',
        'Collaborator joined project',
        `${userName} accepted invitation and joined "${updated.projectTitle}" as ${updated.proposedRole}.`,
        'projects',
        updated.projectId,
        userName
      );
    }

    // Create collaboration workspace record for recipient (avoid duplicates)
    const recipientTeamExists = await db
      .select({ id: collaborations.id })
      .from(collaborations)
      .where(
        updated.projectId
          ? and(eq(collaborations.userId, userId), eq(collaborations.projectId, updated.projectId))
          : and(eq(collaborations.userId, userId), eq(collaborations.teamName, `${updated.projectTitle} Team`))
      )
      .limit(1);

    if (recipientTeamExists.length === 0) {
      await db.insert(collaborations).values({
        userId,
        teamName: `${updated.projectTitle} Team`,
        projectId: updated.projectId ?? null,
        domain: updated.domain,
        description: updated.message || 'Joint research collaboration established via invitation.',
        leadName: senderName,
        membersSummary: `${senderName} (Lead), ${userName} (${updated.proposedRole})`,
        sharedDocuments: '',
        recentActivity: `${userName} joined the team.`,
        status: 'Active',
        isSample: false,
      });
    }

    // Keep sender's collaboration team list synced as well
    if (senderId !== userId) {
      const senderTeamExists = await db
        .select({ id: collaborations.id })
        .from(collaborations)
        .where(
          updated.projectId
            ? and(eq(collaborations.userId, senderId), eq(collaborations.projectId, updated.projectId))
            : and(eq(collaborations.userId, senderId), eq(collaborations.teamName, `${updated.projectTitle} Team`))
        )
        .limit(1);

      if (senderTeamExists.length === 0) {
        await db.insert(collaborations).values({
          userId: senderId,
          teamName: `${updated.projectTitle} Team`,
          projectId: updated.projectId ?? null,
          domain: updated.domain,
          description: updated.message || 'Joint research collaboration established via invitation.',
          leadName: senderName,
          membersSummary: `${senderName} (Lead), ${userName} (${updated.proposedRole})`,
          sharedDocuments: '',
          recentActivity: `${userName} accepted the invitation.`,
          status: 'Active',
          isSample: false,
        });
      }
    }
  }

  await logUserActivity(
    userId,
    'Collaboration',
    `Invitation ${decision.toLowerCase()}`,
    `${userName} ${decision.toLowerCase()} collaboration invitation for "${updated.projectTitle}".`,
    'collaborations',
    updated.id,
    userName
  );

  if (senderId && senderId !== userId) {
    await createUserNotification(
      senderId,
      'Collaboration',
      `Invitation ${decision.toLowerCase()}`,
      `${userName} ${decision.toLowerCase()} your invitation to "${updated.projectTitle}".`,
      updated.projectId && decision === 'Accepted' ? 'projects' : 'collaborations',
      updated.projectId && decision === 'Accepted' ? updated.projectId : updated.id
    );
  }

  return { status: 200 as const, data: updated };
}

router.post('/collaborations/invitations', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const userEmail = (req.dbUserEmail ?? '').toLowerCase();
    const schema = z.object({
      recipientUserId: z.number().int().positive().nullable().optional(),
      counterpartName: z.string().trim().min(2).max(120).optional(),
      counterpartInstitution: z.string().trim().max(160).optional(),
      counterpartEmail: z.string().trim().email().or(z.literal('')).optional(),
      projectId: z.number().int().positive().nullable().optional(),
      projectTitle: z.string().trim().min(2).max(200).optional(),
      domain: z.string().trim().min(2).max(120).optional(),
      proposedRole: z.string().trim().min(2).max(100),
      message: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Complete the recipient details, project, and proposed role.' });
      return;
    }

    let resolvedRecipientId: number | null = null;
    let resolvedName = parsed.data.counterpartName ?? '';
    let resolvedInstitution = parsed.data.counterpartInstitution ?? '';
    let resolvedEmail = (parsed.data.counterpartEmail ?? '').trim().toLowerCase();
    let recipientAllowsEmail = true;

    if (parsed.data.recipientUserId) {
      if (parsed.data.recipientUserId === userId) {
        res.status(400).json({ error: 'You cannot send a collaboration invitation to yourself.' });
        return;
      }
      const [rec] = await db
        .select({
          id: users.id,
          email: users.email,
          fullName: researcherProfiles.fullName,
          institution: researcherProfiles.institution,
          showEmailInDirectory: userSettings.showEmailInDirectory,
        })
        .from(users)
        .innerJoin(researcherProfiles, eq(researcherProfiles.userId, users.id))
        .leftJoin(userSettings, eq(userSettings.userId, users.id))
        .where(and(eq(users.id, parsed.data.recipientUserId), eq(users.accountStatus, 'Active')))
        .limit(1);
      if (!rec) {
        res.status(404).json({ error: 'Selected researcher account was not found.' });
        return;
      }
      resolvedRecipientId = rec.id;
      resolvedName = resolvedName || rec.fullName;
      resolvedInstitution = resolvedInstitution || rec.institution;
      resolvedEmail = rec.email.toLowerCase();
      recipientAllowsEmail = Boolean(rec.showEmailInDirectory);
    } else if (resolvedEmail) {
      if (resolvedEmail === userEmail) {
        res.status(400).json({ error: 'You cannot send a collaboration invitation to your own email address.' });
        return;
      }
      const [recByEmail] = await db
        .select({
          id: users.id,
          fullName: researcherProfiles.fullName,
          institution: researcherProfiles.institution,
          showEmailInDirectory: userSettings.showEmailInDirectory,
        })
        .from(users)
        .innerJoin(researcherProfiles, eq(researcherProfiles.userId, users.id))
        .leftJoin(userSettings, eq(userSettings.userId, users.id))
        .where(sql`lower(${users.email}) = ${resolvedEmail}`)
        .limit(1);
      if (recByEmail) {
        resolvedRecipientId = recByEmail.id;
        resolvedName = resolvedName || recByEmail.fullName;
        resolvedInstitution = resolvedInstitution || recByEmail.institution;
        recipientAllowsEmail = Boolean(recByEmail.showEmailInDirectory);
      }
    } else {
      res.status(400).json({ error: 'Provide either a registered researcher or a valid teammate email address.' });
      return;
    }

    if (!resolvedName) {
      resolvedName = resolvedEmail.split('@')[0] || 'Invited Researcher';
    }

    let projectId: number | null = parsed.data.projectId ?? null;
    let projectTitle = parsed.data.projectTitle ?? '';
    let domain = parsed.data.domain ?? '';

    if (projectId) {
      const [proj] = await db
        .select({ id: researchProjects.id, title: researchProjects.title, domain: researchProjects.domain, userId: researchProjects.userId })
        .from(researchProjects)
        .where(eq(researchProjects.id, projectId))
        .limit(1);
      if (!proj || proj.userId !== userId) {
        res.status(403).json({ error: 'You can only invite collaborators to projects you own.' });
        return;
      }
      projectTitle = proj.title;
      domain = proj.domain;
    } else if (!projectTitle || !domain) {
      res.status(400).json({ error: 'Select a project or enter a project title and research domain.' });
      return;
    }

    const inviteToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    const [created] = await db
      .insert(collaborationInvitations)
      .values({
        userId,
        senderUserId: userId,
        recipientUserId: resolvedRecipientId,
        projectId,
        inviteToken,
        expiresAt,
        direction: 'outgoing',
        counterpartName: resolvedName,
        counterpartInstitution: resolvedInstitution,
        counterpartEmail: resolvedEmail,
        projectTitle,
        domain,
        proposedRole: parsed.data.proposedRole,
        message: parsed.data.message ?? '',
        status: 'Pending',
        isSample: false,
      })
      .returning();

    await logUserActivity(
      userId,
      'Collaboration',
      'Collaboration invitation sent',
      `Invited ${created.counterpartName} to "${created.projectTitle}" as ${created.proposedRole}.`,
      projectId ? 'projects' : 'collaborations',
      projectId ?? created.id,
      req.dbUserName
    );

    if (resolvedRecipientId) {
      await createUserNotification(
        resolvedRecipientId,
        'Collaboration',
        'New collaboration invitation',
        `${req.dbUserName} invited you to join "${created.projectTitle}" as ${created.proposedRole}.`,
        'collaborations',
        created.id
      );
    }

    const generatedInvite = buildInviteUrl(req, inviteToken);
    res.status(201).json({
      ...created,
      counterpartEmail: recipientAllowsEmail ? created.counterpartEmail : '',
      inviteUrl: generatedInvite.inviteUrl,
      inviteUrlWarning: generatedInvite.inviteUrlWarning,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    handleDbError(res, 'Invitation send failed', error);
  }
});

router.patch('/collaborations/invitations/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid invitation ID.' });
      return;
    }
    const schema = z.object({ status: z.enum(['Accepted', 'Declined']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invitation decision.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(collaborationInvitations)
      .where(eq(collaborationInvitations.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Invitation not found.' });
      return;
    }

    const outcome = await finalizeInvitationDecision({
      existing,
      decision: parsed.data.status,
      userId,
      userEmail: (req.dbUserEmail ?? '').toLowerCase(),
      userName: req.dbUserName ?? 'Researcher',
    });
    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.data);
  } catch (error) {
    handleDbError(res, 'Invitation update failed', error);
  }
});

router.post('/collaborations/invitations/token/:token/respond', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const token = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!token || token.length < 16) {
      res.status(404).json({ error: 'Invalid invitation token.' });
      return;
    }
    const schema = z.object({ status: z.enum(['Accepted', 'Declined']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invitation decision.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(collaborationInvitations)
      .where(eq(collaborationInvitations.inviteToken, token))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Invitation link not found.' });
      return;
    }

    const outcome = await finalizeInvitationDecision({
      existing,
      decision: parsed.data.status,
      userId,
      userEmail: (req.dbUserEmail ?? '').toLowerCase(),
      userName: req.dbUserName ?? 'Researcher',
    });
    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.data);
  } catch (error) {
    handleDbError(res, 'Invitation token response failed', error);
  }
});

router.delete('/collaborations/invitations/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid invitation ID.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(collaborationInvitations)
      .where(eq(collaborationInvitations.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Invitation not found.' });
      return;
    }
    const senderId = existing.senderUserId ?? existing.userId;
    if (senderId !== userId || existing.status !== 'Pending') {
      res.status(403).json({ error: 'Only the sender can withdraw a pending invitation.' });
      return;
    }
    await db.delete(collaborationInvitations).where(eq(collaborationInvitations.id, id));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Invitation withdraw failed', error);
  }
});

// ==================== RESEARCH PAPERS ====================

router.get('/papers', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [paperRows, projectRows, submissionRows] = await Promise.all([
      db.select().from(researchPapers).where(eq(researchPapers.userId, userId)).orderBy(desc(researchPapers.updatedAt)),
      db.select({ id: researchProjects.id, title: researchProjects.title }).from(researchProjects).where(eq(researchProjects.userId, userId)),
      db.select({
        id: researchSubmissions.id,
        paperId: researchSubmissions.paperId,
        submissionCode: researchSubmissions.submissionCode,
        status: researchSubmissions.status,
        assignedReviewer: researchSubmissions.assignedReviewer,
        lastStatusUpdate: researchSubmissions.lastStatusUpdate,
      }).from(researchSubmissions).where(eq(researchSubmissions.userId, userId)),
    ]);
    const projMap = new Map(projectRows.map((p) => [p.id, p.title]));
    const subByPaper = new Map(submissionRows.map((s) => [s.paperId, s]));
    const ids = paperRows.map((p) => p.id);

    const [authors, versions] = ids.length
      ? await Promise.all([
          db.select().from(paperAuthors).where(inArray(paperAuthors.paperId, ids)).orderBy(asc(paperAuthors.authorOrder)),
          db.select({
            id: paperVersions.id,
            paperId: paperVersions.paperId,
            versionNumber: paperVersions.versionNumber,
            fileName: paperVersions.fileName,
            fileMimeType: paperVersions.fileMimeType,
            fileSizeBytes: paperVersions.fileSizeBytes,
            changeNote: paperVersions.changeNote,
            uploadedAt: paperVersions.uploadedAt,
          }).from(paperVersions).where(inArray(paperVersions.paperId, ids)).orderBy(desc(paperVersions.versionNumber)),
        ])
      : [[], []];

    const authorMap = new Map<number, typeof authors>();
    for (const a of authors) {
      const arr = authorMap.get(a.paperId) ?? [];
      arr.push(a);
      authorMap.set(a.paperId, arr);
    }
    const verMap = new Map<number, typeof versions>();
    for (const v of versions) {
      const arr = verMap.get(v.paperId) ?? [];
      arr.push(v);
      verMap.set(v.paperId, arr);
    }

    res.json(
      paperRows.map((p) => ({
        ...p,
        projectTitle: p.projectId ? projMap.get(p.projectId) ?? undefined : undefined,
        authors: authorMap.get(p.id) ?? [],
        versions: verMap.get(p.id) ?? [],
        submissionInfo: subByPaper.get(p.id) ?? null,
      }))
    );
  } catch (error) {
    handleDbError(res, 'Papers fetch failed', error);
  }
});

router.post('/papers', upload.single('file'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const schema = z.object({
      title: z.string().trim().min(4).max(240),
      abstract: z.string().trim().min(20).max(5000),
      keywords: z.string().trim().max(500).optional(),
      domain: z.string().trim().min(2).max(120),
      citationsText: z.string().trim().max(4000).optional(),
      projectId: z.string().optional(),
      authorsText: z.string().trim().min(2).max(500),
      changeNote: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide paper title, abstract (min 20 characters), domain, and authors.' });
      return;
    }

    if (req.file) {
      const ext = getExtension(req.file.originalname);
      if (!ALLOWED_PAPER_EXT.has(ext)) {
        res.status(400).json({ error: 'Research paper uploads must be PDF files (.pdf).' });
        return;
      }
    }

    const projectIdNum = parsed.data.projectId ? parseNumericId(parsed.data.projectId) : null;
    if (!(await verifyOwnedProjectId(userId, projectIdNum))) {
      res.status(403).json({ error: 'Selected project does not belong to your account.' });
      return;
    }

    const [created] = await db
      .insert(researchPapers)
      .values({
        userId,
        projectId: projectIdNum,
        title: parsed.data.title,
        abstract: parsed.data.abstract,
        keywords: parsed.data.keywords ?? '',
        domain: parsed.data.domain,
        citationsText: parsed.data.citationsText ?? '',
        status: 'Draft',
        currentVersion: 1,
        isSample: false,
      })
      .returning();

    const authorNames = parsed.data.authorsText
      .split(',')
      .map((a) => a.trim())
      .filter((a) => a.length > 0);
    for (let i = 0; i < authorNames.length; i++) {
      await db.insert(paperAuthors).values({
        paperId: created.id,
        fullName: authorNames[i],
        affiliation: '',
        email: i === 0 ? req.user!.email ?? '' : '',
        authorOrder: i + 1,
        isCorresponding: i === 0,
      });
    }

    if (req.file) {
      await db.insert(paperVersions).values({
        paperId: created.id,
        versionNumber: 1,
        fileName: sanitizeDownloadFilename(req.file.originalname, 'manuscript-v1.pdf'),
        fileMimeType: 'application/pdf',
        fileSizeBytes: req.file.size,
        fileContentBase64: req.file.buffer.toString('base64'),
        changeNote: parsed.data.changeNote || 'Initial PDF upload.',
      });
    }

    await logUserActivity(userId, 'Paper', 'Research paper draft created', `Created "${created.title}".`, 'papers', created.id);
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Paper create failed', error);
  }
});

router.patch('/papers/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid paper ID.' });
      return;
    }
    const schema = z.object({
      title: z.string().trim().min(4).max(240).optional(),
      abstract: z.string().trim().min(20).max(5000).optional(),
      keywords: z.string().trim().max(500).optional(),
      domain: z.string().trim().min(2).max(120).optional(),
      citationsText: z.string().trim().max(4000).optional(),
      projectId: z.number().int().positive().nullable().optional(),
      authorsText: z.string().trim().min(2).max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid paper metadata.' });
      return;
    }
    if (parsed.data.projectId !== undefined && !(await verifyOwnedProjectId(userId, parsed.data.projectId))) {
      res.status(403).json({ error: 'Selected project does not belong to your account.' });
      return;
    }

    const { authorsText, ...metaFields } = parsed.data;
    const [updated] = await db
      .update(researchPapers)
      .set({ ...metaFields, updatedAt: new Date() })
      .where(and(eq(researchPapers.id, id), eq(researchPapers.userId, userId)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Paper not found.' });
      return;
    }

    if (authorsText !== undefined) {
      const names = authorsText.split(',').map((n) => n.trim()).filter(Boolean);
      if (names.length > 0) {
        await db.delete(paperAuthors).where(eq(paperAuthors.paperId, id));
        for (let i = 0; i < names.length; i++) {
          await db.insert(paperAuthors).values({
            paperId: id,
            fullName: names[i],
            affiliation: '',
            email: i === 0 ? req.user!.email ?? '' : '',
            authorOrder: i + 1,
            isCorresponding: i === 0,
          });
        }
      }
    }

    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Paper update failed', error);
  }
});

router.post('/papers/:id/versions', upload.single('file'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const paperId = parseNumericId(req.params.id);
    if (!paperId) {
      res.status(400).json({ error: 'Invalid paper ID.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please select a PDF file to upload.' });
      return;
    }
    if (!ALLOWED_PAPER_EXT.has(getExtension(req.file.originalname))) {
      res.status(400).json({ error: 'Only PDF files (.pdf) are allowed for research papers.' });
      return;
    }

    const [paper] = await db
      .select()
      .from(researchPapers)
      .where(and(eq(researchPapers.id, paperId), eq(researchPapers.userId, userId)))
      .limit(1);
    if (!paper) {
      res.status(404).json({ error: 'Paper not found.' });
      return;
    }

    const nextVer = paper.currentVersion + 1;
    const note = typeof req.body.changeNote === 'string' && req.body.changeNote.trim()
      ? req.body.changeNote.trim().slice(0, 300)
      : `Uploaded revised manuscript v${nextVer}`;

    const [version] = await db
      .insert(paperVersions)
      .values({
        paperId,
        versionNumber: nextVer,
        fileName: sanitizeDownloadFilename(req.file.originalname, `manuscript-v${nextVer}.pdf`),
        fileMimeType: 'application/pdf',
        fileSizeBytes: req.file.size,
        fileContentBase64: req.file.buffer.toString('base64'),
        changeNote: note,
      })
      .returning({
        id: paperVersions.id,
        paperId: paperVersions.paperId,
        versionNumber: paperVersions.versionNumber,
        fileName: paperVersions.fileName,
        fileMimeType: paperVersions.fileMimeType,
        fileSizeBytes: paperVersions.fileSizeBytes,
        changeNote: paperVersions.changeNote,
        uploadedAt: paperVersions.uploadedAt,
      });

    await db
      .update(researchPapers)
      .set({ currentVersion: nextVer, updatedAt: new Date() })
      .where(eq(researchPapers.id, paperId));

    await logUserActivity(userId, 'Paper', `Manuscript updated to v${nextVer}`, `Uploaded revised PDF for "${paper.title}".`, 'papers', paperId);
    res.status(201).json(version);
  } catch (error) {
    handleDbError(res, 'Paper version upload failed', error);
  }
});

router.get('/papers/:paperId/versions/:versionId/download', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const paperId = parseNumericId(req.params.paperId);
    const versionId = parseNumericId(req.params.versionId);
    if (!paperId || !versionId) {
      res.status(400).json({ error: 'Invalid identifier.' });
      return;
    }
    const [paper] = await db
      .select({ id: researchPapers.id })
      .from(researchPapers)
      .where(and(eq(researchPapers.id, paperId), eq(researchPapers.userId, userId)))
      .limit(1);
    if (!paper) {
      res.status(404).json({ error: 'Paper not found.' });
      return;
    }
    const [version] = await db
      .select()
      .from(paperVersions)
      .where(and(eq(paperVersions.id, versionId), eq(paperVersions.paperId, paperId)))
      .limit(1);
    if (!version || !version.fileContentBase64) {
      res.status(404).json({ error: 'File version not found.' });
      return;
    }
    const buf = Buffer.from(version.fileContentBase64, 'base64');
    res.setHeader('Content-Type', version.fileMimeType || 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadFilename(version.fileName, 'paper.pdf')}"`);
    res.send(buf);
  } catch (error) {
    handleDbError(res, 'Paper download failed', error);
  }
});

router.delete('/papers/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid paper ID.' });
      return;
    }
    const [paper] = await db
      .select({ id: researchPapers.id, status: researchPapers.status, title: researchPapers.title })
      .from(researchPapers)
      .where(and(eq(researchPapers.id, id), eq(researchPapers.userId, userId)))
      .limit(1);
    if (!paper) {
      res.status(404).json({ error: 'Paper not found.' });
      return;
    }
    if (paper.status !== 'Draft') {
      res.status(403).json({ error: 'Only draft papers may be deleted. Submitted papers are retained for audit history.' });
      return;
    }
    await db.delete(researchPapers).where(and(eq(researchPapers.id, id), eq(researchPapers.userId, userId)));
    await logUserActivity(userId, 'Paper', 'Draft paper deleted', `Deleted draft "${paper.title}".`, 'papers', null);
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Paper delete failed', error);
  }
});

// ==================== SUBMISSIONS (RBAC ENFORCED) ====================

router.get('/submissions', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [subs, papers] = await Promise.all([
      db.select().from(researchSubmissions).where(eq(researchSubmissions.userId, userId)).orderBy(desc(researchSubmissions.updatedAt)),
      db.select({ id: researchPapers.id, title: researchPapers.title, domain: researchPapers.domain }).from(researchPapers).where(eq(researchPapers.userId, userId)),
    ]);
    const pMap = new Map(papers.map((p) => [p.id, p]));
    res.json(
      subs.map((s) => ({
        ...s,
        paperTitle: pMap.get(s.paperId)?.title ?? 'Manuscript',
        paperDomain: pMap.get(s.paperId)?.domain ?? 'General',
        statusHistory: safeJsonParse(s.statusHistoryJson),
      }))
    );
  } catch (error) {
    handleDbError(res, 'Submissions fetch failed', error);
  }
});

router.post('/submissions', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const schema = z.object({
      paperId: z.number().int().positive(),
      note: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a valid draft paper to submit.' });
      return;
    }

    const [paper] = await db
      .select()
      .from(researchPapers)
      .where(and(eq(researchPapers.id, parsed.data.paperId), eq(researchPapers.userId, userId)))
      .limit(1);
    if (!paper) {
      res.status(404).json({ error: 'Paper not found.' });
      return;
    }
    if (paper.status !== 'Draft') {
      res.status(409).json({ error: 'Only draft papers can be newly submitted for review.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const code = `SUB-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
    const [profile] = await db.select({ fullName: researcherProfiles.fullName }).from(researcherProfiles).where(eq(researcherProfiles.userId, userId)).limit(1);
    const actor = profile?.fullName ?? 'Researcher';

    const history = [
      { status: 'Draft', date: today, note: 'Paper finalized for submission.', actor },
      { status: 'Submitted', date: today, note: parsed.data.note || 'Submitted for editorial verification.', actor },
    ];

    const [sub] = await db
      .insert(researchSubmissions)
      .values({
        userId,
        paperId: paper.id,
        submissionCode: code,
        submissionDate: today,
        status: 'Submitted',
        lastStatusUpdate: today,
        assignedReviewer: 'Pending assignment',
        requiredAction: 'Awaiting editorial verification',
        statusHistoryJson: JSON.stringify(history),
        isSample: false,
      })
      .returning();

    await db.update(researchPapers).set({ status: 'Submitted', updatedAt: new Date() }).where(eq(researchPapers.id, paper.id));
    await createUserNotification(
      userId,
      'Submission Status',
      `Paper submitted (${code})`,
      `"${paper.title}" is now awaiting initial editorial verification.`,
      'submissions',
      sub.id
    );
    await logUserActivity(userId, 'Submission', 'Paper submitted for review', `Submitted "${paper.title}" as ${code}.`, 'submissions', sub.id);

    res.status(201).json({ ...sub, paperTitle: paper.title, paperDomain: paper.domain, statusHistory: history });
  } catch (error) {
    handleDbError(res, 'Paper submission failed', error);
  }
});

// Researchers may ONLY resubmit when current status is "Revision Required".
router.post('/submissions/:id/resubmit', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid submission ID.' });
      return;
    }
    const [sub] = await db
      .select()
      .from(researchSubmissions)
      .where(and(eq(researchSubmissions.id, id), eq(researchSubmissions.userId, userId)))
      .limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (sub.status !== 'Revision Required') {
      res.status(403).json({
        error: 'Only submissions marked "Revision Required" may be resubmitted. Approvals and publication decisions are restricted to editorial/reviewer roles.',
      });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const [profile] = await db.select({ fullName: researcherProfiles.fullName }).from(researcherProfiles).where(eq(researcherProfiles.userId, userId)).limit(1);
    const note = typeof req.body.note === 'string' && req.body.note.trim()
      ? req.body.note.trim().slice(0, 500)
      : 'Revised manuscript resubmitted addressing peer review feedback.';

    const history = safeJsonParse(sub.statusHistoryJson);
    history.push({ status: 'Resubmitted', date: today, note, actor: profile?.fullName ?? 'Researcher' });

    const [updated] = await db
      .update(researchSubmissions)
      .set({
        status: 'Resubmitted',
        lastStatusUpdate: today,
        requiredAction: 'Awaiting reviewer re-evaluation',
        statusHistoryJson: JSON.stringify(history),
        updatedAt: new Date(),
      })
      .where(eq(researchSubmissions.id, id))
      .returning();

    await db.update(researchPapers).set({ status: 'Resubmitted', updatedAt: new Date() }).where(eq(researchPapers.id, sub.paperId));
    await createUserNotification(
      userId,
      'Submission Status',
      `Revision resubmitted (${sub.submissionCode})`,
      'Your revised manuscript has been returned to the assigned reviewer panel.',
      'submissions',
      sub.id
    );
    await logUserActivity(userId, 'Submission', 'Revised paper resubmitted', `Resubmitted ${sub.submissionCode} for re-evaluation.`, 'submissions', sub.id);

    res.json({ ...updated, statusHistory: history });
  } catch (error) {
    handleDbError(res, 'Resubmission failed', error);
  }
});

// ==================== REVIEWER FEEDBACK ====================

router.get('/feedback', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [fbRows, subs, papers] = await Promise.all([
      db.select().from(reviewerFeedback).where(eq(reviewerFeedback.userId, userId)).orderBy(desc(reviewerFeedback.createdAt)),
      db.select({ id: researchSubmissions.id, submissionCode: researchSubmissions.submissionCode, status: researchSubmissions.status }).from(researchSubmissions).where(eq(researchSubmissions.userId, userId)),
      db.select({ id: researchPapers.id, title: researchPapers.title, currentVersion: researchPapers.currentVersion }).from(researchPapers).where(eq(researchPapers.userId, userId)),
    ]);
    const sMap = new Map(subs.map((s) => [s.id, s]));
    const pMap = new Map(papers.map((p) => [p.id, p]));
    res.json(
      fbRows.map(({ confidentialAdminRemarks: _hidden, sectionCommentsJson, ...fb }) => {
        let sectionComments: unknown[] = [];
        try {
          const parsed = JSON.parse(sectionCommentsJson || '[]');
          if (Array.isArray(parsed)) sectionComments = parsed;
        } catch {
          sectionComments = [];
        }
        return {
          ...fb,
          sectionComments,
          submissionCode: sMap.get(fb.submissionId)?.submissionCode ?? '',
          submissionStatus: sMap.get(fb.submissionId)?.status ?? '',
          paperTitle: pMap.get(fb.paperId)?.title ?? 'Manuscript',
          paperVersion: pMap.get(fb.paperId)?.currentVersion ?? 1,
        };
      })
    );
  } catch (error) {
    handleDbError(res, 'Feedback fetch failed', error);
  }
});

router.post('/feedback/:id/respond', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }
    const schema = z.object({ response: z.string().trim().min(5).max(3000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please write a substantive response before submitting.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(reviewerFeedback)
      .where(and(eq(reviewerFeedback.id, id), eq(reviewerFeedback.userId, userId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Feedback record not found.' });
      return;
    }
    if (existing.isResolved) {
      res.status(403).json({ error: 'Resolved reviewer threads are locked for archival integrity.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const [updated] = await db
      .update(reviewerFeedback)
      .set({
        researcherResponse: parsed.data.response,
        respondedAt: today,
      })
      .where(and(eq(reviewerFeedback.id, id), eq(reviewerFeedback.userId, userId)))
      .returning();

    await logUserActivity(userId, 'Feedback', 'Response to reviewer submitted', `Saved response to ${updated.reviewerName}.`, 'feedback', updated.submissionId);
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Feedback response failed', error);
  }
});

// ==================== DATASETS ====================

router.get('/datasets', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [dsRows, projRows] = await Promise.all([
      db.select().from(datasets).where(eq(datasets.userId, userId)).orderBy(desc(datasets.updatedAt)),
      db.select({ id: researchProjects.id, title: researchProjects.title }).from(researchProjects).where(eq(researchProjects.userId, userId)),
    ]);
    const pMap = new Map(projRows.map((p) => [p.id, p.title]));
    const ids = dsRows.map((d) => d.id);
    const verRows = ids.length
      ? await db
          .select({
            id: datasetVersions.id,
            datasetId: datasetVersions.datasetId,
            versionNumber: datasetVersions.versionNumber,
            fileName: datasetVersions.fileName,
            fileMimeType: datasetVersions.fileMimeType,
            fileSizeBytes: datasetVersions.fileSizeBytes,
            recordCount: datasetVersions.recordCount,
            changeNote: datasetVersions.changeNote,
            uploadedAt: datasetVersions.uploadedAt,
          })
          .from(datasetVersions)
          .where(inArray(datasetVersions.datasetId, ids))
          .orderBy(desc(datasetVersions.versionNumber))
      : [];

    const vMap = new Map<number, typeof verRows>();
    for (const v of verRows) {
      const list = vMap.get(v.datasetId) ?? [];
      list.push(v);
      vMap.set(v.datasetId, list);
    }

    res.json(
      dsRows.map((d) => ({
        ...d,
        projectTitle: d.projectId ? pMap.get(d.projectId) ?? undefined : undefined,
        versions: vMap.get(d.id) ?? [],
      }))
    );
  } catch (error) {
    handleDbError(res, 'Datasets fetch failed', error);
  }
});

router.post('/datasets', upload.single('file'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const schema = z.object({
      title: z.string().trim().min(3).max(200),
      description: z.string().trim().min(10).max(2000),
      category: z.string().trim().min(2).max(120),
      keywords: z.string().trim().max(400).optional(),
      format: z.string().trim().max(40).optional(),
      license: z.string().trim().max(120).optional(),
      metadataSummary: z.string().trim().max(600).optional(),
      accessLevel: z.enum(['Public', 'Restricted', 'Private']),
      projectId: z.string().optional(),
      recordCount: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete title, description, category, and access level.' });
      return;
    }

    if (req.file && !ALLOWED_DATASET_EXT.has(getExtension(req.file.originalname))) {
      res.status(400).json({ error: 'Supported dataset formats: CSV, JSON, TSV, TXT, XLSX, ZIP, or PDF.' });
      return;
    }

    const projectIdNum = parsed.data.projectId ? parseNumericId(parsed.data.projectId) : null;
    if (!(await verifyOwnedProjectId(userId, projectIdNum))) {
      res.status(403).json({ error: 'Selected project does not belong to your account.' });
      return;
    }

    const [created] = await db
      .insert(datasets)
      .values({
        userId,
        projectId: projectIdNum,
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        keywords: parsed.data.keywords ?? '',
        format: parsed.data.format || (req.file ? getExtension(req.file.originalname).replace('.', '').toUpperCase() : 'CSV'),
        license: parsed.data.license || 'CC BY 4.0',
        metadataSummary: parsed.data.metadataSummary ?? '',
        accessLevel: parsed.data.accessLevel,
        currentVersion: 1,
        isSample: false,
      })
      .returning();

    if (req.file) {
      const parsedCount = Number(parsed.data.recordCount ?? 0);
      await db.insert(datasetVersions).values({
        datasetId: created.id,
        versionNumber: 1,
        fileName: sanitizeDownloadFilename(req.file.originalname, 'dataset-v1.csv'),
        fileMimeType: req.file.mimetype || 'application/octet-stream',
        fileSizeBytes: req.file.size,
        fileContentBase64: req.file.buffer.toString('base64'),
        recordCount: Number.isFinite(parsedCount) && parsedCount >= 0 ? Math.floor(parsedCount) : 0,
        changeNote: 'Initial dataset upload.',
      });
    }

    await logUserActivity(userId, 'Dataset', 'Dataset uploaded', `Added "${created.title}" (${created.accessLevel}).`, 'datasets', created.id);
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Dataset create failed', error);
  }
});

router.patch('/datasets/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid dataset ID.' });
      return;
    }
    const schema = z.object({
      title: z.string().trim().min(3).max(200).optional(),
      category: z.string().trim().min(2).max(120).optional(),
      keywords: z.string().trim().max(400).optional(),
      accessLevel: z.enum(['Public', 'Restricted', 'Private']).optional(),
      description: z.string().trim().min(10).max(2000).optional(),
      metadataSummary: z.string().trim().max(600).optional(),
      license: z.string().trim().max(120).optional(),
      projectId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid dataset update payload.' });
      return;
    }
    if (parsed.data.projectId !== undefined && !(await verifyOwnedProjectId(userId, parsed.data.projectId))) {
      res.status(403).json({ error: 'Selected project does not belong to your account.' });
      return;
    }
    const [updated] = await db
      .update(datasets)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(datasets.id, id), eq(datasets.userId, userId)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    await logUserActivity(userId, 'Dataset', 'Dataset metadata updated', `Updated "${updated.title}".`, 'datasets', updated.id);
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Dataset update failed', error);
  }
});

router.delete('/datasets/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid dataset ID.' });
      return;
    }
    const [ds] = await db
      .select({ id: datasets.id, title: datasets.title })
      .from(datasets)
      .where(and(eq(datasets.id, id), eq(datasets.userId, userId)))
      .limit(1);
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    await db.delete(datasets).where(and(eq(datasets.id, id), eq(datasets.userId, userId)));
    await logUserActivity(userId, 'Dataset', 'Dataset deleted', `Removed "${ds.title}".`, 'datasets', null);
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Dataset delete failed', error);
  }
});

router.post('/datasets/:id/versions', upload.single('file'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const datasetId = parseNumericId(req.params.id);
    if (!datasetId || !req.file) {
      res.status(400).json({ error: 'Please select a dataset file to upload.' });
      return;
    }
    if (!ALLOWED_DATASET_EXT.has(getExtension(req.file.originalname))) {
      res.status(400).json({ error: 'Supported dataset formats: CSV, JSON, TSV, TXT, XLSX, ZIP, or PDF.' });
      return;
    }
    const [ds] = await db.select().from(datasets).where(and(eq(datasets.id, datasetId), eq(datasets.userId, userId))).limit(1);
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const nextVer = ds.currentVersion + 1;
    const recCount = Number(req.body.recordCount ?? 0);
    const [ver] = await db
      .insert(datasetVersions)
      .values({
        datasetId,
        versionNumber: nextVer,
        fileName: sanitizeDownloadFilename(req.file.originalname, `dataset-v${nextVer}.csv`),
        fileMimeType: req.file.mimetype || 'application/octet-stream',
        fileSizeBytes: req.file.size,
        fileContentBase64: req.file.buffer.toString('base64'),
        recordCount: Number.isFinite(recCount) && recCount >= 0 ? Math.floor(recCount) : 0,
        changeNote: typeof req.body.changeNote === 'string' && req.body.changeNote.trim()
          ? req.body.changeNote.trim().slice(0, 300)
          : `Dataset updated to v${nextVer}`,
      })
      .returning({
        id: datasetVersions.id,
        datasetId: datasetVersions.datasetId,
        versionNumber: datasetVersions.versionNumber,
        fileName: datasetVersions.fileName,
        fileMimeType: datasetVersions.fileMimeType,
        fileSizeBytes: datasetVersions.fileSizeBytes,
        recordCount: datasetVersions.recordCount,
        changeNote: datasetVersions.changeNote,
        uploadedAt: datasetVersions.uploadedAt,
      });

    await db.update(datasets).set({ currentVersion: nextVer, updatedAt: new Date() }).where(eq(datasets.id, datasetId));
    await logUserActivity(userId, 'Dataset', `Dataset updated to v${nextVer}`, `Uploaded new version for "${ds.title}".`, 'datasets', datasetId);
    res.status(201).json(ver);
  } catch (error) {
    handleDbError(res, 'Dataset version upload failed', error);
  }
});

router.get('/datasets/:datasetId/versions/:versionId/download', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const datasetId = parseNumericId(req.params.datasetId);
    const versionId = parseNumericId(req.params.versionId);
    if (!datasetId || !versionId) {
      res.status(400).json({ error: 'Invalid identifier.' });
      return;
    }
    const [ds] = await db.select({ id: datasets.id }).from(datasets).where(and(eq(datasets.id, datasetId), eq(datasets.userId, userId))).limit(1);
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const [ver] = await db.select().from(datasetVersions).where(and(eq(datasetVersions.id, versionId), eq(datasetVersions.datasetId, datasetId))).limit(1);
    if (!ver || !ver.fileContentBase64) {
      res.status(404).json({ error: 'Dataset version file not found.' });
      return;
    }
    res.setHeader('Content-Type', ver.fileMimeType || 'text/csv');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadFilename(ver.fileName, 'dataset.csv')}"`);
    res.send(Buffer.from(ver.fileContentBase64, 'base64'));
  } catch (error) {
    handleDbError(res, 'Dataset download failed', error);
  }
});

// ==================== MENTORS & MESSAGES ====================

router.get('/mentors', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [mentorRows, messageRows] = await Promise.all([
      db.select().from(mentors).where(eq(mentors.userId, userId)).orderBy(asc(mentors.id)),
      db.select().from(messages).where(eq(messages.userId, userId)).orderBy(asc(messages.sentAt)),
    ]);
    res.json({ mentors: mentorRows, messages: messageRows });
  } catch (error) {
    handleDbError(res, 'Mentors fetch failed', error);
  }
});

router.post('/mentors/:id/messages', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const mentorId = parseNumericId(req.params.id);
    if (!mentorId) {
      res.status(400).json({ error: 'Invalid mentor ID.' });
      return;
    }
    const [mentor] = await db.select().from(mentors).where(and(eq(mentors.id, mentorId), eq(mentors.userId, userId))).limit(1);
    if (!mentor) {
      res.status(404).json({ error: 'Mentor not found.' });
      return;
    }
    const schema = z.object({
      body: z.string().trim().min(2).max(2000),
      isMeetingRequest: z.boolean().optional(),
      meetingDate: z.string().trim().max(80).optional(),
      meetingTopic: z.string().trim().max(180).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message content is required.' });
      return;
    }
    const [created] = await db
      .insert(messages)
      .values({
        userId,
        mentorId,
        senderRole: 'researcher',
        body: parsed.data.body,
        isMeetingRequest: Boolean(parsed.data.isMeetingRequest),
        meetingDate: parsed.data.meetingDate ?? '',
        meetingTopic: parsed.data.meetingTopic ?? '',
        meetingStatus: parsed.data.isMeetingRequest ? 'Requested' : '',
      })
      .returning();

    await logUserActivity(
      userId,
      'Mentor',
      parsed.data.isMeetingRequest ? 'Research discussion requested' : 'Message sent to mentor',
      `Contacted ${mentor.fullName}.`,
      'mentors',
      mentorId
    );
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Message send failed', error);
  }
});

router.delete('/mentors/messages/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid message ID.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(messages)
      .where(and(eq(messages.id, id), eq(messages.userId, userId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    if (existing.senderRole !== 'researcher' || !existing.isMeetingRequest) {
      res.status(403).json({ error: 'Only your own requested meeting items can be cancelled.' });
      return;
    }
    await db.delete(messages).where(and(eq(messages.id, id), eq(messages.userId, userId)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Meeting cancel failed', error);
  }
});

// ==================== PUBLICATIONS ====================

router.get('/publications', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rows = await db
      .select()
      .from(publications)
      .where(eq(publications.userId, userId))
      .orderBy(desc(publications.publishedDate));
    res.json(rows);
  } catch (error) {
    handleDbError(res, 'Publications fetch failed', error);
  }
});

const pubSchema = z.object({
  title: z.string().trim().min(4).max(240),
  venue: z.string().trim().min(2).max(200),
  venueType: z.string().trim().min(2).max(80),
  publishedDate: z.string().trim().min(4).max(30),
  doi: z.string().trim().max(120).optional(),
  authorsText: z.string().trim().min(2).max(400),
  domain: z.string().trim().min(2).max(120),
  citationCount: z.number().int().min(0).max(100000).optional(),
  abstract: z.string().trim().max(3000).optional(),
});

router.post('/publications', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = pubSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Complete publication title, venue, date, authors, and domain.' });
      return;
    }
    const [created] = await db
      .insert(publications)
      .values({
        userId,
        title: parsed.data.title,
        venue: parsed.data.venue,
        venueType: parsed.data.venueType,
        publishedDate: parsed.data.publishedDate,
        doi: parsed.data.doi ?? '',
        authorsText: parsed.data.authorsText,
        domain: parsed.data.domain,
        citationCount: parsed.data.citationCount ?? 0,
        abstract: parsed.data.abstract ?? '',
        isSample: false,
      })
      .returning();
    await logUserActivity(userId, 'Publication', 'Publication record added', `Added "${created.title}".`, 'publications', created.id);
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Publication create failed', error);
  }
});

router.patch('/publications/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid publication ID.' });
      return;
    }
    const parsed = pubSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid publication update details.' });
      return;
    }
    const [updated] = await db
      .update(publications)
      .set(parsed.data)
      .where(and(eq(publications.id, id), eq(publications.userId, userId)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Publication not found.' });
      return;
    }
    await logUserActivity(userId, 'Publication', 'Publication updated', `Updated "${updated.title}".`, 'publications', updated.id);
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Publication update failed', error);
  }
});

router.delete('/publications/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid publication ID.' });
      return;
    }
    await db
      .delete(publications)
      .where(and(eq(publications.id, id), eq(publications.userId, userId)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Publication delete failed', error);
  }
});

// ==================== NOTIFICATIONS ====================

router.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt));
    res.json(rows);
  } catch (error) {
    handleDbError(res, 'Notifications fetch failed', error);
  }
});

router.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .returning();
    res.json(updated ?? { ok: true });
  } catch (error) {
    handleDbError(res, 'Notification update failed', error);
  }
});

router.post('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, userId));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Mark all read failed', error);
  }
});

// ==================== SETTINGS ====================

router.get('/settings', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [row] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    res.json(
      row ?? {
        emailNotifications: true,
        deadlineReminders: true,
        reviewerAlerts: true,
        collaborationAlerts: true,
        digestFrequency: 'Weekly',
        profileVisibility: 'Academic Network',
        datasetDefaultAccess: 'Restricted',
        orcidPublicSync: true,
        showEmailInDirectory: false,
      }
    );
  } catch (error) {
    handleDbError(res, 'Settings fetch failed', error);
  }
});

router.put('/settings', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const schema = z.object({
      emailNotifications: z.boolean(),
      deadlineReminders: z.boolean(),
      reviewerAlerts: z.boolean(),
      collaborationAlerts: z.boolean(),
      digestFrequency: z.enum(['Daily', 'Weekly', 'Bi-weekly', 'Off']),
      profileVisibility: z.enum(['Public', 'Academic Network', 'Private']),
      datasetDefaultAccess: z.enum(['Public', 'Restricted', 'Private']),
      orcidPublicSync: z.boolean(),
      showEmailInDirectory: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }
    const values = {
      ...parsed.data,
      showEmailInDirectory: parsed.data.showEmailInDirectory ?? false,
    };
    const [updated] = await db
      .insert(userSettings)
      .values({ userId, ...values, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { ...values, updatedAt: new Date() },
      })
      .returning();
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Settings update failed', error);
  }
});

router.use(phase26Router);

export default router;

