import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Send, CheckCircle2, Clock, Search, ArrowUpRight } from 'lucide-react';
import {
  SUBMISSION_STATUSES,
  type ResearchPaper,
  type ResearchSubmission,
} from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { formatDate } from '../../utils/format.ts';
import {
  EmptyState,
  PageHeader,
  SampleMarker,
  StatusText,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

const WORKFLOW_STEPS = [
  'Draft',
  'Submitted',
  'Under Initial Review',
  'Under Peer Review',
  'Revision Required',
  'Resubmitted',
  'Approved',
  'Published',
];

export function SubmissionsView({
  submissions,
  papers,
  selectedSubmissionId,
  onSelectSubmission,
  onOpenPaper,
  onOpenFeedback,
  onRefresh,
  notify,
}: {
  submissions: ResearchSubmission[];
  papers: ResearchPaper[];
  selectedSubmissionId: number | null;
  onSelectSubmission: (id: number | null) => void;
  onOpenPaper: (paperId: number) => void;
  onOpenFeedback: (submissionId: number) => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [draftPaperId, setDraftPaperId] = useState('');
  const [subNote, setSubNote] = useState('');
  const [resubmitNote, setResubmitNote] = useState('');
  const [busy, setBusy] = useState(false);

  const filteredSubmissions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return submissions
      .filter((s) => statusFilter === 'All' || s.status === statusFilter)
      .filter(
        (s) =>
          !q ||
          (s.paperTitle ?? '').toLowerCase().includes(q) ||
          s.submissionCode.toLowerCase().includes(q) ||
          s.assignedReviewer.toLowerCase().includes(q)
      );
  }, [submissions, search, statusFilter]);

  useEffect(() => {
    if (selectedSubmissionId === null && submissions.length > 0) {
      onSelectSubmission(submissions[0].id);
    }
  }, [selectedSubmissionId, submissions, onSelectSubmission]);

  const draftPapers = papers.filter((p) => p.status === 'Draft');
  const activeSubmission =
    filteredSubmissions.find((s) => s.id === selectedSubmissionId) ??
    submissions.find((s) => s.id === selectedSubmissionId) ??
    filteredSubmissions[0] ??
    null;

  const handleSubmitDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftPaperId) return;
    setBusy(true);
    try {
      const created = await apiRequest<ResearchSubmission>('/api/submissions', {
        method: 'POST',
        body: JSON.stringify({ paperId: Number(draftPaperId), note: subNote.trim() }),
      });
      setDraftPaperId('');
      setSubNote('');
      await onRefresh();
      onSelectSubmission(created.id);
      notify('success', 'Manuscript submitted for initial editorial verification.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to submit manuscript.');
    } finally {
      setBusy(false);
    }
  };

  const handleResubmit = async (submissionId: number) => {
    setBusy(true);
    try {
      await apiRequest(`/api/submissions/${submissionId}/resubmit`, {
        method: 'POST',
        body: JSON.stringify({ note: resubmitNote.trim() }),
      });
      setResubmitNote('');
      await onRefresh();
      notify('success', 'Revised manuscript resubmitted for reviewer re-evaluation.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to resubmit manuscript.');
    } finally {
      setBusy(false);
    }
  };

  const linkedPaper = activeSubmission
    ? papers.find((p) => p.id === activeSubmission.paperId) ?? null
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Submissions"
        description="Track every manuscript through editorial verification, peer review, revision cycles, and publication."
      />

      {/* Explicit RBAC rule banner */}
      <div className="flex items-start gap-3 px-4 py-3 bg-[#EEF2F7] border border-[#D4D8DF] rounded-md text-[13px] text-[#202A36]">
        <ShieldCheck className="w-4 h-4 text-[#334E70] mt-0.5 shrink-0" />
        <p className="leading-relaxed">
          <span className="font-semibold">Role-based workflow enforced:</span> Researchers can submit draft papers and resubmit revisions when requested. Verification, approval, rejection, and publication decisions are controlled exclusively by editorial and reviewer workflows.
        </p>
      </div>

      {/* Submit a draft paper */}
      {draftPapers.length > 0 ? (
        <form
          onSubmit={handleSubmitDraft}
          className="bg-white border border-[#E7E9ED] rounded-md p-5 flex flex-col lg:flex-row lg:items-end gap-3"
        >
          <div className="flex-1">
            <label htmlFor="sub-paper" className="block text-[12px] font-medium text-[#202A36] mb-1.5">
              Submit a prepared draft paper
            </label>
            <select
              id="sub-paper"
              value={draftPaperId}
              onChange={(e) => setDraftPaperId(e.target.value)}
              className={inputClass}
              required
            >
              <option value="">Select a draft manuscript...</option>
              {draftPapers.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.title} (v{p.currentVersion})
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label htmlFor="sub-note" className="block text-[12px] font-medium text-[#202A36] mb-1.5">
              Cover note (optional)
            </label>
            <input
              id="sub-note"
              type="text"
              value={subNote}
              onChange={(e) => setSubNote(e.target.value)}
              placeholder="Note for the editorial office"
              className={inputClass}
            />
          </div>
          <button type="submit" disabled={!draftPaperId || busy} className={primaryBtnClass}>
            <Send className="w-3.5 h-3.5" />
            <span>Submit Paper</span>
          </button>
        </form>
      ) : null}

      {submissions.length === 0 ? (
        <EmptyState
          title="No submissions tracked yet"
          description="Prepare a draft in Research Papers and submit it to begin peer-review tracking."
        />
      ) : (
        <div className="space-y-4">
          {/* Search & Status Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by paper title, submission ID, or reviewer..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filter submissions by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`${inputClass} sm:w-56`}
            >
              <option value="All">All statuses</option>
              {SUBMISSION_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Submissions table */}
            <div className="lg:col-span-7 bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
              {filteredSubmissions.length === 0 ? (
                <div className="p-8 text-center text-[13px] text-[#737B87]">
                  No submissions match your search or status filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E7E9ED] bg-[#F8F9FA] text-[12px] font-medium text-[#5B6472]">
                        <th className="py-2.5 px-4">Paper & ID</th>
                        <th className="py-2.5 px-4">Submitted</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4">Reviewer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E9ED] text-[13px]">
                      {filteredSubmissions.map((sub) => {
                        const isSelected = activeSubmission?.id === sub.id;
                        return (
                          <tr
                            key={sub.id}
                            onClick={() => onSelectSubmission(sub.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-[#EEF2F7]' : 'hover:bg-[#F8F9FA]'
                            }`}
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-medium text-[#202A36] line-clamp-2">
                                {sub.paperTitle}
                              </div>
                              <div className="mt-0.5 text-[11.5px] font-mono text-[#737B87] tabular-nums">
                                {sub.submissionCode}
                              </div>
                              {sub.isSample ? <SampleMarker /> : null}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-[12px] tabular-nums text-[#5B6472] whitespace-nowrap">
                              {formatDate(sub.submissionDate)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusText status={sub.status} />
                            </td>
                            <td className="py-3.5 px-4 text-[#5B6472] whitespace-nowrap text-[12.5px]">
                              {sub.assignedReviewer}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Submission Detail & Timeline */}
            {activeSubmission ? (
              <section className="lg:col-span-5 bg-white border border-[#E7E9ED] rounded-md p-5 space-y-5">
                <div className="pb-4 border-b border-[#E7E9ED]">
                  <p className="font-mono text-[12px] text-[#737B87]">
                    {activeSubmission.submissionCode} · Updated {formatDate(activeSubmission.lastStatusUpdate)}
                  </p>
                  <h2 className="mt-1 text-[16px] font-semibold text-[#202A36] leading-snug">
                    {activeSubmission.paperTitle}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
                    <StatusText status={activeSubmission.status} />
                    <span aria-hidden="true" className="text-[#D4D8DF]">·</span>
                    <span className="text-[#5B6472]">Reviewer: {activeSubmission.assignedReviewer}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-4 text-[12.5px]">
                    <button
                      type="button"
                      onClick={() => onOpenPaper(activeSubmission.paperId)}
                      className="inline-flex items-center gap-1 font-medium text-[#334E70] hover:underline cursor-pointer"
                    >
                      <span>View paper{linkedPaper ? ` (v${linkedPaper.currentVersion})` : ''}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFeedback(activeSubmission.id)}
                      className="inline-flex items-center gap-1 font-medium text-[#334E70] hover:underline cursor-pointer"
                    >
                      <span>View feedback</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-1">Required Action</h3>
                  <p className="text-[13px] text-[#5B6472]">{activeSubmission.requiredAction}</p>
                </div>

                {/* Resubmit block strictly gated to Revision Required */}
                {activeSubmission.status === 'Revision Required' ? (
                  <div className="p-4 bg-[#FBF5E9] border border-[#E9D7B3] rounded-md space-y-2.5">
                    <p className="text-[12.5px] font-semibold text-[#8F5B14]">
                      Revision ready for resubmission?
                    </p>
                    <p className="text-[12px] text-[#6B4B19] leading-relaxed">
                      Make sure your revised PDF is uploaded in{' '}
                      <button
                        type="button"
                        onClick={() => onOpenPaper(activeSubmission.paperId)}
                        className="underline font-medium cursor-pointer"
                      >
                        Research Papers
                      </button>{' '}
                      (currently v{linkedPaper?.currentVersion ?? 1}) before resubmitting.
                    </p>
                    <input
                      type="text"
                      value={resubmitNote}
                      onChange={(e) => setResubmitNote(e.target.value)}
                      placeholder="Summary of revisions made..."
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResubmit(activeSubmission.id)}
                      className={secondaryBtnClass}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Resubmit Revised Manuscript</span>
                    </button>
                  </div>
                ) : null}

                {/* Progress Steps */}
                <div>
                  <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-3">Submission Workflow</h3>
                  <div className="grid grid-cols-2 gap-2 text-[12px]">
                    {WORKFLOW_STEPS.map((step) => {
                      const currentIdx = WORKFLOW_STEPS.indexOf(activeSubmission.status);
                      const stepIdx = WORKFLOW_STEPS.indexOf(step);
                      const reached = currentIdx >= stepIdx && currentIdx !== -1;
                      return (
                        <div key={step} className="flex items-center gap-1.5">
                          {reached ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#334E70] shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-[#B4BAC4] shrink-0" />
                          )}
                          <span className={reached ? 'text-[#202A36] font-medium' : 'text-[#8E96A2]'}>
                            {step}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Chronological History */}
                <div className="pt-4 border-t border-[#E7E9ED]">
                  <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-3">Submission History</h3>
                  <ol className="space-y-3">
                    {activeSubmission.statusHistory.map((entry, idx) => (
                      <li key={idx} className="text-[12.5px]">
                        <div className="flex items-baseline justify-between gap-2">
                          <StatusText status={entry.status} />
                          <span className="font-mono text-[11.5px] tabular-nums text-[#737B87]">
                            {formatDate(entry.date)}
                          </span>
                        </div>
                        <p className="text-[#5B6472] mt-0.5">{entry.note}</p>
                        <p className="text-[11px] text-[#737B87]">{entry.actor}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
