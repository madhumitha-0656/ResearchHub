import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Mentor,
  MentorApplication,
  MentorAssignmentItem,
  MentorMessage,
  ResearchProject,
  VerifiedMentor,
} from '../../types/research.ts';
import { apiRequest, downloadProtectedFile } from '../../lib/api.ts';
import { formatBytes, formatDate, formatDateTime } from '../../utils/format.ts';
import {
  Avatar,
  ConfirmModal,
  EmptyState,
  PageHeader,
  StatusText,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

interface ApplicationDoc {
  id: number;
  applicationId: number;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  uploadedAt: string;
}

interface VerificationHistoryEntry {
  id: number;
  actorName: string;
  fromStatus: string;
  toStatus: string;
  publicRemarks: string;
  createdAt: string;
}

interface ThreadMessageRow {
  id: number;
  assignmentId: number;
  projectId: number | null;
  senderUserId: number;
  senderRole: 'researcher' | 'mentor';
  messageType: 'message' | 'remark' | 'meeting_request';
  body: string;
  meetingDate: string;
  meetingTopic: string;
  meetingStatus: string;
  isAddressed: boolean;
  addressedAt: string;
  researcherResponse: string;
  createdAt: string;
}

export function MentorsView({
  mentors,
  messages,
  projects,
  onRefresh,
  notify,
}: {
  mentors: Mentor[];
  messages: MentorMessage[];
  projects: ResearchProject[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [tab, setTab] = useState<'assignments' | 'verified' | 'application'>('assignments');

  // Real Phase 2 & 6 state
  const [assignments, setAssignments] = useState<MentorAssignmentItem[]>([]);
  const [verifiedMentors, setVerifiedMentors] = useState<VerifiedMentor[]>([]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<number | null>(null);
  const [threadMessages, setThreadMessages] = useState<ThreadMessageRow[]>([]);
  const [threadSearch, setThreadSearch] = useState('');
  const [msgType, setMsgType] = useState<'message' | 'remark' | 'meeting_request'>('message');
  const [msgBody, setMsgBody] = useState('');
  const [msgProjectId, setMsgProjectId] = useState('');
  const [meetingTopic, setMeetingTopic] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [remarkDrafts, setRemarkDrafts] = useState<Record<number, string>>({});

  // Request mentorship modal
  const [requestTarget, setRequestTarget] = useState<VerifiedMentor | null>(null);
  const [requestProjectId, setRequestProjectId] = useState('');
  const [requestMessage, setRequestMessage] = useState('');

  // Mentor application state
  const [myApp, setMyApp] = useState<MentorApplication | null>(null);
  const [myDocs, setMyDocs] = useState<ApplicationDoc[]>([]);
  const [myHistory, setMyHistory] = useState<VerificationHistoryEntry[]>([]);
  const [appForm, setAppForm] = useState({
    fullName: '',
    institution: '',
    department: '',
    designation: '',
    academicQualifications: '',
    researchDomains: '',
    professionalEmail: '',
    orcidId: '',
    biography: '',
    officeHours: '',
  });
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  // Legacy sample mentor thread fallback (only shown if any legacy records exist)
  const [legacyCancelTarget, setLegacyCancelTarget] = useState<MentorMessage | null>(null);
  const [legacyBody, setLegacyBody] = useState('');

  const loadPhaseData = useCallback(async () => {
    try {
      const [assignRows, verRows, appRes] = await Promise.all([
        apiRequest<MentorAssignmentItem[]>('/api/mentor-assignments'),
        apiRequest<VerifiedMentor[]>('/api/mentors/verified'),
        apiRequest<{
          application: MentorApplication | null;
          documents: ApplicationDoc[];
          history: VerificationHistoryEntry[];
        }>('/api/mentor-applications/me'),
      ]);
      setAssignments(assignRows);
      setSelectedAssignmentId((prev) => prev ?? assignRows[0]?.id ?? null);
      setVerifiedMentors(verRows);
      setMyApp(appRes.application);
      setMyDocs(appRes.documents);
      setMyHistory(appRes.history);
      if (appRes.application) {
        setAppForm({
          fullName: appRes.application.fullName || '',
          institution: appRes.application.institution || '',
          department: appRes.application.department || '',
          designation: appRes.application.designation || '',
          academicQualifications: appRes.application.academicQualifications || '',
          researchDomains: appRes.application.researchDomains || '',
          professionalEmail: appRes.application.professionalEmail || '',
          orcidId: appRes.application.orcidId || '',
          biography: appRes.application.biography || '',
          officeHours: appRes.application.officeHours || '',
        });
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load mentorship records.');
    }
  }, [notify]);

  const loadThread = useCallback(
    async (assignmentId: number, q: string) => {
      try {
        const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
        const rows = await apiRequest<ThreadMessageRow[]>(
          `/api/mentor-assignments/${assignmentId}/messages${qs}`
        );
        setThreadMessages(rows);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Unable to load mentorship thread.');
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadPhaseData();
  }, [loadPhaseData]);

  useEffect(() => {
    if (selectedAssignmentId) {
      void loadThread(selectedAssignmentId, threadSearch);
    } else {
      setThreadMessages([]);
    }
  }, [selectedAssignmentId, threadSearch, loadThread]);

  const activeAssignment =
    assignments.find((a) => a.id === selectedAssignmentId) ?? assignments[0] ?? null;
  const ownedProjects = useMemo(
    () => projects.filter((p) => !p.archived && p.accessRole !== 'member'),
    [projects]
  );

  const handleRequestMentorship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    setBusy(true);
    try {
      await apiRequest('/api/mentor-assignments/request', {
        method: 'POST',
        body: JSON.stringify({
          mentorUserId: requestTarget.userId,
          projectId: requestProjectId ? Number(requestProjectId) : null,
          requestMessage: requestMessage.trim(),
        }),
      });
      setRequestTarget(null);
      setRequestProjectId('');
      setRequestMessage('');
      setTab('assignments');
      await loadPhaseData();
      notify('success', `Mentorship request sent to ${requestTarget.fullName}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to request mentorship.');
    } finally {
      setBusy(false);
    }
  };

  const handleRespondAssignment = async (id: number, status: 'Active' | 'Declined' | 'Ended') => {
    setBusy(true);
    try {
      await apiRequest(`/api/mentor-assignments/${id}/respond`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadPhaseData();
      notify('success', `Mentorship status updated to ${status}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update mentorship.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendThreadMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssignment || !msgBody.trim()) return;
    setBusy(true);
    try {
      await apiRequest(`/api/mentor-assignments/${activeAssignment.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          messageType: msgType,
          body: msgBody.trim(),
          projectId: msgProjectId ? Number(msgProjectId) : null,
          meetingTopic: msgType === 'meeting_request' ? meetingTopic.trim() : undefined,
          meetingDate: msgType === 'meeting_request' ? meetingDate : undefined,
        }),
      });
      setMsgBody('');
      setMeetingTopic('');
      setMeetingDate('');
      setMsgType('message');
      await loadThread(activeAssignment.id, threadSearch);
      notify('success', 'Posted to mentorship thread.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to post message.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateThreadItem = async (
    id: number,
    payload: {
      meetingStatus?: 'Pending' | 'Accepted' | 'Declined' | 'Completed';
      isAddressed?: boolean;
      researcherResponse?: string;
    }
  ) => {
    if (!activeAssignment) return;
    setBusy(true);
    try {
      await apiRequest(`/api/mentor-thread-messages/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setRemarkDrafts((prev) => ({ ...prev, [id]: '' }));
      await loadThread(activeAssignment.id, threadSearch);
      notify('success', 'Updated successfully.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update item.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/mentor-applications/me', {
        method: 'PUT',
        body: JSON.stringify(appForm),
      });
      await loadPhaseData();
      notify('success', 'Mentor application draft saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save application.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitApplication = async () => {
    setBusy(true);
    try {
      await apiRequest('/api/mentor-applications/me/submit', { method: 'POST' });
      await loadPhaseData();
      notify('success', 'Application submitted for administrator verification.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadDoc = async () => {
    if (!uploadFile) return;
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('document', uploadFile);
      await apiRequest('/api/mentor-applications/me/documents', {
        method: 'POST',
        body: formData,
      });
      setUploadFile(null);
      await loadPhaseData();
      notify('success', 'Supporting document uploaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    setBusy(true);
    try {
      await apiRequest(`/api/mentor-applications/me/documents/${docId}`, { method: 'DELETE' });
      await loadPhaseData();
      notify('success', 'Document removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to remove document.');
    } finally {
      setBusy(false);
    }
  };

  const handleLegacySend = async (e: React.FormEvent) => {
    e.preventDefault();
    const first = mentors[0];
    if (!first || !legacyBody.trim()) return;
    setBusy(true);
    try {
      await apiRequest(`/api/mentors/${first.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: legacyBody.trim(), isMeetingRequest: false }),
      });
      setLegacyBody('');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setBusy(false);
    }
  };

  const handleLegacyCancel = async () => {
    if (!legacyCancelTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/mentors/messages/${legacyCancelTarget.id}`, { method: 'DELETE' });
      setLegacyCancelTarget(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to cancel meeting request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mentorship & Verification"
        description="Connect with administrator-verified academic mentors, manage two-way project guidance threads and meetings, or apply for mentor verification."
      />

      <div className="inline-flex items-center gap-1 p-1 bg-[#ECEEF2] rounded-md flex-wrap">
        <button
          type="button"
          onClick={() => setTab('assignments')}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
            tab === 'assignments' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          My Mentorships ({assignments.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('verified')}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
            tab === 'verified' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          Verified Mentors ({verifiedMentors.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('application')}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
            tab === 'application' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          Mentor Verification{myApp ? ` · ${myApp.verificationStatus}` : ''}
        </button>
      </div>

      {/* TAB 1: ASSIGNMENTS & TWO-WAY THREADS */}
      {tab === 'assignments' ? (
        assignments.length === 0 ? (
          <div className="space-y-5">
            <EmptyState
              title="No active mentorship assignments yet"
              description="Only administrator-verified mentors can be requested or assigned. Browse the Verified Mentors tab to request guidance, or apply for verification yourself."
              action={
                <button type="button" onClick={() => setTab('verified')} className={primaryBtnClass}>
                  Browse Verified Mentors
                </button>
              }
            />

            {mentors.length > 0 ? (
              <section className="bg-white border border-[#E7E9ED] rounded-md p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[14px] font-semibold text-[#202A36]">
                    Legacy Mentor Record ({mentors[0].fullName})
                  </h2>
                  <span className="text-[11.5px] text-[#8F5B14]">Demonstration data</span>
                </div>
                {messages.length > 0 ? (
                  <div className="space-y-2 max-h-[220px] overflow-y-auto">
                    {messages.map((m) => (
                      <div key={m.id} className="p-3 bg-[#FAFBFD] border border-[#E7E9ED] rounded text-[12.5px]">
                        <p className="font-medium text-[#202A36]">{m.body}</p>
                        <div className="flex items-center justify-between mt-1 text-[11.5px] text-[#737B87]">
                          <span>{formatDateTime(m.sentAt)}</span>
                          {m.isMeetingRequest && m.meetingStatus === 'Requested' ? (
                            <button
                              type="button"
                              onClick={() => setLegacyCancelTarget(m)}
                              className="text-[#993838] hover:underline cursor-pointer"
                            >
                              Cancel request
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
                <form onSubmit={handleLegacySend} className="flex gap-2">
                  <input
                    value={legacyBody}
                    onChange={(e) => setLegacyBody(e.target.value)}
                    placeholder="Optional note..."
                    className={inputClass}
                  />
                  <button type="submit" disabled={busy || !legacyBody.trim()} className={secondaryBtnClass}>
                    Send
                  </button>
                </form>
              </section>
            ) : null}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-4 bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
              {assignments.map((a) => {
                const selected = a.id === activeAssignment?.id;
                const counterpart = a.viewerRole === 'mentor' ? a.researcherName : a.mentorName;
                const sub =
                  a.viewerRole === 'mentor'
                    ? `Mentee · ${a.researcherInstitution || 'Researcher'}`
                    : `${a.mentorDesignation || 'Verified Mentor'} · ${a.mentorInstitution}`;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAssignmentId(a.id)}
                    className={`w-full p-4 text-left flex items-start gap-3 cursor-pointer transition-colors ${
                      selected ? 'bg-[#EEF2F7]' : 'hover:bg-[#F8F9FA]'
                    }`}
                  >
                    <Avatar src={a.mentorAvatarUrl} name={counterpart} size="md" />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[13.5px] font-semibold text-[#202A36] truncate">{counterpart}</p>
                        <StatusText status={a.status} className="text-[11px]" />
                      </div>
                      <p className="text-[12px] text-[#5B6472] truncate">{sub}</p>
                      {a.projectTitle ? (
                        <p className="text-[11.5px] text-[#334E70] truncate">Project: {a.projectTitle}</p>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeAssignment ? (
              <div className="lg:col-span-8 bg-white border border-[#E7E9ED] rounded-md overflow-hidden flex flex-col">
                <div className="px-5 py-4 border-b border-[#E7E9ED] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-[16px] font-semibold text-[#202A36]">
                        {activeAssignment.viewerRole === 'mentor'
                          ? activeAssignment.researcherName
                          : activeAssignment.mentorName}
                      </h2>
                      <p className="text-[12.5px] text-[#5B6472]">
                        {activeAssignment.viewerRole === 'mentor'
                          ? activeAssignment.researcherInstitution || 'Researcher'
                          : `${activeAssignment.mentorDesignation} · ${activeAssignment.mentorInstitution}`}
                      </p>
                      {activeAssignment.projectTitle ? (
                        <p className="text-[12px] text-[#334E70] mt-0.5">
                          Linked project: {activeAssignment.projectTitle}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeAssignment.viewerRole === 'mentor' && activeAssignment.status === 'Requested' ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRespondAssignment(activeAssignment.id, 'Active')}
                            className={primaryBtnClass}
                          >
                            Accept Mentee
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRespondAssignment(activeAssignment.id, 'Declined')}
                            className={secondaryBtnClass}
                          >
                            Decline
                          </button>
                        </>
                      ) : null}
                      {activeAssignment.status === 'Active' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespondAssignment(activeAssignment.id, 'Ended')}
                          className={secondaryBtnClass}
                        >
                          End Mentorship
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Search conversation history */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={threadSearch}
                      onChange={(e) => setThreadSearch(e.target.value)}
                      placeholder="Search messages, remarks, and meeting topics..."
                      className={`${inputClass} pl-8 py-1.5 text-[12.5px]`}
                    />
                  </div>
                </div>

                {/* Thread */}
                <div className="p-5 space-y-3 max-h-[420px] overflow-y-auto bg-[#FAFBFD]">
                  {threadMessages.length === 0 ? (
                    <p className="text-[13px] text-[#737B87] text-center py-8">
                      No messages in this mentorship thread yet.
                    </p>
                  ) : (
                    threadMessages.map((msg) => {
                      const isSelf =
                        (activeAssignment.viewerRole === 'mentor' && msg.senderRole === 'mentor') ||
                        (activeAssignment.viewerRole === 'researcher' && msg.senderRole === 'researcher');
                      return (
                        <article
                          key={msg.id}
                          className={`p-4 rounded-md border space-y-2 text-[13px] ${
                            msg.messageType === 'remark'
                              ? 'bg-[#FFFDF5] border-[#EAD9B0]'
                              : isSelf
                              ? 'bg-[#EEF2F7] border-[#D4D8DF]'
                              : 'bg-white border-[#E7E9ED]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                            <span className="font-semibold text-[#202A36]">
                              {msg.senderRole === 'mentor' ? activeAssignment.mentorName : activeAssignment.researcherName}{' '}
                              <span className="font-normal text-[#737B87]">
                                ({msg.messageType === 'remark' ? 'Mentor Remark' : msg.messageType === 'meeting_request' ? 'Meeting Request' : msg.senderRole})
                              </span>
                            </span>
                            <span className="font-mono text-[#737B87]">{formatDateTime(msg.createdAt)}</span>
                          </div>
                          <p className="text-[#202A36] leading-relaxed whitespace-pre-line">{msg.body}</p>

                          {msg.messageType === 'meeting_request' ? (
                            <div className="pt-2 border-t border-[#E7E9ED] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                              <div className="flex items-center gap-2 text-[#5B6472]">
                                <Calendar className="w-3.5 h-3.5 text-[#334E70]" />
                                <span className="font-medium text-[#202A36]">{msg.meetingTopic || 'Discussion'}</span>
                                {msg.meetingDate ? <span className="font-mono">{msg.meetingDate}</span> : null}
                                <StatusText status={msg.meetingStatus || 'Pending'} />
                              </div>
                              <div className="flex items-center gap-1.5">
                                {msg.meetingStatus === 'Pending' && !isSelf ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleUpdateThreadItem(msg.id, { meetingStatus: 'Accepted' })}
                                      className="px-2 py-1 text-[11.5px] font-medium bg-[#EEF6F2] text-[#2E6F52] rounded cursor-pointer"
                                    >
                                      Accept
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleUpdateThreadItem(msg.id, { meetingStatus: 'Declined' })}
                                      className="px-2 py-1 text-[11.5px] font-medium bg-[#FAF0F0] text-[#993838] rounded cursor-pointer"
                                    >
                                      Decline
                                    </button>
                                  </>
                                ) : null}
                                {msg.meetingStatus === 'Accepted' ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleUpdateThreadItem(msg.id, { meetingStatus: 'Completed' })}
                                    className="px-2 py-1 text-[11.5px] font-medium bg-[#EEF2F7] text-[#334E70] rounded cursor-pointer"
                                  >
                                    Mark Completed
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          ) : null}

                          {msg.messageType === 'remark' ? (
                            <div className="pt-2 border-t border-[#EAD9B0] space-y-2 text-[12.5px]">
                              {msg.isAddressed ? (
                                <p className="inline-flex items-center gap-1.5 text-[#2E6F52] font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Addressed ({msg.addressedAt})</span>
                                </p>
                              ) : activeAssignment.viewerRole === 'researcher' ? (
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <input
                                    value={remarkDrafts[msg.id] ?? ''}
                                    onChange={(e) => setRemarkDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))}
                                    placeholder="Response on how you addressed this remark..."
                                    className={inputClass}
                                  />
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleUpdateThreadItem(msg.id, {
                                        isAddressed: true,
                                        researcherResponse: (remarkDrafts[msg.id] ?? '').trim() || undefined,
                                      })
                                    }
                                    className={secondaryBtnClass}
                                  >
                                    Mark Addressed
                                  </button>
                                </div>
                              ) : null}
                              {msg.researcherResponse ? (
                                <p className="text-[#202A36] bg-white border border-[#E7E9ED] rounded px-3 py-2">
                                  <span className="font-medium text-[#5B6472]">Researcher response:</span>{' '}
                                  {msg.researcherResponse}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </article>
                      );
                    })
                  )}
                </div>

                {/* Composer */}
                <form onSubmit={handleSendThreadMessage} className="p-5 border-t border-[#E7E9ED] bg-white space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={msgType}
                      onChange={(e) => setMsgType(e.target.value as typeof msgType)}
                      className={inputClass}
                    >
                      <option value="message">Standard message</option>
                      {activeAssignment.viewerRole === 'mentor' ? (
                        <option value="remark">Formal mentor remark (trackable)</option>
                      ) : null}
                      <option value="meeting_request">Meeting request</option>
                    </select>
                    <select
                      value={msgProjectId}
                      onChange={(e) => setMsgProjectId(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">Default / general thread</option>
                      {projects.filter((p) => !p.archived).map((p) => (
                        <option key={p.id} value={String(p.id)}>{p.title}</option>
                      ))}
                    </select>
                  </div>

                  {msgType === 'meeting_request' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        required
                        value={meetingTopic}
                        onChange={(e) => setMeetingTopic(e.target.value)}
                        placeholder="Discussion topic"
                        className={inputClass}
                      />
                      <input
                        required
                        type="datetime-local"
                        value={meetingDate}
                        onChange={(e) => setMeetingDate(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  ) : null}

                  <textarea
                    rows={3}
                    required
                    value={msgBody}
                    onChange={(e) => setMsgBody(e.target.value)}
                    placeholder="Write your message, feedback remark, or meeting agenda..."
                    className={inputClass}
                  />

                  <div className="flex justify-end">
                    <button type="submit" disabled={busy} className={primaryBtnClass}>
                      <Send className="w-3.5 h-3.5" />
                      <span>Post to Thread</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : null}
          </div>
        )
      ) : null}

      {/* TAB 2: VERIFIED MENTORS */}
      {tab === 'verified' ? (
        verifiedMentors.length === 0 ? (
          <EmptyState
            title="No verified mentors available yet"
            description="No fake mentors are seeded. Only real registered academics who apply and are approved by an administrator appear in this directory."
            action={
              <button type="button" onClick={() => setTab('application')} className={secondaryBtnClass}>
                Apply to Become a Verified Mentor
              </button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {verifiedMentors.map((mentor) => (
              <article key={mentor.userId} className="bg-white border border-[#E7E9ED] rounded-md p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-start gap-3.5">
                    <Avatar src={mentor.avatarUrl} name={mentor.fullName} size="lg" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[15.5px] font-semibold text-[#202A36]">{mentor.fullName}</h3>
                        <span className="text-[11.5px] font-medium text-[#2E6F52]">Verified</span>
                      </div>
                      <p className="text-[12.5px] text-[#5B6472]">{mentor.designation}</p>
                      <p className="text-[12px] text-[#737B87]">
                        {mentor.institution}{mentor.department ? ` · ${mentor.department}` : ''}
                      </p>
                    </div>
                  </div>
                  <p className="text-[12.5px] text-[#202A36]">
                    <span className="font-medium text-[#5B6472]">Domains:</span> {mentor.researchDomains}
                  </p>
                  {mentor.biography ? (
                    <p className="text-[12.5px] text-[#5B6472] leading-relaxed line-clamp-3">{mentor.biography}</p>
                  ) : null}
                  {mentor.officeHours ? (
                    <p className="text-[12px] text-[#737B87]">Office hours: {mentor.officeHours}</p>
                  ) : null}
                </div>
                <div className="pt-3 border-t border-[#E7E9ED] flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setRequestTarget(mentor);
                      setRequestProjectId(ownedProjects[0] ? String(ownedProjects[0].id) : '');
                      setRequestMessage('');
                    }}
                    className={primaryBtnClass}
                  >
                    Request Mentorship
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      ) : null}

      {/* TAB 3: MENTOR VERIFICATION APPLICATION */}
      {tab === 'application' ? (
        <div className="space-y-6">
          <div className="bg-white border border-[#E7E9ED] rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[12px] text-[#737B87]">Verification Status</p>
              <p className="text-[17px] font-semibold text-[#202A36] mt-0.5">
                {myApp?.verificationStatus || 'Not Submitted'}
              </p>
              {myApp?.submittedAt ? (
                <p className="text-[12px] text-[#5B6472] mt-0.5">
                  Submitted {formatDate(myApp.submittedAt)}
                </p>
              ) : null}
            </div>
            {myApp && myApp.verificationStatus !== 'Verified' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitApplication()}
                className={primaryBtnClass}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit for Verification</span>
              </button>
            ) : null}
          </div>

          <form onSubmit={handleSaveApplication} className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
            <h2 className="text-[15.5px] font-semibold text-[#202A36]">Mentor Profile & Credentials</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Full name *</label>
                <input required value={appForm.fullName} onChange={(e) => setAppForm((f) => ({ ...f, fullName: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Professional email *</label>
                <input required type="email" value={appForm.professionalEmail} onChange={(e) => setAppForm((f) => ({ ...f, professionalEmail: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Institution *</label>
                <input required value={appForm.institution} onChange={(e) => setAppForm((f) => ({ ...f, institution: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Department</label>
                <input value={appForm.department} onChange={(e) => setAppForm((f) => ({ ...f, department: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Designation / title *</label>
                <input required value={appForm.designation} onChange={(e) => setAppForm((f) => ({ ...f, designation: e.target.value }))} placeholder="e.g., Associate Professor" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>ORCID iD (optional)</label>
                <input value={appForm.orcidId} onChange={(e) => setAppForm((f) => ({ ...f, orcidId: e.target.value }))} placeholder="0000-0000-0000-0000" className={inputClass} />
              </div>
              <div className="md:col-span-2">
                <label className={labelClass}>Research domains *</label>
                <input required value={appForm.researchDomains} onChange={(e) => setAppForm((f) => ({ ...f, researchDomains: e.target.value }))} placeholder="e.g., Cybersecurity, Applied Cryptography, AI Governance" className={inputClass} />
              </div>
              <div className="md:col-span-2">
                <label className={labelClass}>Academic qualifications *</label>
                <textarea required rows={2} value={appForm.academicQualifications} onChange={(e) => setAppForm((f) => ({ ...f, academicQualifications: e.target.value }))} placeholder="Degrees, awarding institutions, and years..." className={inputClass} />
              </div>
              <div className="md:col-span-2">
                <label className={labelClass}>Academic biography</label>
                <textarea rows={3} value={appForm.biography} onChange={(e) => setAppForm((f) => ({ ...f, biography: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Office hours</label>
                <input value={appForm.officeHours} onChange={(e) => setAppForm((f) => ({ ...f, officeHours: e.target.value }))} placeholder="e.g., Tue & Thu 14:00–16:00 UTC" className={inputClass} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="submit" disabled={busy} className={secondaryBtnClass}>
                Save Draft
              </button>
            </div>
          </form>

          {/* Supporting Documents */}
          <section className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
            <div>
              <h3 className="text-[15px] font-semibold text-[#202A36]">Supporting Verification Documents</h3>
              <p className="text-[12.5px] text-[#5B6472] mt-0.5">
                Upload institutional ID, faculty appointment letter, or academic CV (PDF, DOCX, PNG, JPG — max 8 MB).
              </p>
            </div>
            {myApp ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <input
                  type="file"
                  accept=".pdf,.docx,.png,.jpg,.jpeg"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  className="text-[13px] text-[#5B6472]"
                />
                <button
                  type="button"
                  disabled={busy || !uploadFile}
                  onClick={() => void handleUploadDoc()}
                  className={secondaryBtnClass}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Document</span>
                </button>
              </div>
            ) : (
              <p className="text-[12.5px] text-[#737B87]">Save your application draft above before uploading documents.</p>
            )}
            {myDocs.length > 0 ? (
              <ul className="divide-y divide-[#E7E9ED] border border-[#E7E9ED] rounded-md">
                {myDocs.map((doc) => (
                  <li key={doc.id} className="px-4 py-3 flex items-center justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <p className="font-medium text-[#202A36] truncate">{doc.fileName}</p>
                      <p className="text-[11.5px] text-[#737B87]">
                        {formatBytes(doc.fileSizeBytes)} · {formatDate(doc.uploadedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void downloadProtectedFile(
                            `/api/mentor-applications/${myApp!.id}/documents/${doc.id}/download`,
                            doc.fileName
                          ).catch((err) => notify('error', err instanceof Error ? err.message : 'Download failed.'))
                        }
                        className={secondaryBtnClass}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDoc(doc.id)}
                        className="p-2 text-[#737B87] hover:text-[#993838] cursor-pointer"
                        aria-label={`Remove ${doc.fileName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          {/* Public Verification History */}
          {myHistory.length > 0 ? (
            <section className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-3">
              <h3 className="text-[15px] font-semibold text-[#202A36]">Verification History</h3>
              <ul className="divide-y divide-[#E7E9ED]">
                {myHistory.map((h) => (
                  <li key={h.id} className="py-3 first:pt-0 last:pb-0 text-[13px] space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#737B87]">
                      <span className="font-medium text-[#202A36]">
                        {h.fromStatus || 'New'} → <StatusText status={h.toStatus} />
                      </span>
                      <span className="font-mono">{formatDateTime(h.createdAt)}</span>
                    </div>
                    {h.publicRemarks ? <p className="text-[#5B6472]">{h.publicRemarks}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* Request Mentorship Modal */}
      {requestTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#202A36]/40"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleRequestMentorship}
            className="w-full max-w-md bg-white border border-[#E7E9ED] rounded-md shadow-lg p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-[#202A36]">Request Mentorship</h2>
                <p className="text-[12.5px] text-[#5B6472]">{requestTarget.fullName} · {requestTarget.institution}</p>
              </div>
              <button type="button" onClick={() => setRequestTarget(null)} className="text-[#737B87] hover:text-[#202A36] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className={labelClass}>Link to project (optional)</label>
              <select
                value={requestProjectId}
                onChange={(e) => setRequestProjectId(e.target.value)}
                className={inputClass}
              >
                <option value="">General mentorship</option>
                {ownedProjects.map((p) => (
                  <option key={p.id} value={String(p.id)}>{p.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Message to mentor</label>
              <textarea
                rows={3}
                value={requestMessage}
                onChange={(e) => setRequestMessage(e.target.value)}
                placeholder="Briefly describe your research topic and guidance goals..."
                className={inputClass}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRequestTarget(null)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button type="submit" disabled={busy} className={primaryBtnClass}>
                Send Request
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ConfirmModal
        open={legacyCancelTarget !== null}
        title="Cancel meeting request"
        message="Cancel this legacy meeting request?"
        confirmLabel="Cancel Request"
        destructive
        busy={busy}
        onCancel={() => setLegacyCancelTarget(null)}
        onConfirm={() => void handleLegacyCancel()}
      />
    </div>
  );
}
