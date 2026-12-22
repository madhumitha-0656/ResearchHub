import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  users,
  researcherProfiles,
  researchProjects,
  projectMembers,
  projectMilestones,
  userSettings,
  activityLog,
} from './schema.ts';

/**
 * Clean initial state:
 * - Zero fake researcher directory profiles.
 * - Zero fake uploaded papers, PDFs, datasets, submissions, publications,
 *   collaborations, invitations, mentors, messages, notifications, or qualifications.
 * - Exactly ONE clearly labeled demonstration research project per account
 *   to illustrate the workflow without fabricating real files or people.
 */
export async function ensureDirectorySeeded() {
  // Intentionally no-op: do not prepopulate fake researcher accounts or profiles.
}

function shouldBootstrapAdmin(email: string): boolean {
  const configured = (process.env['INITIAL_ADMIN_EMAIL'] ?? '').trim().toLowerCase();
  if (!configured || !email) return false;
  return email.trim().toLowerCase() === configured;
}

export async function getOrCreateUserWithSampleData(
  uid: string,
  email: string,
  displayName?: string
) {
  const existingUsers = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existingUsers.length > 0) {
    let u = existingUsers[0];
    const updates: Partial<typeof users.$inferInsert> = {};
    if (email && u.email !== email) {
      updates.email = email;
    }
    if (shouldBootstrapAdmin(email || u.email) && u.role !== 'ADMIN') {
      updates.role = 'ADMIN';
    }
    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date();
      const [updated] = await db.update(users).set(updates).where(eq(users.id, u.id)).returning();
      u = updated;
    }
    const profileCheck = await db
      .select({ id: researcherProfiles.id })
      .from(researcherProfiles)
      .where(eq(researcherProfiles.userId, u.id))
      .limit(1);
    if (profileCheck.length === 0) {
      await seedMinimalWorkspaceForUser(u.id, u.email, displayName);
    }
    return u;
  }

  const initialRole = shouldBootstrapAdmin(email) ? 'ADMIN' : 'RESEARCHER';

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email: email || 'researcher@university.edu',
      role: initialRole,
      accountStatus: 'Active',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: email || 'researcher@university.edu',
        updatedAt: new Date(),
      },
    })
    .returning();

  let user = inserted[0];
  if (shouldBootstrapAdmin(user.email) && user.role !== 'ADMIN') {
    const [promoted] = await db
      .update(users)
      .set({ role: 'ADMIN', updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    user = promoted;
  }

  const profileCheck = await db
    .select({ id: researcherProfiles.id })
    .from(researcherProfiles)
    .where(eq(researcherProfiles.userId, user.id))
    .limit(1);

  if (profileCheck.length === 0) {
    await seedMinimalWorkspaceForUser(user.id, user.email, displayName);
  }

  return user;
}

export async function seedSingleDemoProjectForUser(userId: number, fullName: string, email: string) {
  const [demoProject] = await db
    .insert(researchProjects)
    .values({
      userId,
      title: '[Demo] Privacy-Preserving Data Analysis Workflow',
      description:
        'Single demonstration project included to illustrate ResearchHub’s project tracking, milestones, and documentation workflow. It contains no fabricated files or fake team members — edit it, archive it, or create your own project anytime.',
      objectives:
        '1. Explore how milestones, status tracking, and progress updates work.\n2. Try uploading a real supporting document, paper, or dataset when ready.\n3. Create your own separate research project from Create New Research.',
      domain: 'Healthcare Technology',
      methodology:
        'Illustrative workflow example only. Replace with your own study design, protocols, or analytical methodology in a real project record.',
      leaderName: fullName,
      startDate: '2026-09-01',
      expectedEndDate: '2027-03-31',
      progress: 25,
      status: 'Draft',
      supportingDocName: '',
      supportingDocMime: '',
      supportingDocSize: 0,
      supportingDocBase64: '',
      archived: false,
      isSample: true,
    })
    .returning();

  await db.insert(projectMembers).values({
    projectId: demoProject.id,
    userId,
    fullName,
    email,
    role: 'Project Owner',
    responsibility: 'Workflow demonstration owner',
    contributionNote: 'Created automatically as a clean demonstration record.',
    avatarUrl: '',
  });

  await db.insert(projectMilestones).values([
    {
      projectId: demoProject.id,
      title: 'Review and complete your Researcher Profile details',
      dueDate: '2027-01-15',
      completed: false,
      completedAt: '',
    },
    {
      projectId: demoProject.id,
      title: 'Create your first real research project or upload a paper PDF',
      dueDate: '2027-01-31',
      completed: false,
      completedAt: '',
    },
  ]);

  await db.insert(activityLog).values({
    userId,
    entityType: 'Project',
    title: 'Demonstration project initialized',
    summary:
      'Added one clearly labeled demo project so you can explore the workflow without fake papers, PDFs, or datasets.',
    targetModule: 'projects',
    targetId: demoProject.id,
    isSample: true,
  });

  return demoProject;
}

async function seedMinimalWorkspaceForUser(
  userId: number,
  email: string,
  displayName?: string
) {
  const emailPrefix = email ? email.split('@')[0].replace(/[._-]+/g, ' ').trim() : '';
  const fallbackName = emailPrefix
    ? emailPrefix.replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Researcher';
  const fullName =
    displayName && displayName.trim().length > 1 ? displayName.trim() : fallbackName;

  await db.insert(researcherProfiles).values({
    userId,
    fullName,
    avatarUrl: '',
    designation: '',
    contactPhone: '',
    biography: '',
    institution: '',
    department: '',
    orcidId: '',
    researchInterests: '',
    researchDomains: '',
    skills: '',
    experience: '',
  });

  await db.insert(userSettings).values({
    userId,
    emailNotifications: true,
    deadlineReminders: true,
    reviewerAlerts: true,
    collaborationAlerts: true,
    digestFrequency: 'Weekly',
    profileVisibility: 'Private',
    datasetDefaultAccess: 'Private',
    orcidPublicSync: false,
    showEmailInDirectory: false,
  });

  await seedSingleDemoProjectForUser(userId, fullName, email);
}
