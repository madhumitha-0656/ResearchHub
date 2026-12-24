import { useEffect, useState } from 'react';
import { Upload, CheckCircle2, ArrowUpRight, Pencil, Lock } from 'lucide-react';
import type { ReviewerFeedbackItem } from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { formatDate } from '../../utils/format.ts';
import {
  EmptyState,
  PageHeader,
  SampleMarker,
  StatusText,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

export function FeedbackView({
  feedback,
  focusSubmissionId,
  onClearFocus,
  onOpenPaper,
  onOpenSubmission,
  onRefresh,
  notify,
}: {
  feedback: ReviewerFeedbackItem[];
  focusSubmissionId?: number | null;
  onClearFocus?: () => void;
  onOpenPaper: (paperId: number) => void;
  onOpenSubmission: (submissionId: number) => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [draftResponses, setDraftResponses] = useState<Record<number, string>>({});
  const [sectionDrafts, setSectionDrafts] = useState<Record<string, string>>({});
  const [editingIds, setEditingIds] = useState<Record<number, boolean>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savingSectionKey, setSavingSectionKey] = useState<string | null>(null);

  useEffect(() => {
    if (focusSubmissionId) {
      const target = feedback.find((f) => f.submissionId === focusSubmissionId);
      if (target) {
        const el = document.getElementById(`feedback-card-${target.id}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [focusSubmissionId, feedback]);

  const handleSubmitResponse = async (id: number) => {
    const text = (draftResponses[id] ?? '').trim();
    if (text.length < 5) {
      notify('error', 'Please enter a response of at least 5 characters.');
      return;
    }
    setSavingId(id);
    try {
      await apiRequest(`/api/feedback/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ response: text }),
      });
      await onRefresh();
      setEditingIds((prev) => ({ ...prev, [id]: false }));
      setDraftResponses((prev) => ({ ...prev, [id]: '' }));
      notify('success', 'Response recorded for reviewer thread.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save response.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSectionResponse = async (feedbackId: number, index: number) => {
    const key = `${feedbackId}:${index}`;
    const text = (sectionDrafts[key] ?? '').trim();
    if (text.length < 2) {
      notify('error', 'Please enter a response to this section comment.');
      return;
    }
    setSavingSectionKey(key);
    try {
      await apiRequest(`/api/feedback/${feedbackId}/section-response`, {
        method: 'POST',
        body: JSON.stringify({ index, response: text }),
      });
      setSectionDrafts((prev) => ({ ...prev, [key]: '' }));
      await onRefresh();
      notify('success', 'Section comment response saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save section response.');
    } finally {
      setSavingSectionKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reviewer Feedback"
        description="Read peer review evaluations, track requested revisions and deadlines, and record formal author responses."
      />

      {focusSubmissionId && onClearFocus ? (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#EEF2F7] border border-[#D4D8DF] rounded-md text-[13px] text-[#202A36]">
          <span>Showing feedback thread highlighted from your submission selection.</span>
          <button
            type="button"
            onClick={onClearFocus}
            className="text-[12.5px] font-medium text-[#334E70] hover:underline cursor-pointer whitespace-nowrap"
          >
            Clear highlight
          </button>
        </div>
      ) : null}

      {feedback.length === 0 ? (
        <EmptyState
          title="No reviewer feedback received yet"
          description="Feedback reports and requested revisions from assigned peer reviewers will appear here once submitted."
        />
      ) : (
        <div className="space-y-5">
          {feedback.map((item) => {
            const isHighlighted = Boolean(focusSubmissionId && item.submissionId === focusSubmissionId);
            const isEditingResponse = Boolean(editingIds[item.id]);
            const showEditor = (!item.researcherResponse || isEditingResponse) && !item.isResolved;

            return (
              <article
                id={`feedback-card-${item.id}`}
                key={item.id}
                className={`bg-white border rounded-md overflow-hidden transition-colors ${
                  isHighlighted ? 'border-[#334E70]' : 'border-[#E7E9ED]'
                }`}
              >
                <div className="px-6 py-4 border-b border-[#E7E9ED] flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                      {item.submissionCode ? <span className="font-mono">{item.submissionCode}</span> : null}
                      {item.submissionStatus ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <StatusText status={item.submissionStatus} />
                        </>
                      ) : null}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">v{item.paperVersion ?? 1}</span>
                      <span aria-hidden="true">·</span>
                      <StatusText status={item.reviewStatus} />
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Reviewed {formatDate(item.feedbackDate)}</span>
                      {item.isSample ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <SampleMarker />
                        </>
                      ) : null}
                    </div>
                    <h2 className="mt-1 text-[17px] font-semibold text-[#202A36]">{item.paperTitle}</h2>
                    <p className="text-[12.5px] text-[#5B6472] mt-0.5">
                      Reviewer: <span className="font-medium text-[#202A36]">{item.reviewerName}</span>
                      {item.reviewerAffiliation ? ` · ${item.reviewerAffiliation}` : ''}
                      {item.recommendation ? (
                        <>
                          {' · '}Recommendation:{' '}
                          <span className="font-medium text-[#334E70]">{item.recommendation}</span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  {item.revisionDeadline ? (
                    <div className="shrink-0 sm:text-right">
                      <p className="text-[11.5px] text-[#737B87]">Revision Deadline</p>
                      <p className="text-[13px] font-mono tabular-nums font-medium text-[#8F5B14]">
                        {formatDate(item.revisionDeadline)}
                      </p>
                    </div>
                  ) : null}
                </div>

                <div className="p-6 space-y-5">
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-1.5">Reviewer Comments</h3>
                    <p className="text-[13.5px] text-[#5B6472] leading-relaxed">{item.comments}</p>
                  </div>

                  {item.suggestions ? (
                    <div className="p-4 bg-[#EEF2F7] border border-[#D4D8DF] rounded-md">
                      <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-1.5">Suggestions</h3>
                      <p className="text-[13px] text-[#202A36] whitespace-pre-line leading-relaxed">
                        {item.suggestions}
                      </p>
                    </div>
                  ) : null}

                  {item.requestedChanges ? (
                    <div className="p-4 bg-[#F8F9FA] border border-[#E7E9ED] rounded-md">
                      <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-1.5">Requested Changes</h3>
                      <p className="text-[13px] text-[#202A36] whitespace-pre-line leading-relaxed">
                        {item.requestedChanges}
                      </p>
                    </div>
                  ) : null}

                  {item.sectionComments && item.sectionComments.length > 0 ? (
                    <div className="space-y-2.5">
                      <h3 className="text-[12.5px] font-semibold text-[#202A36]">Section-Specific Comments</h3>
                      {item.sectionComments.map((sc, idx) => {
                        const key = `${item.id}:${idx}`;
                        return (
                          <div key={idx} className="p-4 bg-[#FAFBFD] border border-[#E7E9ED] rounded-md space-y-2 text-[13px]">
                            <div className="flex flex-wrap items-center gap-2 text-[12px]">
                              <span className="font-semibold text-[#202A36]">{sc.section}</span>
                              <span className="text-[#737B87]">({sc.type})</span>
                            </div>
                            <p className="text-[#5B6472] leading-relaxed">{sc.comment}</p>
                            {sc.response ? (
                              <p className="text-[#2E6F52] bg-[#EEF6F2] border border-[#C6DFD2] rounded px-3 py-2 text-[12.5px]">
                                Author response ({sc.respondedAt || 'recorded'}): {sc.response}
                              </p>
                            ) : !item.isResolved ? (
                              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                                <input
                                  value={sectionDrafts[key] ?? ''}
                                  onChange={(e) => setSectionDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                                  placeholder="Respond to this section comment..."
                                  className={inputClass}
                                />
                                <button
                                  type="button"
                                  disabled={savingSectionKey === key}
                                  onClick={() => void handleSectionResponse(item.id, idx)}
                                  className={secondaryBtnClass}
                                >
                                  {savingSectionKey === key ? 'Saving…' : 'Respond'}
                                </button>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Direct navigation links always visible */}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenPaper(item.paperId)}
                      className={secondaryBtnClass}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{item.isResolved ? 'Open Paper' : 'Upload Revised Paper'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSubmission(item.submissionId)}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-[#334E70] hover:underline cursor-pointer"
                    >
                      <span>View Submission</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Researcher response area */}
                  <div className="pt-4 border-t border-[#E7E9ED]">
                    {item.researcherResponse && !isEditingResponse ? (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#2E6F52]">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Author Response Submitted</span>
                          </span>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[11.5px] text-[#737B87] tabular-nums">
                              {formatDate(item.respondedAt)}
                            </span>
                            {item.isResolved ? (
                              <span className="inline-flex items-center gap-1 text-[12px] text-[#737B87]">
                                <Lock className="w-3 h-3" />
                                <span>Resolved &amp; locked</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setDraftResponses((prev) => ({
                                    ...prev,
                                    [item.id]: item.researcherResponse,
                                  }));
                                  setEditingIds((prev) => ({ ...prev, [item.id]: true }));
                                }}
                                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#334E70] hover:underline cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit response</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-[13.5px] text-[#202A36] leading-relaxed bg-[#EEF6F2] border border-[#C6DFD2] rounded-md p-4">
                          {item.researcherResponse}
                        </p>
                      </div>
                    ) : showEditor ? (
                      <div className="space-y-3">
                        <label htmlFor={`resp-${item.id}`} className={labelClass}>
                          {item.researcherResponse ? 'Update Author Response' : 'Author Response'}
                        </label>
                        <textarea
                          id={`resp-${item.id}`}
                          rows={3}
                          value={draftResponses[item.id] ?? ''}
                          onChange={(e) =>
                            setDraftResponses((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="Summarize how each requested methodological or editorial revision has been addressed..."
                          className={inputClass}
                        />
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {item.researcherResponse ? (
                            <button
                              type="button"
                              onClick={() => setEditingIds((prev) => ({ ...prev, [item.id]: false }))}
                              className={secondaryBtnClass}
                            >
                              Cancel
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={savingId === item.id}
                            onClick={() => void handleSubmitResponse(item.id)}
                            className={primaryBtnClass}
                          >
                            {savingId === item.id
                              ? 'Saving…'
                              : item.researcherResponse
                              ? 'Save Updated Response'
                              : 'Submit Response'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="inline-flex items-center gap-1.5 text-[12.5px] text-[#737B87]">
                        <Lock className="w-3.5 h-3.5" />
                        <span>This feedback thread is resolved and locked for archival integrity.</span>
                      </p>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
