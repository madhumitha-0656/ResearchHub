import { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Send, Trash2 } from 'lucide-react';
import { SUBMISSION_STATUSES } from '../../types/research.ts';
import { apiRequest, downloadProtectedFile } from '../../lib/api.ts';
import { formatBytes, formatDate } from '../../utils/format.ts';
import {
  EmptyState,
  PageHeader,
  StatusText,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

interface SectionCommentDraft {
  section: string;
  comment: string;
  type: 'suggestion' | 'revision' | 'concern' | 'note';
}

interface ReviewerAssignmentBundle {
  assignment: {
    id: number;
    submissionId: number;
    reviewerName: string;
    assignedDate: string;
    status: string;
  };
  submission: {
    id: number;
    submissionCode: string;
    submissionDate: string;
    status: string;
    assignedReviewer: string;
    statusHistory: Array<{ status: string; date: string; note: string; actor: string }>;
  };
  paper: {
    id: number;
    title: string;
    abstract: string;
    domain: string;
    keywords: string;
    currentVersion: number;
    versions: Array<{
      id: number;
      versionNumber: number;
      fileName: string;
      fileSizeBytes: number;
      changeNote: string;
      uploadedAt: string;
    }>;
  } | null;
  feedback: Array<{
    id: number;
    feedbackDate: string;
    reviewStatus: string;
    comments: string;
    suggestions: string;
    requestedChanges: string;
    recommendation: string;
    confidentialAdminRemarks: string;
    sectionComments: Array<{
      section: string;
      comment: string;
      type: string;
      response?: string;
      respondedAt?: string;
    }>;
  }>;
}

export function ReviewerWorkspaceView({
  notify,
  onRefreshShell,
}: {
  notify: (type: 'success' | 'error', message: string) => void;
  onRefreshShell?: () => Promise<void>;
}) {
  const [bundles, setBundles] = useState<ReviewerAssignmentBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSubId, setSelectedSubId] = useState<number | null>(null);

  const [reviewStatus, setReviewStatus] = useState<string>('Revision Required');
  const [recommendation, setRecommendation] = useState<'Accept' | 'Minor Revision' | 'Major Revision' | 'Reject' | ''>('Minor Revision');
  const [revisionDeadline, setRevisionDeadline] = useState('');
  const [comments, setComments] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [requestedChanges, setRequestedChanges] = useState('');
  const [confidentialAdminRemarks, setConfidentialAdminRemarks] = useState('');
  const [sectionComments, setSectionComments] = useState<SectionCommentDraft[]>([]);
  const [busy, setBusy] = useState(false);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ReviewerAssignmentBundle[]>('/api/reviewer/assignments');
      setBundles(data);
      setSelectedSubId((prev) => prev ?? data[0]?.submission.id ?? null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load reviewer assignments.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const active = bundles.find((b) => b.submission.id === selectedSubId) ?? bundles[0] ?? null;

  const addSectionComment = () => {
    setSectionComments((prev) => [...prev, { section: '', comment: '', type: 'note' }]);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    setBusy(true);
    try {
      const validSections = sectionComments.filter((s) => s.section.trim() && s.comment.trim().length >= 2);
      await apiRequest(`/api/reviewer/submissions/${active.submission.id}/feedback`, {
        method: 'POST',
        body: JSON.stringify({
          reviewStatus,
          comments: comments.trim(),
          suggestions: suggestions.trim(),
          requestedChanges: requestedChanges.trim(),
          recommendation,
          revisionDeadline: revisionDeadline.trim(),
          confidentialAdminRemarks: confidentialAdminRemarks.trim(),
          sectionComments: validSections,
        }),
      });
      setComments('');
      setSuggestions('');
      setRequestedChanges('');
      setConfidentialAdminRemarks('');
      setRevisionDeadline('');
      setSectionComments([]);
      await loadAssignments();
      if (onRefreshShell) await onRefreshShell();
      notify('success', 'Structured review submitted and author notified.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reviewer Workspace"
        description="Evaluate only manuscripts formally assigned to you. Confidential administrator remarks are stored privately and never shown to authors."
      />

      {loading ? (
        <div className="bg-white border border-[#E7E9ED] rounded-md p-10 text-center text-[13.5px] text-[#5B6472]">
          Loading assigned submissions…
        </div>
      ) : bundles.length === 0 ? (
        <EmptyState
          title="No submissions assigned for review"
          description="Submissions assigned to your reviewer account by an administrator will appear here for formal evaluation."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
            {bundles.map((b) => {
              const selected = b.submission.id === active?.submission.id;
              return (
                <button
                  key={b.assignment.id}
                  type="button"
                  onClick={() => setSelectedSubId(b.submission.id)}
                  className={`w-full p-4 text-left space-y-1 cursor-pointer transition-colors ${
                    selected ? 'bg-[#EEF2F7]' : 'hover:bg-[#F8F9FA]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11.5px] text-[#737B87]">
                    <span className="font-mono">{b.submission.submissionCode}</span>
                    <StatusText status={b.submission.status} />
                  </div>
                  <p className="text-[14px] font-semibold text-[#202A36] line-clamp-2">
                    {b.paper?.title || 'Manuscript'}
                  </p>
                  <p className="text-[12px] text-[#5B6472]">
                    {b.paper?.domain || 'Research'} · Assigned {formatDate(b.assignment.assignedDate)}
                  </p>
                </button>
              );
            })}
          </div>

          {active ? (
            <div className="lg:col-span-8 space-y-5">
              {/* Manuscript Overview & Files */}
              <section className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                    <span className="font-mono">{active.submission.submissionCode}</span>
                    <span aria-hidden="true">·</span>
                    <StatusText status={active.submission.status} />
                    <span aria-hidden="true">·</span>
                    <span>v{active.paper?.currentVersion ?? 1}</span>
                  </div>
                  <h2 className="mt-1 text-[18px] font-semibold text-[#202A36]">
                    {active.paper?.title || 'Manuscript'}
                  </h2>
                  {active.paper?.keywords ? (
                    <p className="text-[12px] text-[#737B87] mt-1">Keywords: {active.paper.keywords}</p>
                  ) : null}
                </div>

                {active.paper?.abstract ? (
                  <p className="text-[13.5px] text-[#5B6472] leading-relaxed">{active.paper.abstract}</p>
                ) : null}

                {active.paper && active.paper.versions.length > 0 ? (
                  <div className="pt-3 border-t border-[#E7E9ED] space-y-2">
                    <h3 className="text-[12.5px] font-semibold text-[#202A36]">Manuscript Files</h3>
                    <ul className="divide-y divide-[#E7E9ED] border border-[#E7E9ED] rounded-md">
                      {active.paper.versions.map((ver) => (
                        <li key={ver.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                          <div className="min-w-0">
                            <p className="font-medium text-[#202A36] truncate">
                              v{ver.versionNumber} · {ver.fileName}
                            </p>
                            <p className="text-[11.5px] text-[#737B87]">
                              {formatBytes(ver.fileSizeBytes)} · {formatDate(ver.uploadedAt)}
                              {ver.changeNote ? ` · ${ver.changeNote}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void downloadProtectedFile(
                                `/api/reviewer/papers/${active.paper!.id}/versions/${ver.id}/download`,
                                ver.fileName
                              ).catch((err) => notify('error', err instanceof Error ? err.message : 'Download failed.'))
                            }
                            className={secondaryBtnClass}
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </section>

              {/* Review Submission Form */}
              <form onSubmit={handleSubmitReview} className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
                <h3 className="text-[15.5px] font-semibold text-[#202A36]">Submit Structured Review</h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className={labelClass}>Submission status *</label>
                    <select value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)} className={inputClass}>
                      {SUBMISSION_STATUSES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Recommendation</label>
                    <select
                      value={recommendation}
                      onChange={(e) =>
                        setRecommendation(e.target.value as typeof recommendation)
                      }
                      className={inputClass}
                    >
                      <option value="">None specified</option>
                      <option value="Accept">Accept</option>
                      <option value="Minor Revision">Minor Revision</option>
                      <option value="Major Revision">Major Revision</option>
                      <option value="Reject">Reject</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Revision deadline</label>
                    <input
                      type="date"
                      value={revisionDeadline}
                      onChange={(e) => setRevisionDeadline(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>Overall reviewer comments *</label>
                  <textarea
                    required
                    minLength={5}
                    rows={3}
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder="Provide a thorough evaluation of originality, methodology, clarity, and evidence..."
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Suggestions for improvement</label>
                    <textarea
                      rows={2}
                      value={suggestions}
                      onChange={(e) => setSuggestions(e.target.value)}
                      placeholder="Optional non-mandatory recommendations..."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Required revisions</label>
                    <textarea
                      rows={2}
                      value={requestedChanges}
                      onChange={(e) => setRequestedChanges(e.target.value)}
                      placeholder="Specific changes required before approval..."
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Section-Specific Comments */}
                <div className="space-y-2.5 pt-2 border-t border-[#E7E9ED]">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#202A36]">Section-specific comments</span>
                    <button type="button" onClick={addSectionComment} className={secondaryBtnClass}>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Comment</span>
                    </button>
                  </div>
                  {sectionComments.map((sc, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start bg-[#F8F9FA] p-3 rounded-md border border-[#E7E9ED]">
                      <input
                        value={sc.section}
                        onChange={(e) =>
                          setSectionComments((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, section: e.target.value } : row))
                          )
                        }
                        placeholder="Section (e.g., Methodology)"
                        className={`${inputClass} sm:col-span-3`}
                      />
                      <select
                        value={sc.type}
                        onChange={(e) =>
                          setSectionComments((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, type: e.target.value as SectionCommentDraft['type'] } : row
                            )
                          )
                        }
                        className={`${inputClass} sm:col-span-2`}
                      >
                        <option value="note">Note</option>
                        <option value="suggestion">Suggestion</option>
                        <option value="revision">Revision</option>
                        <option value="concern">Concern</option>
                      </select>
                      <input
                        value={sc.comment}
                        onChange={(e) =>
                          setSectionComments((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, comment: e.target.value } : row))
                          )
                        }
                        placeholder="Specific comment for this section..."
                        className={`${inputClass} sm:col-span-6`}
                      />
                      <button
                        type="button"
                        onClick={() => setSectionComments((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 text-[#737B87] hover:text-[#993838] cursor-pointer sm:col-span-1 justify-self-center"
                        aria-label="Remove section comment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div>
                  <label className={labelClass}>Confidential remarks for administrators only</label>
                  <textarea
                    rows={2}
                    value={confidentialAdminRemarks}
                    onChange={(e) => setConfidentialAdminRemarks(e.target.value)}
                    placeholder="Never displayed to the author/researcher..."
                    className={inputClass}
                  />
                </div>

                <div className="flex justify-end">
                  <button type="submit" disabled={busy} className={primaryBtnClass}>
                    <Send className="w-3.5 h-3.5" />
                    <span>{busy ? 'Submitting…' : 'Submit Review'}</span>
                  </button>
                </div>
              </form>

              {/* Prior Reviews */}
              {active.feedback.length > 0 ? (
                <section className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
                  <h3 className="text-[15px] font-semibold text-[#202A36]">Previous Review Records</h3>
                  <div className="space-y-4">
                    {active.feedback.map((fb) => (
                      <div key={fb.id} className="p-4 border border-[#E7E9ED] rounded-md bg-[#FAFBFD] space-y-2 text-[13px]">
                        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                          <span className="font-mono">{formatDate(fb.feedbackDate)}</span>
                          <span aria-hidden="true">·</span>
                          <StatusText status={fb.reviewStatus} />
                          {fb.recommendation ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#202A36]">{fb.recommendation}</span>
                            </>
                          ) : null}
                        </div>
                        <p className="text-[#202A36] leading-relaxed">{fb.comments}</p>
                        {fb.sectionComments.length > 0 ? (
                          <div className="pt-2 space-y-1.5">
                            {fb.sectionComments.map((sc, idx) => (
                              <div key={idx} className="text-[12.5px] bg-white border border-[#E7E9ED] rounded px-3 py-2">
                                <p>
                                  <span className="font-semibold text-[#202A36]">{sc.section}</span>{' '}
                                  <span className="text-[#737B87]">({sc.type}):</span> {sc.comment}
                                </p>
                                {sc.response ? (
                                  <p className="mt-1 text-[#2E6F52]">
                                    Author response ({sc.respondedAt}): {sc.response}
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        ) : null}
                        {fb.confidentialAdminRemarks ? (
                          <p className="text-[12px] text-[#8F5B14] border-t border-[#E7E9ED] pt-2">
                            Confidential admin note: {fb.confidentialAdminRemarks}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
