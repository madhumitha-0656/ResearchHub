import { useCallback, useEffect, useState } from 'react';
import { Download, ShieldAlert } from 'lucide-react';
import { SUBMISSION_STATUSES } from '../../types/research.ts';
import { apiRequest, downloadProtectedFile } from '../../lib/api.ts';
import { formatBytes, formatDate, formatDateTime } from '../../utils/format.ts';
import {
  EmptyState,
  PageHeader,
  StatusText,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

interface AdminDashboardData {
  summary: {
    totalUsers: number;
    rolesCount: Record<string, number>;
    statusCount: Record<string, number>;
    pendingMentorApplications: number;
    verifiedMentors: number;
    activeMentorships: number;
    totalSubmissions: number;
    totalPublications: number;
    totalCollaborations: number;
    pendingInvitations: number;
    openReports: number;
  };
  users: Array<{
    id: number;
    email: string;
    role: string;
    accountStatus: string;
    fullName: string;
    institution: string;
    createdAt: string;
  }>;
  mentorApplications: Array<{
    id: number;
    userId: number;
    fullName: string;
    institution: string;
    designation: string;
    academicQualifications: string;
    researchDomains: string;
    professionalEmail: string;
    verificationStatus: string;
    submittedAt: string | null;
    documents: Array<{ id: number; fileName: string; fileSizeBytes: number; uploadedAt: string }>;
    history: Array<{
      id: number;
      actorName: string;
      fromStatus: string;
      toStatus: string;
      publicRemarks: string;
      privateAdminRemarks: string;
      createdAt: string;
    }>;
  }>;
  mentorAssignments: Array<{
    id: number;
    researcherUserId: number;
    mentorUserId: number;
    researcherName: string;
    mentorName: string;
    status: string;
    adminNotes: string;
  }>;
  submissions: Array<{
    id: number;
    submissionCode: string;
    paperId: number;
    paperTitle: string;
    status: string;
    assignedReviewer: string;
    submissionDate: string;
  }>;
  reports: Array<{
    id: number;
    reporterName: string;
    reportedName: string;
    targetType: string;
    reason: string;
    details: string;
    status: string;
    adminRemarks: string;
    createdAt: string;
  }>;
  auditLog: Array<{
    id: number;
    adminName: string;
    action: string;
    targetType: string;
    summary: string;
    createdAt: string;
  }>;
}

const VERIFICATION_STATUS_OPTIONS = [
  'Verification Pending',
  'Under Verification',
  'Verified',
  'Rejected',
  'Additional Information Required',
] as const;

export function AdminDashboardView({
  notify,
}: {
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [tab, setTab] = useState<'overview' | 'mentors' | 'users' | 'submissions' | 'reports' | 'audit'>('overview');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [reviewDrafts, setReviewDrafts] = useState<
    Record<number, { status: string; publicRemarks: string; privateAdminRemarks: string }>
  >({});
  const [assignResearcherId, setAssignResearcherId] = useState('');
  const [assignMentorId, setAssignMentorId] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [reviewerPick, setReviewerPick] = useState<Record<number, string>>({});
  const [subStatusPick, setSubStatusPick] = useState<Record<number, string>>({});
  const [reportDrafts, setReportDrafts] = useState<Record<number, { status: string; remarks: string }>>({});

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminDashboardData>('/api/admin/dashboard');
      setData(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleReviewApplication = async (appId: number) => {
    const draft = reviewDrafts[appId];
    if (!draft?.status) return;
    setBusy(true);
    try {
      await apiRequest(`/api/admin/mentor-applications/${appId}/review`, {
        method: 'POST',
        body: JSON.stringify(draft),
      });
      await loadDashboard();
      notify('success', 'Mentor verification decision saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update mentor verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignResearcherId || !assignMentorId) return;
    setBusy(true);
    try {
      await apiRequest('/api/admin/mentor-assignments', {
        method: 'POST',
        body: JSON.stringify({
          researcherUserId: Number(assignResearcherId),
          mentorUserId: Number(assignMentorId),
          adminNotes: assignNotes.trim(),
        }),
      });
      setAssignResearcherId('');
      setAssignMentorId('');
      setAssignNotes('');
      await loadDashboard();
      notify('success', 'Verified mentor assigned.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to assign mentor.');
    } finally {
      setBusy(false);
    }
  };

  const handleUserStatus = async (userId: number, accountStatus: 'Active' | 'Suspended') => {
    setBusy(true);
    try {
      await apiRequest(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ accountStatus }),
      });
      await loadDashboard();
      notify('success', `User account ${accountStatus.toLowerCase()}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setBusy(false);
    }
  };

  const handleUserRole = async (userId: number, role: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await loadDashboard();
      notify('success', `User role updated to ${role}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update user role.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignReviewer = async (submissionId: number) => {
    const reviewerUserId = Number(reviewerPick[submissionId]);
    if (!reviewerUserId) return;
    setBusy(true);
    try {
      await apiRequest(`/api/admin/submissions/${submissionId}/assign-reviewer`, {
        method: 'POST',
        body: JSON.stringify({ reviewerUserId }),
      });
      await loadDashboard();
      notify('success', 'Reviewer assigned to submission.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to assign reviewer.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSubmissionStatus = async (submissionId: number) => {
    const status = subStatusPick[submissionId];
    if (!status) return;
    setBusy(true);
    try {
      await apiRequest(`/api/admin/submissions/${submissionId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadDashboard();
      notify('success', `Submission status set to ${status}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update submission status.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateReport = async (reportId: number) => {
    const draft = reportDrafts[reportId];
    if (!draft?.status) return;
    setBusy(true);
    try {
      await apiRequest(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: draft.status, adminRemarks: draft.remarks || '' }),
      });
      await loadDashboard();
      notify('success', 'Moderation report updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update report.');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Administration Console" description="Platform governance, mentor verification, reviewer assignment, and moderation." />
        <div className="bg-white border border-[#E7E9ED] rounded-md p-10 text-center text-[13.5px] text-[#5B6472]">
          {loading ? 'Loading administrator console…' : 'Administrator access required.'}
        </div>
      </div>
    );
  }

  const verifiedMentorUsers = data.mentorApplications.filter((a) => a.verificationStatus === 'Verified');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administration Console"
        description="Verify mentor credentials, assign mentors and peer reviewers, manage accounts, review reports, and inspect the audit trail."
      />

      <div className="inline-flex items-center gap-1 p-1 bg-[#ECEEF2] rounded-md flex-wrap">
        {(
          [
            ['overview', 'Overview'],
            ['mentors', `Mentor Queue (${data.mentorApplications.length})`],
            ['users', `Accounts (${data.users.length})`],
            ['submissions', `Submissions (${data.submissions.length})`],
            ['reports', `Reports (${data.summary.openReports})`],
            ['audit', 'Audit Log'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
              tab === id ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            ['Total Users', data.summary.totalUsers],
            ['Pending Mentor Apps', data.summary.pendingMentorApplications],
            ['Verified Mentors', data.summary.verifiedMentors],
            ['Active Mentorships', data.summary.activeMentorships],
            ['Submissions', data.summary.totalSubmissions],
            ['Publications', data.summary.totalPublications],
            ['Collaborations', data.summary.totalCollaborations],
            ['Open Reports', data.summary.openReports],
          ].map(([label, val]) => (
            <div key={label as string} className="bg-white border border-[#E7E9ED] rounded-md p-5">
              <p className="text-[12px] text-[#737B87]">{label}</p>
              <p className="text-[24px] font-semibold font-mono tabular-nums text-[#202A36] mt-1">{val}</p>
            </div>
          ))}
        </div>
      ) : null}

      {tab === 'mentors' ? (
        <div className="space-y-6">
          {/* Assign Verified Mentor */}
          <form onSubmit={handleAssignMentor} className="bg-white border border-[#E7E9ED] rounded-md p-5 space-y-4">
            <h2 className="text-[15px] font-semibold text-[#202A36]">Assign Verified Mentor</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select required value={assignResearcherId} onChange={(e) => setAssignResearcherId(e.target.value)} className={inputClass}>
                <option value="">Select researcher…</option>
                {data.users.map((u) => (
                  <option key={u.id} value={String(u.id)}>{u.fullName} ({u.email})</option>
                ))}
              </select>
              <select required value={assignMentorId} onChange={(e) => setAssignMentorId(e.target.value)} className={inputClass}>
                <option value="">Select verified mentor…</option>
                {verifiedMentorUsers.map((m) => (
                  <option key={m.userId} value={String(m.userId)}>{m.fullName} ({m.institution})</option>
                ))}
              </select>
              <input value={assignNotes} onChange={(e) => setAssignNotes(e.target.value)} placeholder="Internal admin note (optional)" className={inputClass} />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={busy || verifiedMentorUsers.length === 0} className={primaryBtnClass}>
                Assign Mentor
              </button>
            </div>
          </form>

          {data.mentorApplications.length === 0 ? (
            <EmptyState
              title="No mentor applications submitted"
              description="Submitted mentor verification applications and uploaded credentials will appear here for review."
            />
          ) : (
            <div className="space-y-4">
              {data.mentorApplications.map((app) => {
                const draft = reviewDrafts[app.id] ?? {
                  status: app.verificationStatus,
                  publicRemarks: '',
                  privateAdminRemarks: '',
                };
                return (
                  <article key={app.id} className="bg-white border border-[#E7E9ED] rounded-md p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-[15.5px] font-semibold text-[#202A36]">{app.fullName}</h3>
                        <p className="text-[12.5px] text-[#5B6472]">
                          {app.designation} · {app.institution} · {app.professionalEmail}
                        </p>
                        <p className="text-[12px] text-[#737B87] mt-0.5">Domains: {app.researchDomains}</p>
                      </div>
                      <StatusText status={app.verificationStatus} />
                    </div>
                    <p className="text-[13px] text-[#202A36]">{app.academicQualifications}</p>

                    {app.documents.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {app.documents.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() =>
                              void downloadProtectedFile(
                                `/api/mentor-applications/${app.id}/documents/${doc.id}/download`,
                                doc.fileName
                              ).catch((err) => notify('error', err instanceof Error ? err.message : 'Download failed.'))
                            }
                            className={secondaryBtnClass}
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{doc.fileName} ({formatBytes(doc.fileSizeBytes)})</span>
                          </button>
                        ))}
                      </div>
                    ) : null}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-[#E7E9ED]">
                      <div>
                        <label className={labelClass}>Decision</label>
                        <select
                          value={draft.status}
                          onChange={(e) => setReviewDrafts((p) => ({ ...p, [app.id]: { ...draft, status: e.target.value } }))}
                          className={inputClass}
                        >
                          {VERIFICATION_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Public remarks (visible to applicant)</label>
                        <input
                          value={draft.publicRemarks}
                          onChange={(e) => setReviewDrafts((p) => ({ ...p, [app.id]: { ...draft, publicRemarks: e.target.value } }))}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Private admin remarks</label>
                        <input
                          value={draft.privateAdminRemarks}
                          onChange={(e) => setReviewDrafts((p) => ({ ...p, [app.id]: { ...draft, privateAdminRemarks: e.target.value } }))}
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button type="button" disabled={busy} onClick={() => void handleReviewApplication(app.id)} className={primaryBtnClass}>
                        Save Decision
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'users' ? (
        <div className="bg-white border border-[#E7E9ED] rounded-md overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8F9FA] border-b border-[#E7E9ED] text-[12px] text-[#5B6472]">
              <tr>
                <th className="px-4 py-3 font-semibold">Name / Email</th>
                <th className="px-4 py-3 font-semibold">Institution</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E9ED]">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#202A36]">{u.fullName}</p>
                    <p className="text-[12px] font-mono text-[#737B87]">{u.email}</p>
                  </td>
                  <td className="px-4 py-3 text-[#5B6472]">{u.institution || '—'}</td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      disabled={busy}
                      onChange={(e) => void handleUserRole(u.id, e.target.value)}
                      className={`${inputClass} py-1 text-[12.5px] w-36`}
                    >
                      <option value="RESEARCHER">RESEARCHER</option>
                      <option value="MENTOR">MENTOR</option>
                      <option value="REVIEWER">REVIEWER</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                  </td>
                  <td className="px-4 py-3"><StatusText status={u.accountStatus} /></td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUserStatus(u.id, u.accountStatus === 'Active' ? 'Suspended' : 'Active')}
                      className={secondaryBtnClass}
                    >
                      {u.accountStatus === 'Active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'submissions' ? (
        data.submissions.length === 0 ? (
          <EmptyState title="No submissions yet" description="Manuscript submissions will appear here for reviewer assignment and status updates." />
        ) : (
          <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
            {data.submissions.map((sub) => (
              <div key={sub.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-[13px]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                    <span className="font-mono">{sub.submissionCode}</span>
                    <span aria-hidden="true">·</span>
                    <StatusText status={sub.status} />
                    <span aria-hidden="true">·</span>
                    <span>{formatDate(sub.submissionDate)}</span>
                  </div>
                  <p className="font-semibold text-[#202A36] mt-0.5">{sub.paperTitle}</p>
                  <p className="text-[12px] text-[#5B6472]">Reviewer: {sub.assignedReviewer || 'Unassigned'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={reviewerPick[sub.id] ?? ''}
                    onChange={(e) => setReviewerPick((p) => ({ ...p, [sub.id]: e.target.value }))}
                    className={`${inputClass} py-1.5 w-44 text-[12.5px]`}
                  >
                    <option value="">Assign reviewer…</option>
                    {data.users.map((u) => (
                      <option key={u.id} value={String(u.id)}>{u.fullName}</option>
                    ))}
                  </select>
                  <button type="button" disabled={busy || !reviewerPick[sub.id]} onClick={() => void handleAssignReviewer(sub.id)} className={secondaryBtnClass}>
                    Assign
                  </button>
                  <select
                    value={subStatusPick[sub.id] ?? sub.status}
                    onChange={(e) => setSubStatusPick((p) => ({ ...p, [sub.id]: e.target.value }))}
                    className={`${inputClass} py-1.5 w-44 text-[12.5px]`}
                  >
                    {SUBMISSION_STATUSES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  <button type="button" disabled={busy} onClick={() => void handleUpdateSubmissionStatus(sub.id)} className={primaryBtnClass}>
                    Update
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}

      {tab === 'reports' ? (
        data.reports.length === 0 ? (
          <EmptyState title="No moderation reports" description="Reports submitted by users will appear here for administrator review." />
        ) : (
          <div className="space-y-3">
            {data.reports.map((r) => {
              const draft = reportDrafts[r.id] ?? { status: r.status, remarks: r.adminRemarks || '' };
              return (
                <div key={r.id} className="bg-white border border-[#E7E9ED] rounded-md p-5 space-y-3 text-[13px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-[#202A36]">
                      <ShieldAlert className="w-4 h-4 text-[#993838]" />
                      <span>{r.reason}</span>
                    </div>
                    <StatusText status={r.status} />
                  </div>
                  <p className="text-[12px] text-[#737B87]">
                    Reported by {r.reporterName} · Target: {r.reportedName} ({r.targetType}) · {formatDateTime(r.createdAt)}
                  </p>
                  {r.details ? <p className="text-[#5B6472]">{r.details}</p> : null}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={draft.status}
                      onChange={(e) => setReportDrafts((p) => ({ ...p, [r.id]: { ...draft, status: e.target.value } }))}
                      className={`${inputClass} sm:w-44`}
                    >
                      <option value="Open">Open</option>
                      <option value="Reviewed">Reviewed</option>
                      <option value="Dismissed">Dismissed</option>
                      <option value="Action Taken">Action Taken</option>
                    </select>
                    <input
                      value={draft.remarks}
                      onChange={(e) => setReportDrafts((p) => ({ ...p, [r.id]: { ...draft, remarks: e.target.value } }))}
                      placeholder="Admin remarks..."
                      className={`${inputClass} flex-1`}
                    />
                    <button type="button" disabled={busy} onClick={() => void handleUpdateReport(r.id)} className={primaryBtnClass}>
                      Save
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : null}

      {tab === 'audit' ? (
        data.auditLog.length === 0 ? (
          <EmptyState title="No admin audit entries yet" description="Administrative actions are recorded automatically here." />
        ) : (
          <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED] text-[13px]">
            {data.auditLog.map((entry) => (
              <div key={entry.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[11.5px] font-semibold text-[#334E70] mr-2">{entry.action}</span>
                  <span className="text-[#202A36]">{entry.summary}</span>
                  <span className="text-[#737B87] text-[12px] ml-2">by {entry.adminName}</span>
                </div>
                <span className="font-mono text-[11.5px] text-[#737B87]">{formatDateTime(entry.createdAt)}</span>
              </div>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
