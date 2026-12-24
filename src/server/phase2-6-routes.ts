import { Router } from 'express';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  users,
  researcherProfiles,
  researchProjects,
  projectMembers,
  researchPapers,
  paperVersions,
  researchSubmissions,
  reviewerAssignments,
  reviewerFeedback,
  datasets,
  publications,
  collaborations,
  collaborationInvitations,
  userSettings,
  mentorApplications,
  mentorApplicationDocuments,
  mentorVerificationHistory,
  mentorAssignments,
  mentorThreadMessages,
  savedExternalPapers,
  researcherInquiries,
  researcherInquiryMessages,
  userBlocks,
  moderationReports,
  adminAuditLog,
} from '../db/schema.ts';
import { normalizeRole, requireRole, type AuthRequest, type UserRole } from '../middleware/auth.ts';
import {
  createUserNotification,
  getExtension,
  handleDbError,
  logUserActivity,
  parseNumericId,
  sanitizeDownloadFilename,
} from './helpers.ts';
import { lookupByDoi, searchExternalResearchLibrary } from './library.ts';

const ALLOWED_MENTOR_DOC_EXT = new Set(['.pdf', '.docx', '.png', '.jpg', '.jpeg']);
const ORCID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
const MAX_DOC_BYTES = 8 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_DOC_BYTES },
});

const MENTOR_VERIFICATION_STATUSES = [
  'Not Submitted',
  'Verification Pending',
  'Under Verification',
  'Verified',
  'Rejected',
  'Additional Information Required',
] as const;

const SUBMISSION_STATUS_ENUM = [
  'Draft',
  'Submitted',
  'Under Initial Review',
  'Under Peer Review',
  'Revision Required',
  'Resubmitted',
  'Approved',
  'Rejected',
  'Published',
] as const;

const INQUIRY_TYPES = [
  'Research Question',
  'Clarification',
  'Collaboration Proposal',
  'Method / Dataset Discussion',
] as const;

// Simple in-memory sliding-window rate limiter for messaging & inquiries
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxRequests) return false;
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

function sanitizeHttpUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function safeJsonParseArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function logAdminAudit(
  adminUserId: number,
  action: string,
  targetType: string,
  targetId: number | null,
  summary: string
): Promise<void> {
  try {
    await db.insert(adminAuditLog).values({ adminUserId, action, targetType, targetId, summary });
  } catch (err) {
    console.error('Admin audit insert failed:', err);
  }
}

async function notifyAdmins(category: string, title: string, description: string, targetModule: string, targetId?: number | null) {
  try {
    const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'ADMIN'));
    await Promise.all(
      admins.map((a) => createUserNotification(a.id, category, title, description, targetModule, targetId ?? null))
    );
  } catch (err) {
    console.error('Admin notification fanout failed:', err);
  }
}

async function isBlockedBetween(userA: number, userB: number): Promise<boolean> {
  const rows = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerUserId, userA), eq(userBlocks.blockedUserId, userB)),
        and(eq(userBlocks.blockerUserId, userB), eq(userBlocks.blockedUserId, userA))
      )
    )
    .limit(1);
  return rows.length > 0;
}

// Public read-only External Research Library router (mount BEFORE requireAuth)
export const publicLibraryRouter = Router();

publicLibraryRouter.get('/library/search', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 160) : '';
    const year = typeof req.query.year === 'string' ? req.query.year.slice(0, 10) : '';
    const source = typeof req.query.source === 'string' ? req.query.source.slice(0, 30) : 'all';
    const domain = typeof req.query.domain === 'string' ? req.query.domain.slice(0, 80) : 'All';
    const access = typeof req.query.access === 'string' ? req.query.access.slice(0, 30) : 'all';
    const result = await searchExternalResearchLibrary({ query: q, year, source, domain, access });
    res.json(result);
  } catch (error) {
    handleDbError(res, 'External research library search failed', error);
  }
});

publicLibraryRouter.get('/library/doi', async (req, res) => {
  try {
    const doi = typeof req.query.doi === 'string' ? req.query.doi.trim().slice(0, 140) : '';
    if (!doi) {
      res.status(400).json({ error: 'Please enter a valid DOI (e.g., 10.1038/nature12373).' });
      return;
    }
    const found = await lookupByDoi(doi);
    if (!found) {
      res.status(404).json({ error: 'No record found for this DOI in Crossref or OpenAlex.' });
      return;
    }
    res.json(found);
  } catch (error) {
    handleDbError(res, 'DOI lookup failed', error);
  }
});

// Authenticated router for Phases 2–6 (mount AFTER requireAuth)
const router = Router();

// ==================== PHASE 2: MENTOR APPLICATIONS & VERIFICATION ====================

const mentorApplicationSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  institution: z.string().trim().min(2).max(200),
  department: z.string().trim().max(160).optional(),
  designation: z.string().trim().min(2).max(120),
  academicQualifications: z.string().trim().min(2).max(1000),
  researchDomains: z.string().trim().min(2).max(600),
  professionalEmail: z.string().trim().email().max(160),
  orcidId: z.string().trim().max(60).optional(),
  biography: z.string().trim().max(2000).optional(),
  officeHours: z.string().trim().max(200).optional(),
});

router.get('/mentor-applications/me', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [app] = await db
      .select()
      .from(mentorApplications)
      .where(eq(mentorApplications.userId, userId))
      .limit(1);
    if (!app) {
      res.json({ application: null, documents: [], history: [] });
      return;
    }
    const [docs, history] = await Promise.all([
      db
        .select({
          id: mentorApplicationDocuments.id,
          applicationId: mentorApplicationDocuments.applicationId,
          fileName: mentorApplicationDocuments.fileName,
          fileMimeType: mentorApplicationDocuments.fileMimeType,
          fileSizeBytes: mentorApplicationDocuments.fileSizeBytes,
          uploadedAt: mentorApplicationDocuments.uploadedAt,
        })
        .from(mentorApplicationDocuments)
        .where(eq(mentorApplicationDocuments.applicationId, app.id))
        .orderBy(desc(mentorApplicationDocuments.uploadedAt)),
      db
        .select({
          id: mentorVerificationHistory.id,
          actorName: mentorVerificationHistory.actorName,
          fromStatus: mentorVerificationHistory.fromStatus,
          toStatus: mentorVerificationHistory.toStatus,
          publicRemarks: mentorVerificationHistory.publicRemarks,
          createdAt: mentorVerificationHistory.createdAt,
        })
        .from(mentorVerificationHistory)
        .where(eq(mentorVerificationHistory.applicationId, app.id))
        .orderBy(desc(mentorVerificationHistory.createdAt)),
    ]);
    // privateAdminRemarks intentionally omitted for non-admin callers
    res.json({ application: app, documents: docs, history });
  } catch (error) {
    handleDbError(res, 'Mentor application fetch failed', error);
  }
});

router.put('/mentor-applications/me', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const parsed = mentorApplicationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required mentor application fields.' });
      return;
    }
    const data = parsed.data;
    if (data.orcidId && !ORCID_REGEX.test(data.orcidId)) {
      res.status(400).json({ error: 'ORCID iD must follow the format 0000-0000-0000-0000.' });
      return;
    }
    const [existing] = await db
      .select({ id: mentorApplications.id, verificationStatus: mentorApplications.verificationStatus })
      .from(mentorApplications)
      .where(eq(mentorApplications.userId, userId))
      .limit(1);

    const payload = {
      fullName: data.fullName,
      institution: data.institution,
      department: data.department ?? '',
      designation: data.designation,
      academicQualifications: data.academicQualifications,
      researchDomains: data.researchDomains,
      professionalEmail: data.professionalEmail,
      orcidId: data.orcidId ?? '',
      biography: data.biography ?? '',
      officeHours: data.officeHours ?? '',
      updatedAt: new Date(),
    };

    const [saved] = existing
      ? await db
          .update(mentorApplications)
          .set(payload)
          .where(eq(mentorApplications.id, existing.id))
          .returning()
      : await db
          .insert(mentorApplications)
          .values({ userId, ...payload, verificationStatus: 'Not Submitted' })
          .returning();

    res.json(saved);
  } catch (error) {
    handleDbError(res, 'Mentor application save failed', error);
  }
});

router.post('/mentor-applications/me/submit', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const [app] = await db
      .select()
      .from(mentorApplications)
      .where(eq(mentorApplications.userId, userId))
      .limit(1);
    if (!app) {
      res.status(400).json({ error: 'Save your mentor application details before submitting.' });
      return;
    }
    if (app.verificationStatus === 'Verified') {
      res.status(400).json({ error: 'Your mentor profile is already verified.' });
      return;
    }
    const prevStatus = app.verificationStatus;
    const [updated] = await db
      .update(mentorApplications)
      .set({
        verificationStatus: 'Verification Pending',
        submittedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(mentorApplications.id, app.id))
      .returning();

    await db.insert(mentorVerificationHistory).values({
      applicationId: app.id,
      actorUserId: userId,
      actorName: req.dbUserName ?? app.fullName,
      fromStatus: prevStatus,
      toStatus: 'Verification Pending',
      publicRemarks: 'Application submitted for administrator verification.',
      privateAdminRemarks: '',
    });

    await notifyAdmins(
      'Mentor Verification',
      'Mentor verification application submitted',
      `${app.fullName} (${app.institution}) submitted a mentor verification application.`,
      'admin',
      app.id
    );
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Mentor application submit failed', error);
  }
});

router.post('/mentor-applications/me/documents', upload.single('document'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    if (!req.file) {
      res.status(400).json({ error: 'Select a supporting document to upload.' });
      return;
    }
    const ext = getExtension(req.file.originalname);
    if (!ALLOWED_MENTOR_DOC_EXT.has(ext)) {
      res.status(400).json({ error: 'Supported document types: PDF, DOCX, PNG, JPG, or JPEG.' });
      return;
    }
    const [app] = await db
      .select({ id: mentorApplications.id })
      .from(mentorApplications)
      .where(eq(mentorApplications.userId, userId))
      .limit(1);
    if (!app) {
      res.status(400).json({ error: 'Save your mentor application details before uploading documents.' });
      return;
    }
    const safeName = sanitizeDownloadFilename(req.file.originalname, 'credential.pdf');
    const [doc] = await db
      .insert(mentorApplicationDocuments)
      .values({
        applicationId: app.id,
        fileName: safeName,
        fileMimeType: req.file.mimetype || 'application/octet-stream',
        fileSizeBytes: req.file.size,
        fileContentBase64: req.file.buffer.toString('base64'),
      })
      .returning({
        id: mentorApplicationDocuments.id,
        applicationId: mentorApplicationDocuments.applicationId,
        fileName: mentorApplicationDocuments.fileName,
        fileMimeType: mentorApplicationDocuments.fileMimeType,
        fileSizeBytes: mentorApplicationDocuments.fileSizeBytes,
        uploadedAt: mentorApplicationDocuments.uploadedAt,
      });
    res.status(201).json(doc);
  } catch (error) {
    handleDbError(res, 'Mentor document upload failed', error);
  }
});

router.get('/mentor-applications/:appId/documents/:docId/download', async (req: AuthRequest, res) => {
  try {
    const appId = parseNumericId(req.params.appId);
    const docId = parseNumericId(req.params.docId);
    if (!appId || !docId) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const [app] = await db
      .select({ id: mentorApplications.id, userId: mentorApplications.userId })
      .from(mentorApplications)
      .where(eq(mentorApplications.id, appId))
      .limit(1);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (app.userId !== req.dbUserId && req.dbUserRole !== 'ADMIN') {
      res.status(403).json({ error: 'You do not have permission to download this document.' });
      return;
    }
    const [doc] = await db
      .select()
      .from(mentorApplicationDocuments)
      .where(and(eq(mentorApplicationDocuments.id, docId), eq(mentorApplicationDocuments.applicationId, appId)))
      .limit(1);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.setHeader('Content-Type', doc.fileMimeType || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadFilename(doc.fileName, 'credential.pdf')}"`);
    res.send(Buffer.from(doc.fileContentBase64, 'base64'));
  } catch (error) {
    handleDbError(res, 'Mentor document download failed', error);
  }
});

router.delete('/mentor-applications/me/documents/:docId', async (req: AuthRequest, res) => {
  try {
    const docId = parseNumericId(req.params.docId);
    if (!docId) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const [app] = await db
      .select({ id: mentorApplications.id, verificationStatus: mentorApplications.verificationStatus })
      .from(mentorApplications)
      .where(eq(mentorApplications.userId, req.dbUserId!))
      .limit(1);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    await db
      .delete(mentorApplicationDocuments)
      .where(and(eq(mentorApplicationDocuments.id, docId), eq(mentorApplicationDocuments.applicationId, app.id)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Mentor document delete failed', error);
  }
});

// Only VERIFIED active mentors are listed for assignment requests
router.get('/mentors/verified', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        applicationId: mentorApplications.id,
        userId: mentorApplications.userId,
        fullName: mentorApplications.fullName,
        institution: mentorApplications.institution,
        department: mentorApplications.department,
        designation: mentorApplications.designation,
        researchDomains: mentorApplications.researchDomains,
        academicQualifications: mentorApplications.academicQualifications,
        orcidId: mentorApplications.orcidId,
        biography: mentorApplications.biography,
        officeHours: mentorApplications.officeHours,
        verificationStatus: mentorApplications.verificationStatus,
        avatarUrl: researcherProfiles.avatarUrl,
      })
      .from(mentorApplications)
      .innerJoin(users, eq(users.id, mentorApplications.userId))
      .leftJoin(researcherProfiles, eq(researcherProfiles.userId, mentorApplications.userId))
      .where(and(eq(mentorApplications.verificationStatus, 'Verified'), eq(users.accountStatus, 'Active')))
      .orderBy(asc(mentorApplications.fullName));
    res.json(rows);
  } catch (error) {
    handleDbError(res, 'Verified mentors fetch failed', error);
  }
});

router.get('/mentor-assignments', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const isAdmin = req.dbUserRole === 'ADMIN';
    const rows = await db
      .select()
      .from(mentorAssignments)
      .where(
        isAdmin
          ? undefined
          : or(eq(mentorAssignments.researcherUserId, userId), eq(mentorAssignments.mentorUserId, userId))
      )
      .orderBy(desc(mentorAssignments.updatedAt));

    const userIds = Array.from(new Set(rows.flatMap((r) => [r.researcherUserId, r.mentorUserId])));
    const projectIds = Array.from(new Set(rows.map((r) => r.projectId).filter((id): id is number => Boolean(id))));

    const [profiles, mentorApps, projects] = await Promise.all([
      userIds.length
        ? db
            .select({ userId: researcherProfiles.userId, fullName: researcherProfiles.fullName, institution: researcherProfiles.institution, avatarUrl: researcherProfiles.avatarUrl })
            .from(researcherProfiles)
            .where(inArray(researcherProfiles.userId, userIds))
        : Promise.resolve([]),
      userIds.length
        ? db
            .select({ userId: mentorApplications.userId, designation: mentorApplications.designation, institution: mentorApplications.institution, verificationStatus: mentorApplications.verificationStatus, researchDomains: mentorApplications.researchDomains, officeHours: mentorApplications.officeHours })
            .from(mentorApplications)
            .where(inArray(mentorApplications.userId, userIds))
        : Promise.resolve([]),
      projectIds.length
        ? db.select({ id: researchProjects.id, title: researchProjects.title }).from(researchProjects).where(inArray(researchProjects.id, projectIds))
        : Promise.resolve([]),
    ]);

    const profMap = new Map(profiles.map((p) => [p.userId, p]));
    const appMap = new Map(mentorApps.map((a) => [a.userId, a]));
    const projMap = new Map(projects.map((p) => [p.id, p.title]));

    res.json(
      rows.map((r) => {
        const resProf = profMap.get(r.researcherUserId);
        const menProf = profMap.get(r.mentorUserId);
        const menApp = appMap.get(r.mentorUserId);
        return {
          ...r,
          adminNotes: isAdmin ? r.adminNotes : '',
          researcherName: resProf?.fullName ?? 'Researcher',
          researcherInstitution: resProf?.institution ?? '',
          mentorName: menProf?.fullName ?? 'Mentor',
          mentorInstitution: menApp?.institution ?? menProf?.institution ?? '',
          mentorDesignation: menApp?.designation ?? '',
          mentorVerificationStatus: menApp?.verificationStatus ?? 'Not Submitted',
          mentorDomains: menApp?.researchDomains ?? '',
          mentorOfficeHours: menApp?.officeHours ?? '',
          mentorAvatarUrl: menProf?.avatarUrl ?? '',
          projectTitle: r.projectId ? projMap.get(r.projectId) ?? '' : '',
          viewerRole:
            r.mentorUserId === userId ? 'mentor' : r.researcherUserId === userId ? 'researcher' : 'admin',
        };
      })
    );
  } catch (error) {
    handleDbError(res, 'Mentor assignments fetch failed', error);
  }
});

router.post('/mentor-assignments/request', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const schema = z.object({
      mentorUserId: z.number().int().positive(),
      projectId: z.number().int().positive().nullable().optional(),
      requestMessage: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a verified mentor to send a request.' });
      return;
    }
    if (parsed.data.mentorUserId === userId) {
      res.status(400).json({ error: 'You cannot request yourself as a mentor.' });
      return;
    }
    // Enforce VERIFIED mentor requirement server-side
    const [verifiedApp] = await db
      .select({ id: mentorApplications.id, fullName: mentorApplications.fullName })
      .from(mentorApplications)
      .innerJoin(users, eq(users.id, mentorApplications.userId))
      .where(
        and(
          eq(mentorApplications.userId, parsed.data.mentorUserId),
          eq(mentorApplications.verificationStatus, 'Verified'),
          eq(users.accountStatus, 'Active')
        )
      )
      .limit(1);
    if (!verifiedApp) {
      res.status(400).json({ error: 'Only verified active mentors are available for assignment.' });
      return;
    }
    if (parsed.data.projectId) {
      const [proj] = await db
        .select({ id: researchProjects.id })
        .from(researchProjects)
        .where(and(eq(researchProjects.id, parsed.data.projectId), eq(researchProjects.userId, userId)))
        .limit(1);
      if (!proj) {
        res.status(403).json({ error: 'You can only link mentor requests to projects you own.' });
        return;
      }
    }
    const [created] = await db
      .insert(mentorAssignments)
      .values({
        researcherUserId: userId,
        mentorUserId: parsed.data.mentorUserId,
        projectId: parsed.data.projectId ?? null,
        status: 'Requested',
        requestMessage: parsed.data.requestMessage ?? '',
      })
      .returning();

    await createUserNotification(
      parsed.data.mentorUserId,
      'Mentorship',
      'New mentorship request',
      `${req.dbUserName} requested you as a research mentor.`,
      'mentors',
      created.id
    );
    await logUserActivity(userId, 'Mentorship', 'Mentor requested', `Requested ${verifiedApp.fullName} as mentor.`, 'mentors', created.id, req.dbUserName);
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Mentor request failed', error);
  }
});

router.patch('/mentor-assignments/:id/respond', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid assignment ID.' });
      return;
    }
    const schema = z.object({ status: z.enum(['Active', 'Declined', 'Ended']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid mentorship status update.' });
      return;
    }
    const [existing] = await db.select().from(mentorAssignments).where(eq(mentorAssignments.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }
    const isMentor = existing.mentorUserId === req.dbUserId;
    const isResearcher = existing.researcherUserId === req.dbUserId;
    const isAdmin = req.dbUserRole === 'ADMIN';
    if (!isMentor && !isAdmin && !(isResearcher && parsed.data.status === 'Ended')) {
      res.status(403).json({ error: 'You are not authorized to update this mentorship assignment.' });
      return;
    }
    const [updated] = await db
      .update(mentorAssignments)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(mentorAssignments.id, id))
      .returning();

    const targetNotifyUser = isMentor ? existing.researcherUserId : existing.mentorUserId;
    await createUserNotification(
      targetNotifyUser,
      'Mentorship',
      `Mentorship ${parsed.data.status.toLowerCase()}`,
      `${req.dbUserName} updated your mentorship status to ${parsed.data.status}.`,
      'mentors',
      updated.id
    );
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Mentor response failed', error);
  }
});

// ==================== PHASE 6: TWO-WAY MENTOR THREADS, REMARKS & MEETINGS ====================

router.get('/mentor-assignments/:id/messages', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid assignment ID.' });
      return;
    }
    const [assignment] = await db.select().from(mentorAssignments).where(eq(mentorAssignments.id, id)).limit(1);
    if (!assignment) {
      res.status(404).json({ error: 'Mentorship assignment not found.' });
      return;
    }
    if (
      assignment.researcherUserId !== req.dbUserId &&
      assignment.mentorUserId !== req.dbUserId &&
      req.dbUserRole !== 'ADMIN'
    ) {
      res.status(403).json({ error: 'You are not a participant in this mentorship thread.' });
      return;
    }
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const rows = await db
      .select()
      .from(mentorThreadMessages)
      .where(eq(mentorThreadMessages.assignmentId, id))
      .orderBy(asc(mentorThreadMessages.createdAt));

    const filtered = q
      ? rows.filter((m) => m.body.toLowerCase().includes(q) || m.meetingTopic.toLowerCase().includes(q) || m.researcherResponse.toLowerCase().includes(q))
      : rows;
    res.json(filtered);
  } catch (error) {
    handleDbError(res, 'Mentor thread fetch failed', error);
  }
});

router.post('/mentor-assignments/:id/messages', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid assignment ID.' });
      return;
    }
    const [assignment] = await db.select().from(mentorAssignments).where(eq(mentorAssignments.id, id)).limit(1);
    if (!assignment) {
      res.status(404).json({ error: 'Mentorship assignment not found.' });
      return;
    }
    const isMentor = assignment.mentorUserId === req.dbUserId;
    const isResearcher = assignment.researcherUserId === req.dbUserId;
    if (!isMentor && !isResearcher) {
      res.status(403).json({ error: 'Only assigned participants can post in this mentorship thread.' });
      return;
    }
    if (assignment.status === 'Declined' || assignment.status === 'Ended') {
      res.status(400).json({
        error: `Cannot post messages to a mentorship assignment that has been ${assignment.status.toLowerCase()}.`,
      });
      return;
    }
    const schema = z.object({
      messageType: z.enum(['message', 'remark', 'meeting_request']).default('message'),
      body: z.string().trim().min(2).max(2000),
      projectId: z.number().int().positive().nullable().optional(),
      meetingDate: z.string().trim().max(40).optional(),
      meetingTopic: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }
    const msgType = parsed.data.messageType === 'remark' && !isMentor ? 'message' : parsed.data.messageType;
    const [created] = await db
      .insert(mentorThreadMessages)
      .values({
        assignmentId: id,
        projectId: parsed.data.projectId ?? assignment.projectId ?? null,
        senderUserId: req.dbUserId!,
        senderRole: isMentor ? 'mentor' : 'researcher',
        messageType: msgType,
        body: parsed.data.body,
        meetingDate: msgType === 'meeting_request' ? parsed.data.meetingDate ?? '' : '',
        meetingTopic: msgType === 'meeting_request' ? parsed.data.meetingTopic ?? '' : '',
        meetingStatus: msgType === 'meeting_request' ? 'Pending' : '',
      })
      .returning();

    const recipientId = isMentor ? assignment.researcherUserId : assignment.mentorUserId;
    await createUserNotification(
      recipientId,
      'Mentorship',
      msgType === 'meeting_request'
        ? 'New mentorship meeting request'
        : msgType === 'remark'
        ? 'New mentor remark'
        : 'New mentorship message',
      `${req.dbUserName}: ${parsed.data.body.slice(0, 120)}`,
      'mentors',
      id
    );
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Mentor message send failed', error);
  }
});

router.patch('/mentor-thread-messages/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid message ID.' });
      return;
    }
    const [msg] = await db.select().from(mentorThreadMessages).where(eq(mentorThreadMessages.id, id)).limit(1);
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const [assignment] = await db.select().from(mentorAssignments).where(eq(mentorAssignments.id, msg.assignmentId)).limit(1);
    if (!assignment) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }
    const isMentor = assignment.mentorUserId === req.dbUserId;
    const isResearcher = assignment.researcherUserId === req.dbUserId;
    if (!isMentor && !isResearcher && req.dbUserRole !== 'ADMIN') {
      res.status(403).json({ error: 'Not authorized to update this item.' });
      return;
    }
    const schema = z.object({
      meetingStatus: z.enum(['Pending', 'Accepted', 'Declined', 'Completed']).optional(),
      isAddressed: z.boolean().optional(),
      researcherResponse: z.string().trim().max(1500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update fields.' });
      return;
    }
    const updates: Record<string, unknown> = {};
    if (parsed.data.meetingStatus !== undefined && msg.messageType === 'meeting_request') {
      updates.meetingStatus = parsed.data.meetingStatus;
    }
    if (parsed.data.isAddressed !== undefined && msg.messageType === 'remark') {
      updates.isAddressed = parsed.data.isAddressed;
      updates.addressedAt = parsed.data.isAddressed ? new Date().toISOString().slice(0, 10) : '';
    }
    if (parsed.data.researcherResponse !== undefined && isResearcher) {
      updates.researcherResponse = parsed.data.researcherResponse;
    }
    const [updated] = await db
      .update(mentorThreadMessages)
      .set(updates)
      .where(eq(mentorThreadMessages.id, id))
      .returning();

    const notifyUser = isMentor ? assignment.researcherUserId : assignment.mentorUserId;
    if (parsed.data.meetingStatus) {
      await createUserNotification(
        notifyUser,
        'Mentorship',
        `Meeting ${parsed.data.meetingStatus.toLowerCase()}`,
        `${req.dbUserName} marked a meeting request as ${parsed.data.meetingStatus}.`,
        'mentors',
        assignment.id
      );
    } else if (parsed.data.isAddressed) {
      await createUserNotification(
        notifyUser,
        'Mentorship',
        'Mentor remark addressed',
        `${req.dbUserName} marked a remark as addressed.`,
        'mentors',
        assignment.id
      );
    }
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Mentor message update failed', error);
  }
});

// ==================== PHASE 3: SAVED EXTERNAL RESEARCH LIBRARY ====================

router.get('/library/saved', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(savedExternalPapers)
      .where(eq(savedExternalPapers.userId, req.dbUserId!))
      .orderBy(desc(savedExternalPapers.createdAt));
    res.json(rows);
  } catch (error) {
    handleDbError(res, 'Saved library fetch failed', error);
  }
});

router.post('/library/saved', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      externalId: z.string().trim().min(2).max(260),
      source: z.enum(['openalex', 'crossref', 'openaire', 'europepmc', 'arxiv', 'zenodo']),
      sourceLabel: z.string().trim().min(2).max(80),
      title: z.string().trim().min(2).max(500),
      authorsText: z.string().trim().max(1500).optional(),
      abstract: z.string().trim().max(3000).optional(),
      publicationDate: z.string().trim().max(40).optional(),
      year: z.number().int().min(1800).max(2100).nullable().optional(),
      venue: z.string().trim().max(300).optional(),
      doi: z.string().trim().max(160).optional(),
      workType: z.enum(['peer-reviewed', 'preprint', 'dataset', 'other']).optional(),
      isOpenAccess: z.boolean().optional(),
      accessLabel: z.string().trim().max(40).optional(),
      sourceUrl: z.string().trim().max(1000).optional(),
      fullTextUrl: z.string().trim().max(1000).optional(),
      domain: z.string().trim().max(120).optional(),
      keywordsText: z.string().trim().max(600).optional(),
      notes: z.string().trim().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid external paper metadata.' });
      return;
    }
    const existing = await db
      .select({ id: savedExternalPapers.id })
      .from(savedExternalPapers)
      .where(and(eq(savedExternalPapers.userId, req.dbUserId!), eq(savedExternalPapers.externalId, parsed.data.externalId)))
      .limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'This paper is already saved in your Research Library.' });
      return;
    }
    const [created] = await db
      .insert(savedExternalPapers)
      .values({
        userId: req.dbUserId!,
        externalId: parsed.data.externalId,
        source: parsed.data.source,
        sourceLabel: parsed.data.sourceLabel,
        title: parsed.data.title,
        authorsText: parsed.data.authorsText ?? '',
        abstract: parsed.data.abstract ?? '',
        publicationDate: parsed.data.publicationDate ?? '',
        year: parsed.data.year ?? null,
        venue: parsed.data.venue ?? '',
        doi: parsed.data.doi ?? '',
        workType: parsed.data.workType ?? 'other',
        isOpenAccess: Boolean(parsed.data.isOpenAccess),
        accessLabel: parsed.data.accessLabel ?? 'Unknown',
        sourceUrl: sanitizeHttpUrl(parsed.data.sourceUrl),
        fullTextUrl: sanitizeHttpUrl(parsed.data.fullTextUrl),
        domain: parsed.data.domain ?? '',
        keywordsText: parsed.data.keywordsText ?? '',
        notes: parsed.data.notes ?? '',
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Save external paper failed', error);
  }
});

router.patch('/library/saved/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid saved paper ID.' });
      return;
    }
    const schema = z.object({ notes: z.string().trim().max(2000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notes text.' });
      return;
    }
    const [updated] = await db
      .update(savedExternalPapers)
      .set({ notes: parsed.data.notes })
      .where(and(eq(savedExternalPapers.id, id), eq(savedExternalPapers.userId, req.dbUserId!)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Saved paper not found.' });
      return;
    }
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Update saved paper notes failed', error);
  }
});

router.delete('/library/saved/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid saved paper ID.' });
      return;
    }
    await db
      .delete(savedExternalPapers)
      .where(and(eq(savedExternalPapers.id, id), eq(savedExternalPapers.userId, req.dbUserId!)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Remove saved paper failed', error);
  }
});

// ==================== PHASE 4: ASK RESEARCHER INQUIRIES, BLOCKING & REPORTS ====================

router.get('/inquiries', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const rows = await db
      .select()
      .from(researcherInquiries)
      .where(or(eq(researcherInquiries.senderUserId, userId), eq(researcherInquiries.recipientUserId, userId)))
      .orderBy(desc(researcherInquiries.updatedAt));

    const userIds = Array.from(new Set(rows.flatMap((r) => [r.senderUserId, r.recipientUserId])));
    const inquiryIds = rows.map((r) => r.id);

    const [profiles, unreadRows] = await Promise.all([
      userIds.length
        ? db
            .select({ userId: researcherProfiles.userId, fullName: researcherProfiles.fullName, institution: researcherProfiles.institution, avatarUrl: researcherProfiles.avatarUrl })
            .from(researcherProfiles)
            .where(inArray(researcherProfiles.userId, userIds))
        : Promise.resolve([]),
      inquiryIds.length
        ? db
            .select({ inquiryId: researcherInquiryMessages.inquiryId, cnt: sql<number>`count(*)::int` })
            .from(researcherInquiryMessages)
            .where(
              and(
                inArray(researcherInquiryMessages.inquiryId, inquiryIds),
                eq(researcherInquiryMessages.isRead, false),
                sql`${researcherInquiryMessages.senderUserId} <> ${userId}`
              )
            )
            .groupBy(researcherInquiryMessages.inquiryId)
        : Promise.resolve([]),
    ]);

    const profMap = new Map(profiles.map((p) => [p.userId, p]));
    const unreadMap = new Map(unreadRows.map((u) => [u.inquiryId, Number(u.cnt)]));

    res.json(
      rows.map((r) => {
        const sender = profMap.get(r.senderUserId);
        const recipient = profMap.get(r.recipientUserId);
        return {
          ...r,
          direction: r.senderUserId === userId ? 'sent' : 'inbox',
          senderName: sender?.fullName ?? 'Researcher',
          senderInstitution: sender?.institution ?? '',
          recipientName: recipient?.fullName ?? 'Researcher',
          recipientInstitution: recipient?.institution ?? '',
          unreadCount: unreadMap.get(r.id) ?? 0,
        };
      })
    );
  } catch (error) {
    handleDbError(res, 'Inquiries fetch failed', error);
  }
});

router.post('/inquiries', async (req: AuthRequest, res) => {
  try {
    const senderId = req.dbUserId!;
    if (!checkRateLimit(`inq:${senderId}`, 20, 60 * 60 * 1000)) {
      res.status(429).json({ error: 'Rate limit reached: please wait before sending more inquiries.' });
      return;
    }
    const schema = z.object({
      recipientUserId: z.number().int().positive(),
      inquiryType: z.enum(INQUIRY_TYPES),
      subject: z.string().trim().min(3).max(200),
      body: z.string().trim().min(10).max(2500),
      contextSource: z.string().trim().max(300).optional(),
      contextUrl: z.string().trim().max(600).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete inquiry type, subject, and message (10+ characters).' });
      return;
    }
    if (parsed.data.recipientUserId === senderId) {
      res.status(400).json({ error: 'You cannot send an inquiry to yourself.' });
      return;
    }
    const [recipient] = await db
      .select({ id: users.id, accountStatus: users.accountStatus, profileVisibility: userSettings.profileVisibility })
      .from(users)
      .leftJoin(userSettings, eq(userSettings.userId, users.id))
      .where(eq(users.id, parsed.data.recipientUserId))
      .limit(1);
    if (!recipient || recipient.accountStatus !== 'Active') {
      res.status(404).json({ error: 'Recipient researcher account was not found.' });
      return;
    }
    if ((recipient.profileVisibility ?? 'Private') === 'Private') {
      res.status(403).json({ error: 'This researcher is not accepting direct inquiries under their privacy settings.' });
      return;
    }
    if (await isBlockedBetween(senderId, parsed.data.recipientUserId)) {
      res.status(403).json({ error: 'Unable to send an inquiry to this user.' });
      return;
    }

    const [created] = await db
      .insert(researcherInquiries)
      .values({
        senderUserId: senderId,
        recipientUserId: parsed.data.recipientUserId,
        inquiryType: parsed.data.inquiryType,
        subject: parsed.data.subject,
        body: parsed.data.body,
        contextSource: parsed.data.contextSource ?? '',
        contextUrl: sanitizeHttpUrl(parsed.data.contextUrl),
        status: 'Pending',
      })
      .returning();

    await db.insert(researcherInquiryMessages).values({
      inquiryId: created.id,
      senderUserId: senderId,
      body: parsed.data.body,
      isRead: false,
    });

    await createUserNotification(
      parsed.data.recipientUserId,
      'Inquiry',
      `New ${parsed.data.inquiryType.toLowerCase()}`,
      `${req.dbUserName} sent: "${parsed.data.subject}".`,
      'inquiries',
      created.id
    );
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Inquiry send failed', error);
  }
});

router.get('/inquiries/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid inquiry ID.' });
      return;
    }
    const userId = req.dbUserId!;
    const [inquiry] = await db.select().from(researcherInquiries).where(eq(researcherInquiries.id, id)).limit(1);
    if (!inquiry) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    if (inquiry.senderUserId !== userId && inquiry.recipientUserId !== userId) {
      res.status(403).json({ error: 'You are not a participant in this inquiry.' });
      return;
    }
    // Mark incoming messages as read
    await db
      .update(researcherInquiryMessages)
      .set({ isRead: true })
      .where(
        and(
          eq(researcherInquiryMessages.inquiryId, id),
          eq(researcherInquiryMessages.isRead, false),
          sql`${researcherInquiryMessages.senderUserId} <> ${userId}`
        )
      );
    const msgs = await db
      .select()
      .from(researcherInquiryMessages)
      .where(eq(researcherInquiryMessages.inquiryId, id))
      .orderBy(asc(researcherInquiryMessages.createdAt));

    const profiles = await db
      .select({ userId: researcherProfiles.userId, fullName: researcherProfiles.fullName })
      .from(researcherProfiles)
      .where(inArray(researcherProfiles.userId, [inquiry.senderUserId, inquiry.recipientUserId]));
    const nameMap = new Map(profiles.map((p) => [p.userId, p.fullName]));

    res.json({
      inquiry: {
        ...inquiry,
        senderName: nameMap.get(inquiry.senderUserId) ?? 'Researcher',
        recipientName: nameMap.get(inquiry.recipientUserId) ?? 'Researcher',
      },
      messages: msgs.map((m) => ({
        ...m,
        senderName: nameMap.get(m.senderUserId) ?? 'Researcher',
        isSelf: m.senderUserId === userId,
      })),
    });
  } catch (error) {
    handleDbError(res, 'Inquiry thread fetch failed', error);
  }
});

router.patch('/inquiries/:id/status', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid inquiry ID.' });
      return;
    }
    const schema = z.object({ status: z.enum(['Accepted', 'Declined']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const [inquiry] = await db.select().from(researcherInquiries).where(eq(researcherInquiries.id, id)).limit(1);
    if (!inquiry) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    if (inquiry.recipientUserId !== req.dbUserId) {
      res.status(403).json({ error: 'Only the recipient can accept or decline this inquiry.' });
      return;
    }
    const [updated] = await db
      .update(researcherInquiries)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(researcherInquiries.id, id))
      .returning();

    await createUserNotification(
      inquiry.senderUserId,
      'Inquiry',
      `Inquiry ${parsed.data.status.toLowerCase()}`,
      `${req.dbUserName} ${parsed.data.status.toLowerCase()} your inquiry "${inquiry.subject}".`,
      'inquiries',
      id
    );
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Inquiry status update failed', error);
  }
});

router.post('/inquiries/:id/messages', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    const userId = req.dbUserId!;
    if (!id) {
      res.status(400).json({ error: 'Invalid inquiry ID.' });
      return;
    }
    if (!checkRateLimit(`inqmsg:${userId}`, 60, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many messages sent recently. Please pause briefly.' });
      return;
    }
    const [inquiry] = await db.select().from(researcherInquiries).where(eq(researcherInquiries.id, id)).limit(1);
    if (!inquiry) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    if (inquiry.senderUserId !== userId && inquiry.recipientUserId !== userId) {
      res.status(403).json({ error: 'You are not a participant in this inquiry.' });
      return;
    }
    const otherId = inquiry.senderUserId === userId ? inquiry.recipientUserId : inquiry.senderUserId;
    if (await isBlockedBetween(userId, otherId)) {
      res.status(403).json({ error: 'Messaging is disabled between these accounts.' });
      return;
    }
    const schema = z.object({ body: z.string().trim().min(1).max(2000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message text cannot be empty.' });
      return;
    }
    const [created] = await db
      .insert(researcherInquiryMessages)
      .values({ inquiryId: id, senderUserId: userId, body: parsed.data.body, isRead: false })
      .returning();

    await db.update(researcherInquiries).set({ updatedAt: new Date() }).where(eq(researcherInquiries.id, id));
    await createUserNotification(
      otherId,
      'Inquiry',
      'New inquiry reply',
      `${req.dbUserName} replied to "${inquiry.subject}".`,
      'inquiries',
      id
    );
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Inquiry reply failed', error);
  }
});

router.get('/blocks', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: userBlocks.id,
        blockedUserId: userBlocks.blockedUserId,
        createdAt: userBlocks.createdAt,
        fullName: researcherProfiles.fullName,
      })
      .from(userBlocks)
      .leftJoin(researcherProfiles, eq(researcherProfiles.userId, userBlocks.blockedUserId))
      .where(eq(userBlocks.blockerUserId, req.dbUserId!));
    res.json(rows);
  } catch (error) {
    handleDbError(res, 'Blocked users fetch failed', error);
  }
});

router.post('/blocks', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ blockedUserId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || parsed.data.blockedUserId === req.dbUserId) {
      res.status(400).json({ error: 'Invalid user to block.' });
      return;
    }
    const existing = await db
      .select({ id: userBlocks.id })
      .from(userBlocks)
      .where(and(eq(userBlocks.blockerUserId, req.dbUserId!), eq(userBlocks.blockedUserId, parsed.data.blockedUserId)))
      .limit(1);
    if (existing.length > 0) {
      res.json({ ok: true });
      return;
    }
    const [row] = await db
      .insert(userBlocks)
      .values({ blockerUserId: req.dbUserId!, blockedUserId: parsed.data.blockedUserId })
      .returning();
    res.status(201).json(row);
  } catch (error) {
    handleDbError(res, 'Block user failed', error);
  }
});

router.delete('/blocks/:blockedUserId', async (req: AuthRequest, res) => {
  try {
    const blockedId = parseNumericId(req.params.blockedUserId);
    if (!blockedId) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    await db
      .delete(userBlocks)
      .where(and(eq(userBlocks.blockerUserId, req.dbUserId!), eq(userBlocks.blockedUserId, blockedId)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Unblock user failed', error);
  }
});

router.post('/reports', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      reportedUserId: z.number().int().positive().nullable().optional(),
      targetType: z.enum(['inquiry', 'message', 'user']).default('inquiry'),
      targetId: z.number().int().positive().nullable().optional(),
      reason: z.string().trim().min(3).max(200),
      details: z.string().trim().max(1500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a reason for this report.' });
      return;
    }
    const [created] = await db
      .insert(moderationReports)
      .values({
        reporterUserId: req.dbUserId!,
        reportedUserId: parsed.data.reportedUserId ?? null,
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId ?? null,
        reason: parsed.data.reason,
        details: parsed.data.details ?? '',
        status: 'Open',
      })
      .returning();
    await notifyAdmins(
      'Moderation',
      'New content/user report',
      `${req.dbUserName} reported a ${parsed.data.targetType}: ${parsed.data.reason}.`,
      'admin',
      created.id
    );
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Report submit failed', error);
  }
});

// ==================== PHASE 5: REVIEWER WORKSPACE & CONFIDENTIAL FEEDBACK ====================

router.get('/reviewer/assignments', requireRole('REVIEWER', 'ADMIN'), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const isAdmin = req.dbUserRole === 'ADMIN';
    const assigns = await db
      .select()
      .from(reviewerAssignments)
      .where(isAdmin ? undefined : eq(reviewerAssignments.reviewerUserId, userId))
      .orderBy(desc(reviewerAssignments.id));

    const subIds = Array.from(new Set(assigns.map((a) => a.submissionId)));
    if (subIds.length === 0) {
      res.json([]);
      return;
    }
    const subs = await db.select().from(researchSubmissions).where(inArray(researchSubmissions.id, subIds));
    const paperIds = Array.from(new Set(subs.map((s) => s.paperId)));
    const [papers, versions, fbRows] = await Promise.all([
      db.select().from(researchPapers).where(inArray(researchPapers.id, paperIds)),
      db
        .select({
          id: paperVersions.id,
          paperId: paperVersions.paperId,
          versionNumber: paperVersions.versionNumber,
          fileName: paperVersions.fileName,
          fileSizeBytes: paperVersions.fileSizeBytes,
          changeNote: paperVersions.changeNote,
          uploadedAt: paperVersions.uploadedAt,
        })
        .from(paperVersions)
        .where(inArray(paperVersions.paperId, paperIds))
        .orderBy(desc(paperVersions.versionNumber)),
      db
        .select()
        .from(reviewerFeedback)
        .where(
          isAdmin
            ? inArray(reviewerFeedback.submissionId, subIds)
            : and(inArray(reviewerFeedback.submissionId, subIds), eq(reviewerFeedback.reviewerUserId, userId))
        )
        .orderBy(desc(reviewerFeedback.createdAt)),
    ]);

    const subMap = new Map(subs.map((s) => [s.id, s]));
    const paperMap = new Map(papers.map((p) => [p.id, p]));
    const verMap = new Map<number, typeof versions>();
    versions.forEach((v) => {
      const list = verMap.get(v.paperId) ?? [];
      list.push(v);
      verMap.set(v.paperId, list);
    });
    const fbMap = new Map<number, typeof fbRows>();
    fbRows.forEach((f) => {
      const list = fbMap.get(f.submissionId) ?? [];
      list.push(f);
      fbMap.set(f.submissionId, list);
    });

    res.json(
      assigns
        .map((a) => {
          const sub = subMap.get(a.submissionId);
          if (!sub) return null;
          const paper = paperMap.get(sub.paperId);
          return {
            assignment: a,
            submission: {
              ...sub,
              statusHistory: safeJsonParseArray(sub.statusHistoryJson),
            },
            paper: paper
              ? {
                  id: paper.id,
                  title: paper.title,
                  abstract: paper.abstract,
                  domain: paper.domain,
                  keywords: paper.keywords,
                  currentVersion: paper.currentVersion,
                  versions: verMap.get(paper.id) ?? [],
                }
              : null,
            feedback: (fbMap.get(a.submissionId) ?? []).map((f) => ({
              ...f,
              sectionComments: safeJsonParseArray(f.sectionCommentsJson),
            })),
          };
        })
        .filter(Boolean)
    );
  } catch (error) {
    handleDbError(res, 'Reviewer assignments fetch failed', error);
  }
});

router.get('/reviewer/papers/:paperId/versions/:versionId/download', requireRole('REVIEWER', 'ADMIN'), async (req: AuthRequest, res) => {
  try {
    const paperId = parseNumericId(req.params.paperId);
    const versionId = parseNumericId(req.params.versionId);
    if (!paperId || !versionId) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    if (req.dbUserRole !== 'ADMIN') {
      const subs = await db.select({ id: researchSubmissions.id }).from(researchSubmissions).where(eq(researchSubmissions.paperId, paperId));
      const subIds = subs.map((s) => s.id);
      const assigned = subIds.length
        ? await db
            .select({ id: reviewerAssignments.id })
            .from(reviewerAssignments)
            .where(and(inArray(reviewerAssignments.submissionId, subIds), eq(reviewerAssignments.reviewerUserId, req.dbUserId!)))
            .limit(1)
        : [];
      if (assigned.length === 0) {
        res.status(403).json({ error: 'You are not assigned to review this manuscript.' });
        return;
      }
    }
    const [ver] = await db
      .select()
      .from(paperVersions)
      .where(and(eq(paperVersions.id, versionId), eq(paperVersions.paperId, paperId)))
      .limit(1);
    if (!ver || !ver.fileContentBase64) {
      res.status(404).json({ error: 'Manuscript file not found.' });
      return;
    }
    res.setHeader('Content-Type', ver.fileMimeType || 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadFilename(ver.fileName, 'manuscript.pdf')}"`);
    res.send(Buffer.from(ver.fileContentBase64, 'base64'));
  } catch (error) {
    handleDbError(res, 'Reviewer file download failed', error);
  }
});

router.post('/reviewer/submissions/:submissionId/feedback', requireRole('REVIEWER', 'ADMIN'), async (req: AuthRequest, res) => {
  try {
    const submissionId = parseNumericId(req.params.submissionId);
    if (!submissionId) {
      res.status(400).json({ error: 'Invalid submission ID.' });
      return;
    }
    const [sub] = await db.select().from(researchSubmissions).where(eq(researchSubmissions.id, submissionId)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (req.dbUserRole !== 'ADMIN') {
      const [assign] = await db
        .select({ id: reviewerAssignments.id })
        .from(reviewerAssignments)
        .where(and(eq(reviewerAssignments.submissionId, submissionId), eq(reviewerAssignments.reviewerUserId, req.dbUserId!)))
        .limit(1);
      if (!assign) {
        res.status(403).json({ error: 'Only assigned reviewers or administrators can submit feedback.' });
        return;
      }
    }
    const schema = z.object({
      reviewStatus: z.enum(SUBMISSION_STATUS_ENUM),
      comments: z.string().trim().min(5).max(4000),
      suggestions: z.string().trim().max(3000).optional(),
      requestedChanges: z.string().trim().max(3000).optional(),
      recommendation: z.enum(['Accept', 'Minor Revision', 'Major Revision', 'Reject', '']).optional(),
      revisionDeadline: z.string().trim().max(30).optional(),
      confidentialAdminRemarks: z.string().trim().max(3000).optional(),
      sectionComments: z
        .array(
          z.object({
            section: z.string().trim().min(1).max(120),
            comment: z.string().trim().min(2).max(1500),
            type: z.enum(['suggestion', 'revision', 'concern', 'note']).default('note'),
          })
        )
        .max(25)
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete the feedback comments and review status.' });
      return;
    }

    const [profile] = await db
      .select({ fullName: researcherProfiles.fullName, institution: researcherProfiles.institution })
      .from(researcherProfiles)
      .where(eq(researcherProfiles.userId, req.dbUserId!))
      .limit(1);

    const today = new Date().toISOString().slice(0, 10);
    const [created] = await db
      .insert(reviewerFeedback)
      .values({
        userId: sub.userId,
        submissionId,
        paperId: sub.paperId,
        reviewerUserId: req.dbUserId!,
        reviewerName: profile?.fullName || req.dbUserName || 'Reviewer',
        reviewerAffiliation: profile?.institution || '',
        feedbackDate: today,
        reviewStatus: parsed.data.reviewStatus,
        comments: parsed.data.comments,
        suggestions: parsed.data.suggestions ?? '',
        requestedChanges: parsed.data.requestedChanges ?? '',
        sectionCommentsJson: JSON.stringify(parsed.data.sectionComments ?? []),
        recommendation: parsed.data.recommendation ?? '',
        confidentialAdminRemarks: parsed.data.confidentialAdminRemarks ?? '',
        revisionDeadline: parsed.data.revisionDeadline ?? '',
        isResolved: parsed.data.reviewStatus === 'Approved' || parsed.data.reviewStatus === 'Published',
        isSample: false,
      })
      .returning();

    const history = safeJsonParseArray<{ status: string; date: string; note: string; actor: string }>(sub.statusHistoryJson);
    history.push({
      status: parsed.data.reviewStatus,
      date: today,
      note: parsed.data.recommendation ? `Reviewer recommendation: ${parsed.data.recommendation}` : 'Reviewer feedback submitted.',
      actor: req.dbUserName ?? 'Reviewer',
    });

    await db
      .update(researchSubmissions)
      .set({
        status: parsed.data.reviewStatus,
        lastStatusUpdate: today,
        requiredAction: parsed.data.reviewStatus === 'Revision Required' ? 'Submit revised manuscript & response' : 'None',
        statusHistoryJson: JSON.stringify(history),
        updatedAt: new Date(),
      })
      .where(eq(researchSubmissions.id, submissionId));

    await createUserNotification(
      sub.userId,
      'Review',
      parsed.data.reviewStatus === 'Revision Required' ? 'Revision requested' : 'New reviewer feedback',
      `${req.dbUserName} posted feedback on submission ${sub.submissionCode} (${parsed.data.reviewStatus}).`,
      'feedback',
      submissionId
    );
    res.status(201).json({ ...created, sectionComments: parsed.data.sectionComments ?? [] });
  } catch (error) {
    handleDbError(res, 'Reviewer feedback submit failed', error);
  }
});

router.post('/feedback/:id/section-response', async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }
    const schema = z.object({
      index: z.number().int().min(0).max(50),
      response: z.string().trim().min(2).max(1500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a response for the selected comment.' });
      return;
    }
    const [fb] = await db
      .select()
      .from(reviewerFeedback)
      .where(and(eq(reviewerFeedback.id, id), eq(reviewerFeedback.userId, req.dbUserId!)))
      .limit(1);
    if (!fb) {
      res.status(404).json({ error: 'Feedback record not found.' });
      return;
    }
    const comments = safeJsonParseArray<{ section: string; comment: string; type: string; response?: string; respondedAt?: string }>(fb.sectionCommentsJson);
    if (!comments[parsed.data.index]) {
      res.status(404).json({ error: 'Section comment not found.' });
      return;
    }
    comments[parsed.data.index] = {
      ...comments[parsed.data.index],
      response: parsed.data.response,
      respondedAt: new Date().toISOString().slice(0, 10),
    };
    const [updated] = await db
      .update(reviewerFeedback)
      .set({ sectionCommentsJson: JSON.stringify(comments) })
      .where(eq(reviewerFeedback.id, id))
      .returning();
    if (fb.reviewerUserId) {
      await createUserNotification(
        fb.reviewerUserId,
        'Review',
        'Researcher responded to comment',
        `${req.dbUserName} responded to your section comment on "${comments[parsed.data.index].section}".`,
        'reviewer',
        fb.submissionId
      );
    }
    res.json({
      id: updated.id,
      sectionComments: comments,
    });
  } catch (error) {
    handleDbError(res, 'Section comment response failed', error);
  }
});

// ==================== PHASE 6: ADMIN DASHBOARD & GOVERNANCE ====================

router.get('/admin/dashboard', requireRole('ADMIN'), async (_req: AuthRequest, res) => {
  try {
    const [allUsers, profiles, applications, assignments, submissions, pubs, collabs, invites, reports, audits] =
      await Promise.all([
        db.select({ id: users.id, email: users.email, role: users.role, accountStatus: users.accountStatus, createdAt: users.createdAt }).from(users).orderBy(asc(users.id)),
        db.select({ userId: researcherProfiles.userId, fullName: researcherProfiles.fullName, institution: researcherProfiles.institution }).from(researcherProfiles),
        db.select().from(mentorApplications).orderBy(desc(mentorApplications.updatedAt)),
        db.select().from(mentorAssignments).orderBy(desc(mentorAssignments.updatedAt)),
        db.select().from(researchSubmissions).orderBy(desc(researchSubmissions.updatedAt)),
        db.select({ id: publications.id, title: publications.title, venue: publications.venue, publishedDate: publications.publishedDate }).from(publications),
        db.select({ id: collaborations.id, teamName: collaborations.teamName, status: collaborations.status, updatedAt: collaborations.updatedAt }).from(collaborations),
        db.select({ id: collaborationInvitations.id, status: collaborationInvitations.status, projectTitle: collaborationInvitations.projectTitle, createdAt: collaborationInvitations.createdAt }).from(collaborationInvitations),
        db.select().from(moderationReports).orderBy(desc(moderationReports.createdAt)),
        db.select().from(adminAuditLog).orderBy(desc(adminAuditLog.createdAt)).limit(50),
      ]);

    const profMap = new Map(profiles.map((p) => [p.userId, p]));
    const appIds = applications.map((a) => a.id);
    const [appDocs, appHistory] = appIds.length
      ? await Promise.all([
          db
            .select({
              id: mentorApplicationDocuments.id,
              applicationId: mentorApplicationDocuments.applicationId,
              fileName: mentorApplicationDocuments.fileName,
              fileSizeBytes: mentorApplicationDocuments.fileSizeBytes,
              uploadedAt: mentorApplicationDocuments.uploadedAt,
            })
            .from(mentorApplicationDocuments)
            .where(inArray(mentorApplicationDocuments.applicationId, appIds)),
          db
            .select()
            .from(mentorVerificationHistory)
            .where(inArray(mentorVerificationHistory.applicationId, appIds))
            .orderBy(desc(mentorVerificationHistory.createdAt)),
        ])
      : [[], []];

    const docMap = new Map<number, typeof appDocs>();
    appDocs.forEach((d) => {
      const list = docMap.get(d.applicationId) ?? [];
      list.push(d);
      docMap.set(d.applicationId, list);
    });
    const histMap = new Map<number, typeof appHistory>();
    appHistory.forEach((h) => {
      const list = histMap.get(h.applicationId) ?? [];
      list.push(h);
      histMap.set(h.applicationId, list);
    });

    const paperIds = Array.from(new Set(submissions.map((s) => s.paperId)));
    const paperRows = paperIds.length
      ? await db.select({ id: researchPapers.id, title: researchPapers.title }).from(researchPapers).where(inArray(researchPapers.id, paperIds))
      : [];
    const paperTitleMap = new Map(paperRows.map((p) => [p.id, p.title]));

    const rolesCount: Record<string, number> = { RESEARCHER: 0, MENTOR: 0, REVIEWER: 0, ADMIN: 0 };
    const statusCount: Record<string, number> = { Active: 0, Suspended: 0 };
    allUsers.forEach((u) => {
      const r = normalizeRole(u.role);
      rolesCount[r] = (rolesCount[r] ?? 0) + 1;
      statusCount[u.accountStatus] = (statusCount[u.accountStatus] ?? 0) + 1;
    });

    res.json({
      summary: {
        totalUsers: allUsers.length,
        rolesCount,
        statusCount,
        pendingMentorApplications: applications.filter((a) => a.verificationStatus === 'Verification Pending' || a.verificationStatus === 'Under Verification').length,
        verifiedMentors: applications.filter((a) => a.verificationStatus === 'Verified').length,
        activeMentorships: assignments.filter((a) => a.status === 'Active').length,
        totalSubmissions: submissions.length,
        totalPublications: pubs.length,
        totalCollaborations: collabs.length,
        pendingInvitations: invites.filter((i) => i.status === 'Pending').length,
        openReports: reports.filter((r) => r.status === 'Open').length,
      },
      users: allUsers.map((u) => ({
        ...u,
        fullName: profMap.get(u.id)?.fullName ?? u.email,
        institution: profMap.get(u.id)?.institution ?? '',
      })),
      mentorApplications: applications.map((a) => ({
        ...a,
        documents: docMap.get(a.id) ?? [],
        history: histMap.get(a.id) ?? [],
      })),
      mentorAssignments: assignments.map((a) => ({
        ...a,
        researcherName: profMap.get(a.researcherUserId)?.fullName ?? 'Researcher',
        mentorName: profMap.get(a.mentorUserId)?.fullName ?? 'Mentor',
      })),
      submissions: submissions.map((s) => ({
        id: s.id,
        submissionCode: s.submissionCode,
        paperId: s.paperId,
        paperTitle: paperTitleMap.get(s.paperId) ?? 'Manuscript',
        status: s.status,
        assignedReviewer: s.assignedReviewer,
        submissionDate: s.submissionDate,
      })),
      reports: reports.map((r) => ({
        ...r,
        reporterName: profMap.get(r.reporterUserId)?.fullName ?? 'User',
        reportedName: r.reportedUserId ? profMap.get(r.reportedUserId)?.fullName ?? 'User' : '—',
      })),
      auditLog: audits.map((a) => ({
        ...a,
        adminName: profMap.get(a.adminUserId)?.fullName ?? 'Admin',
      })),
    });
  } catch (error) {
    handleDbError(res, 'Admin dashboard fetch failed', error);
  }
});

router.post('/admin/mentor-applications/:id/review', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    const schema = z.object({
      status: z.enum(MENTOR_VERIFICATION_STATUSES),
      publicRemarks: z.string().trim().max(2000).optional(),
      privateAdminRemarks: z.string().trim().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification decision.' });
      return;
    }
    const [app] = await db.select().from(mentorApplications).where(eq(mentorApplications.id, id)).limit(1);
    if (!app) {
      res.status(404).json({ error: 'Mentor application not found.' });
      return;
    }
    const prevStatus = app.verificationStatus;
    const [updated] = await db
      .update(mentorApplications)
      .set({
        verificationStatus: parsed.data.status,
        reviewedAt: new Date(),
        reviewedByUserId: req.dbUserId!,
        updatedAt: new Date(),
      })
      .where(eq(mentorApplications.id, id))
      .returning();

    await db.insert(mentorVerificationHistory).values({
      applicationId: id,
      actorUserId: req.dbUserId!,
      actorName: req.dbUserName ?? 'Administrator',
      fromStatus: prevStatus,
      toStatus: parsed.data.status,
      publicRemarks: parsed.data.publicRemarks ?? '',
      privateAdminRemarks: parsed.data.privateAdminRemarks ?? '',
    });

    if (parsed.data.status === 'Verified') {
      const [applicant] = await db.select({ role: users.role }).from(users).where(eq(users.id, app.userId)).limit(1);
      if (applicant && applicant.role === 'RESEARCHER') {
        await db.update(users).set({ role: 'MENTOR', updatedAt: new Date() }).where(eq(users.id, app.userId));
      }
    }

    await logAdminAudit(
      req.dbUserId!,
      'MENTOR_VERIFICATION',
      'mentor_application',
      id,
      `Set mentor verification for ${app.fullName} from ${prevStatus} to ${parsed.data.status}.`
    );
    await createUserNotification(
      app.userId,
      'Mentor Verification',
      `Verification status: ${parsed.data.status}`,
      parsed.data.publicRemarks || `Your mentor verification application is now ${parsed.data.status}.`,
      'mentors',
      id
    );
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Mentor verification decision failed', error);
  }
});

router.post('/admin/mentor-assignments', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      researcherUserId: z.number().int().positive(),
      mentorUserId: z.number().int().positive(),
      projectId: z.number().int().positive().nullable().optional(),
      adminNotes: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || parsed.data.researcherUserId === parsed.data.mentorUserId) {
      res.status(400).json({ error: 'Select a researcher and a verified mentor.' });
      return;
    }
    const [verifiedApp] = await db
      .select({ id: mentorApplications.id, fullName: mentorApplications.fullName })
      .from(mentorApplications)
      .where(and(eq(mentorApplications.userId, parsed.data.mentorUserId), eq(mentorApplications.verificationStatus, 'Verified')))
      .limit(1);
    if (!verifiedApp) {
      res.status(400).json({ error: 'Only verified mentors can be assigned.' });
      return;
    }
    const [created] = await db
      .insert(mentorAssignments)
      .values({
        researcherUserId: parsed.data.researcherUserId,
        mentorUserId: parsed.data.mentorUserId,
        projectId: parsed.data.projectId ?? null,
        status: 'Active',
        adminNotes: parsed.data.adminNotes ?? '',
        assignedByUserId: req.dbUserId!,
      })
      .returning();

    await logAdminAudit(
      req.dbUserId!,
      'MENTOR_ASSIGNED',
      'mentor_assignment',
      created.id,
      `Assigned verified mentor ${verifiedApp.fullName} (user #${parsed.data.mentorUserId}) to researcher #${parsed.data.researcherUserId}.`
    );
    await createUserNotification(parsed.data.researcherUserId, 'Mentorship', 'Mentor assigned', `${verifiedApp.fullName} has been assigned as your mentor.`, 'mentors', created.id);
    await createUserNotification(parsed.data.mentorUserId, 'Mentorship', 'New mentee assigned', `An administrator assigned a researcher to you for mentorship.`, 'mentors', created.id);
    res.status(201).json(created);
  } catch (error) {
    handleDbError(res, 'Admin mentor assignment failed', error);
  }
});

router.patch('/admin/users/:id/status', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const targetId = parseNumericId(req.params.id);
    if (!targetId) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    if (targetId === req.dbUserId) {
      res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
      return;
    }
    const schema = z.object({ accountStatus: z.enum(['Active', 'Suspended']), reason: z.string().trim().max(500).optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ accountStatus: parsed.data.accountStatus, updatedAt: new Date() })
      .where(eq(users.id, targetId))
      .returning({ id: users.id, email: users.email, role: users.role, accountStatus: users.accountStatus });
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await logAdminAudit(
      req.dbUserId!,
      parsed.data.accountStatus === 'Suspended' ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
      'user',
      targetId,
      `Set ${updated.email} account status to ${parsed.data.accountStatus}${parsed.data.reason ? ` — ${parsed.data.reason}` : ''}.`
    );
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Admin user status update failed', error);
  }
});

router.patch('/admin/users/:id/role', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const targetId = parseNumericId(req.params.id);
    if (!targetId) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const schema = z.object({ role: z.enum(['RESEARCHER', 'MENTOR', 'REVIEWER', 'ADMIN']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    if (targetId === req.dbUserId && parsed.data.role !== 'ADMIN') {
      res.status(400).json({ error: 'You cannot remove your own ADMIN role.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ role: parsed.data.role, updatedAt: new Date() })
      .where(eq(users.id, targetId))
      .returning({ id: users.id, email: users.email, role: users.role, accountStatus: users.accountStatus });
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await logAdminAudit(req.dbUserId!, 'ROLE_CHANGED', 'user', targetId, `Updated ${updated.email} role to ${parsed.data.role}.`);
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Admin role update failed', error);
  }
});

router.post('/admin/submissions/:id/assign-reviewer', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const submissionId = parseNumericId(req.params.id);
    if (!submissionId) {
      res.status(400).json({ error: 'Invalid submission ID.' });
      return;
    }
    const schema = z.object({ reviewerUserId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a valid reviewer account.' });
      return;
    }
    const [sub] = await db.select().from(researchSubmissions).where(eq(researchSubmissions.id, submissionId)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    const [reviewerProfile] = await db
      .select({ userId: users.id, role: users.role, fullName: researcherProfiles.fullName, institution: researcherProfiles.institution })
      .from(users)
      .leftJoin(researcherProfiles, eq(researcherProfiles.userId, users.id))
      .where(and(eq(users.id, parsed.data.reviewerUserId), eq(users.accountStatus, 'Active')))
      .limit(1);
    if (!reviewerProfile) {
      res.status(404).json({ error: 'Active reviewer user not found.' });
      return;
    }
    const rRole: UserRole = normalizeRole(reviewerProfile.role);
    if (rRole !== 'REVIEWER' && rRole !== 'ADMIN') {
      await db.update(users).set({ role: 'REVIEWER', updatedAt: new Date() }).where(eq(users.id, reviewerProfile.userId));
    }
    const today = new Date().toISOString().slice(0, 10);
    const revName = reviewerProfile.fullName || 'Reviewer';
    const [assignment] = await db
      .insert(reviewerAssignments)
      .values({
        submissionId,
        reviewerUserId: reviewerProfile.userId,
        reviewerName: revName,
        reviewerAffiliation: reviewerProfile.institution || '',
        assignedDate: today,
        status: 'Active',
      })
      .returning();

    const history = safeJsonParseArray<{ status: string; date: string; note: string; actor: string }>(sub.statusHistoryJson);
    history.push({ status: 'Under Peer Review', date: today, note: `Assigned reviewer: ${revName}`, actor: req.dbUserName ?? 'Admin' });
    await db
      .update(researchSubmissions)
      .set({ assignedReviewer: revName, status: 'Under Peer Review', lastStatusUpdate: today, statusHistoryJson: JSON.stringify(history), updatedAt: new Date() })
      .where(eq(researchSubmissions.id, submissionId));

    await logAdminAudit(req.dbUserId!, 'REVIEWER_ASSIGNED', 'submission', submissionId, `Assigned ${revName} to ${sub.submissionCode}.`);
    await createUserNotification(reviewerProfile.userId, 'Review', 'New submission assigned', `You were assigned to review submission ${sub.submissionCode}.`, 'reviewer', submissionId);
    await createUserNotification(sub.userId, 'Review', 'Submission under peer review', `Submission ${sub.submissionCode} has been assigned to a reviewer.`, 'submissions', submissionId);
    res.status(201).json(assignment);
  } catch (error) {
    handleDbError(res, 'Reviewer assignment failed', error);
  }
});

router.patch('/admin/submissions/:id/status', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const submissionId = parseNumericId(req.params.id);
    if (!submissionId) {
      res.status(400).json({ error: 'Invalid submission ID.' });
      return;
    }
    const schema = z.object({ status: z.enum(SUBMISSION_STATUS_ENUM), note: z.string().trim().max(600).optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid submission status.' });
      return;
    }
    const [sub] = await db.select().from(researchSubmissions).where(eq(researchSubmissions.id, submissionId)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const history = safeJsonParseArray<{ status: string; date: string; note: string; actor: string }>(sub.statusHistoryJson);
    history.push({ status: parsed.data.status, date: today, note: parsed.data.note || 'Updated by administrator.', actor: req.dbUserName ?? 'Admin' });
    const [updated] = await db
      .update(researchSubmissions)
      .set({ status: parsed.data.status, lastStatusUpdate: today, statusHistoryJson: JSON.stringify(history), updatedAt: new Date() })
      .where(eq(researchSubmissions.id, submissionId))
      .returning();

    await logAdminAudit(req.dbUserId!, 'SUBMISSION_STATUS', 'submission', submissionId, `Changed ${sub.submissionCode} to ${parsed.data.status}.`);
    await createUserNotification(sub.userId, 'Submission', `Submission ${parsed.data.status}`, `Submission ${sub.submissionCode} status is now ${parsed.data.status}.`, 'submissions', submissionId);
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Admin submission status update failed', error);
  }
});

router.patch('/admin/reports/:id', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const id = parseNumericId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid report ID.' });
      return;
    }
    const schema = z.object({
      status: z.enum(['Open', 'Reviewed', 'Dismissed', 'Action Taken']),
      adminRemarks: z.string().trim().max(1500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report update.' });
      return;
    }
    const [updated] = await db
      .update(moderationReports)
      .set({
        status: parsed.data.status,
        adminRemarks: parsed.data.adminRemarks ?? '',
        reviewedByUserId: req.dbUserId!,
        updatedAt: new Date(),
      })
      .where(eq(moderationReports.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    await logAdminAudit(req.dbUserId!, 'REPORT_UPDATED', 'moderation_report', id, `Marked report #${id} as ${parsed.data.status}.`);
    res.json(updated);
  } catch (error) {
    handleDbError(res, 'Admin report update failed', error);
  }
});

// ==================== PHASE 6: GLOBAL SEARCH (PERMISSION-SCOPED) ====================

router.get('/search', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUserId!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase().slice(0, 100) : '';
    if (q.length < 2) {
      res.json({ projects: [], papers: [], datasets: [], savedLibrary: [], researchers: [] });
      return;
    }
    const memberProjRows = await db.select({ projectId: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.userId, userId));
    const memberProjIds = memberProjRows.map((m) => m.projectId);

    const [projRows, paperRows, dsRows, savedRows, dirRows] = await Promise.all([
      db
        .select({ id: researchProjects.id, title: researchProjects.title, domain: researchProjects.domain, status: researchProjects.status })
        .from(researchProjects)
        .where(
          memberProjIds.length
            ? or(eq(researchProjects.userId, userId), inArray(researchProjects.id, memberProjIds))
            : eq(researchProjects.userId, userId)
        ),
      db.select({ id: researchPapers.id, title: researchPapers.title, domain: researchPapers.domain, status: researchPapers.status }).from(researchPapers).where(eq(researchPapers.userId, userId)),
      db.select({ id: datasets.id, title: datasets.title, category: datasets.category, accessLevel: datasets.accessLevel }).from(datasets).where(eq(datasets.userId, userId)),
      db.select({ id: savedExternalPapers.id, title: savedExternalPapers.title, sourceLabel: savedExternalPapers.sourceLabel, doi: savedExternalPapers.doi }).from(savedExternalPapers).where(eq(savedExternalPapers.userId, userId)),
      db
        .select({ userId: users.id, fullName: researcherProfiles.fullName, institution: researcherProfiles.institution, researchDomains: researcherProfiles.researchDomains, vis: userSettings.profileVisibility })
        .from(users)
        .innerJoin(researcherProfiles, eq(researcherProfiles.userId, users.id))
        .leftJoin(userSettings, eq(userSettings.userId, users.id))
        .where(eq(users.accountStatus, 'Active')),
    ]);

    res.json({
      projects: projRows.filter((p) => p.title.toLowerCase().includes(q) || p.domain.toLowerCase().includes(q)).slice(0, 6),
      papers: paperRows.filter((p) => p.title.toLowerCase().includes(q) || p.domain.toLowerCase().includes(q)).slice(0, 6),
      datasets: dsRows.filter((d) => d.title.toLowerCase().includes(q) || d.category.toLowerCase().includes(q)).slice(0, 6),
      savedLibrary: savedRows.filter((s) => s.title.toLowerCase().includes(q) || s.doi.toLowerCase().includes(q)).slice(0, 6),
      researchers: dirRows
        .filter((r) => (r.vis === 'Public' || r.vis === 'Academic Network') && (r.fullName.toLowerCase().includes(q) || r.institution.toLowerCase().includes(q) || r.researchDomains.toLowerCase().includes(q)))
        .slice(0, 6)
        .map((r) => ({ userId: r.userId, fullName: r.fullName, institution: r.institution, domain: r.researchDomains.split(',')[0]?.trim() || '' })),
    });
  } catch (error) {
    handleDbError(res, 'Global search failed', error);
  }
});

export default router;
