import type { Response } from 'express';
import { db, isTransientDbDisconnect } from '../db/index.ts';
import { activityLog, notifications } from '../db/schema.ts';

export function parseNumericId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

export function sanitizeDownloadFilename(name: string, fallback: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_').slice(0, 120);
  return cleaned || fallback;
}

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx).toLowerCase();
}

export function handleDbError(res: Response, context: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  if (isTransientDbDisconnect(error)) {
    console.warn(`${context}: transient database disconnect (${message})`);
    res.status(503).json({ error: 'Database connection is reconnecting. Please try again in a moment.' });
    return;
  }
  console.error(`${context}: ${message}`);
  res.status(500).json({ error: 'Unable to process request right now. Please try again.' });
}

export function computeProfileCompletion(profile: {
  fullName?: string;
  designation?: string;
  contactPhone?: string;
  biography?: string;
  institution?: string;
  department?: string;
  orcidId?: string;
  researchInterests?: string;
  researchDomains?: string;
  skills?: string;
  experience?: string;
}, qualCount: number): number {
  const fields = [
    profile.fullName,
    profile.designation,
    profile.contactPhone,
    profile.biography,
    profile.institution,
    profile.department,
    profile.orcidId,
    profile.researchInterests,
    profile.researchDomains,
    profile.skills,
    profile.experience,
  ];
  const filled = fields.filter((f) => Boolean(f && f.trim().length > 0)).length;
  const total = fields.length + 1;
  return Math.round(((filled + (qualCount > 0 ? 1 : 0)) / total) * 100);
}

export async function logUserActivity(
  userId: number,
  entityType: string,
  title: string,
  summary: string,
  targetModule: string,
  targetId?: number | null,
  actorName?: string
): Promise<void> {
  try {
    await db.insert(activityLog).values({
      userId,
      entityType,
      title,
      summary,
      targetModule,
      targetId: targetId ?? null,
      actorName: actorName ?? '',
      isSample: false,
    });
  } catch (err) {
    console.error('Activity log insert failed:', err);
  }
}

export async function createUserNotification(
  userId: number,
  category: string,
  title: string,
  description: string,
  targetModule: string,
  targetId?: number | null
): Promise<void> {
  try {
    await db.insert(notifications).values({
      userId,
      category,
      title,
      description,
      targetModule,
      targetId: targetId ?? null,
      isRead: false,
      isSample: false,
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}
