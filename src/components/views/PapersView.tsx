import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Upload,
  ArrowLeft,
  Download,
  Trash2,
  Send,
  FilePlus2,
  ArrowUpRight,
} from 'lucide-react';
import {
  RESEARCH_DOMAINS,
  type ResearchPaper,
  type ResearchProject,
} from '../../types/research.ts';
import { apiRequest, downloadProtectedFile } from '../../lib/api.ts';
import { formatBytes, formatDate } from '../../utils/format.ts';
import {
  ConfirmModal,
  EmptyState,
  PageHeader,
  SampleMarker,
  StatusText,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

export function PapersView({
  papers,
  projects,
  selectedPaperId,
  onSelectPaper,
  openCreate,
  onClearOpenCreate,
  onRefresh,
  notify,
  onOpenSubmission,
}: {
  papers: ResearchPaper[];
  projects: ResearchProject[];
  selectedPaperId: number | null;
  onSelectPaper: (id: number | null) => void;
  openCreate: boolean;
  onClearOpenCreate: () => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
  onOpenSubmission: (submissionId?: number | null) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [domainFilter, setDomainFilter] = useState('All');
  const [creating, setCreating] = useState(openCreate);

  useEffect(() => {
    if (openCreate) {
      setCreating(true);
      onClearOpenCreate();
    }
  }, [openCreate, onClearOpenCreate]);

  const selectedPaper = useMemo(
    () => papers.find((p) => p.id === selectedPaperId) ?? null,
    [papers, selectedPaperId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return papers
      .filter((p) => statusFilter === 'All' || p.status === statusFilter)
      .filter((p) => domainFilter === 'All' || p.domain === domainFilter)
      .filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.domain.toLowerCase().includes(q) ||
          p.keywords.toLowerCase().includes(q)
      );
  }, [papers, search, statusFilter, domainFilter]);

  if (creating) {
    return (
      <CreatePaperForm
        projects={projects}
        onCancel={() => setCreating(false)}
        onCreated={async () => {
          setCreating(false);
          await onRefresh();
        }}
        notify={notify}
      />
    );
  }

  if (selectedPaper) {
    return (
      <PaperDetailPanel
        paper={selectedPaper}
        projects={projects}
        onBack={() => onSelectPaper(null)}
        onRefresh={onRefresh}
        notify={notify}
        onOpenSubmission={onOpenSubmission}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Research Papers"
        description="Draft manuscripts, upload PDF versions, manage co-authors and citations, and submit papers for peer review."
        actions={
          <button type="button" onClick={() => setCreating(true)} className={primaryBtnClass}>
            <FilePlus2 className="w-4 h-4" />
            <span>Upload Paper</span>
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search manuscripts by title, keyword, or domain..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          aria-label="Filter by domain"
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          className={`${inputClass} sm:w-52`}
        >
          <option value="All">All domains</option>
          {RESEARCH_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select
          aria-label="Filter by paper status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClass} sm:w-48`}
        >
          <option value="All">All statuses</option>
          <option value="Draft">Draft</option>
          <option value="Submitted">Submitted</option>
          <option value="Under Peer Review">Under Peer Review</option>
          <option value="Revision Required">Revision Required</option>
          <option value="Resubmitted">Resubmitted</option>
          <option value="Published">Published</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={papers.length === 0 ? 'No research papers uploaded yet' : 'No matching research papers'}
          description="Upload a real PDF manuscript draft to store it with your account and begin tracking versions, co-authors, and peer-review submissions."
          action={
            <button type="button" onClick={() => setCreating(true)} className={primaryBtnClass}>
              Upload Paper
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7E9ED] bg-[#F8F9FA] text-[12px] font-medium text-[#5B6472]">
                  <th className="py-2.5 px-5">Manuscript Title</th>
                  <th className="py-2.5 px-4">Domain</th>
                  <th className="py-2.5 px-4">Version</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Updated</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E9ED] text-[13px]">
                {filtered.map((paper) => (
                  <tr key={paper.id} className="hover:bg-[#F8F9FA] transition-colors">
                    <td className="py-3.5 px-5 max-w-[380px]">
                      <button
                        type="button"
                        onClick={() => onSelectPaper(paper.id)}
                        className="text-left font-medium text-[#202A36] hover:text-[#334E70] cursor-pointer"
                      >
                        {paper.title}
                      </button>
                      <p className="mt-0.5 text-[12px] text-[#737B87] truncate">
                        {(paper.authors ?? []).map((a) => a.fullName).join(', ') || 'No authors listed'}
                        {paper.projectTitle ? ` · ${paper.projectTitle}` : ''}
                      </p>
                      {paper.isSample ? <SampleMarker /> : null}
                    </td>
                    <td className="py-3.5 px-4 text-[#5B6472] whitespace-nowrap">{paper.domain}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-[#5B6472] whitespace-nowrap">
                      v{paper.currentVersion}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusText status={paper.status} />
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[12px] tabular-nums text-[#737B87] whitespace-nowrap">
                      {formatDate(paper.updatedAt)}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectPaper(paper.id)}
                        className="text-[12.5px] font-medium text-[#334E70] hover:underline cursor-pointer"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function CreatePaperForm({
  projects,
  onCancel,
  onCreated,
  notify,
}: {
  projects: ResearchProject[];
  onCancel: () => void;
  onCreated: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [abstract, setAbstract] = useState('');
  const [keywords, setKeywords] = useState('');
  const [domain, setDomain] = useState<string>(RESEARCH_DOMAINS[0]);
  const [authorsText, setAuthorsText] = useState('');
  const [projectId, setProjectId] = useState('');
  const [citationsText, setCitationsText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (file && !file.name.toLowerCase().endsWith('.pdf')) {
      notify('error', 'Only PDF (.pdf) files are accepted for research papers.');
      return;
    }
    if (file && file.size > 8 * 1024 * 1024) {
      notify('error', 'PDF file exceeds the 8 MB maximum upload size.');
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('title', title.trim());
      fd.append('abstract', abstract.trim());
      fd.append('keywords', keywords.trim());
      fd.append('domain', domain);
      fd.append('authorsText', authorsText.trim());
      fd.append('citationsText', citationsText.trim());
      if (projectId) fd.append('projectId', projectId);
      if (file) fd.append('file', file);

      await apiRequest('/api/papers', { method: 'POST', body: fd });
      notify('success', 'Research paper draft uploaded.');
      await onCreated();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to upload paper.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B6472] hover:text-[#202A36] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to papers</span>
      </button>

      <PageHeader
        title="Upload Research Paper"
        description="Save a manuscript as a draft with metadata, author list, references, and PDF file."
      />

      <form onSubmit={handleSubmit} className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-5">
        <div>
          <label htmlFor="paper-title" className={labelClass}>Paper title *</label>
          <input id="paper-title" required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder="Full manuscript title" />
        </div>

        <div>
          <label htmlFor="paper-abstract" className={labelClass}>Abstract *</label>
          <textarea id="paper-abstract" required rows={4} minLength={20} value={abstract} onChange={(e) => setAbstract(e.target.value)} className={inputClass} placeholder="Provide a concise summary of objectives, methods, results, and conclusions." />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="paper-domain" className={labelClass}>Research domain *</label>
            <select id="paper-domain" value={domain} onChange={(e) => setDomain(e.target.value)} className={inputClass}>
              {RESEARCH_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="paper-proj" className={labelClass}>Associated research project</label>
            <select id="paper-proj" value={projectId} onChange={(e) => setProjectId(e.target.value)} className={inputClass}>
              <option value="">None (standalone paper)</option>
              {projects.filter((p) => !p.archived).map((p) => (
                <option key={p.id} value={String(p.id)}>{p.title}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="paper-authors" className={labelClass}>Authors (comma-separated) *</label>
            <input id="paper-authors" required value={authorsText} onChange={(e) => setAuthorsText(e.target.value)} className={inputClass} placeholder="Dr. Ananya Rao, Dr. Mei-Ling Chen" />
          </div>
          <div>
            <label htmlFor="paper-keywords" className={labelClass}>Keywords</label>
            <input id="paper-keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} className={inputClass} placeholder="privacy, healthcare, federated" />
          </div>
        </div>

        <div>
          <label htmlFor="paper-citations" className={labelClass}>References & citations</label>
          <textarea id="paper-citations" rows={3} value={citationsText} onChange={(e) => setCitationsText(e.target.value)} className={inputClass} placeholder="One citation per line" />
        </div>

        <div>
          <label htmlFor="paper-pdf" className={labelClass}>PDF Manuscript Upload (.pdf, max 8 MB)</label>
          <label className="flex items-center gap-3 px-4 py-3 border border-dashed border-[#D4D8DF] rounded-md bg-[#F8F9FA] hover:bg-[#F2F4F7] cursor-pointer">
            <Upload className="w-4 h-4 text-[#5B6472] shrink-0" />
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[#202A36] truncate">
                {file ? `${file.name} (${formatBytes(file.size)})` : 'Select a PDF document'}
              </p>
              <p className="text-[11.5px] text-[#737B87]">Validated for PDF format and size</p>
            </div>
            <input
              id="paper-pdf"
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
          </label>
        </div>

        <div className="pt-4 border-t border-[#E7E9ED] flex items-center justify-end gap-2.5">
          <button type="button" onClick={onCancel} className={secondaryBtnClass}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryBtnClass}>
            {busy ? 'Uploading…' : 'Save Paper Draft'}
          </button>
        </div>
      </form>
    </div>
  );
}

function PaperDetailPanel({
  paper,
  projects,
  onBack,
  onRefresh,
  notify,
  onOpenSubmission,
}: {
  paper: ResearchPaper;
  projects: ResearchProject[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
  onOpenSubmission: (submissionId?: number | null) => void;
}) {
  const initialAuthors = (paper.authors ?? []).map((a) => a.fullName).join(', ');
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(paper.title);
  const [domain, setDomain] = useState(paper.domain);
  const [abstract, setAbstract] = useState(paper.abstract);
  const [keywords, setKeywords] = useState(paper.keywords);
  const [authorsText, setAuthorsText] = useState(initialAuthors);
  const [citationsText, setCitationsText] = useState(paper.citationsText);
  const [projectId, setProjectId] = useState(paper.projectId ? String(paper.projectId) : '');
  const [revFile, setRevFile] = useState<File | null>(null);
  const [revNote, setRevNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setTitle(paper.title);
    setDomain(paper.domain);
    setAbstract(paper.abstract);
    setKeywords(paper.keywords);
    setAuthorsText((paper.authors ?? []).map((a) => a.fullName).join(', '));
    setCitationsText(paper.citationsText);
    setProjectId(paper.projectId ? String(paper.projectId) : '');
  }, [paper]);

  const handleCancelEdit = () => {
    setTitle(paper.title);
    setDomain(paper.domain);
    setAbstract(paper.abstract);
    setKeywords(paper.keywords);
    setAuthorsText((paper.authors ?? []).map((a) => a.fullName).join(', '));
    setCitationsText(paper.citationsText);
    setProjectId(paper.projectId ? String(paper.projectId) : '');
    setEditing(false);
  };

  const handleSaveMeta = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/papers/${paper.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          domain,
          abstract,
          keywords,
          authorsText,
          citationsText,
          projectId: projectId ? Number(projectId) : null,
        }),
      });
      setEditing(false);
      await onRefresh();
      notify('success', 'Paper metadata updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save metadata.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revFile) return;
    if (!revFile.name.toLowerCase().endsWith('.pdf')) {
      notify('error', 'Revised manuscripts must be PDF files.');
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', revFile);
      fd.append('changeNote', revNote.trim() || `Revised manuscript upload v${paper.currentVersion + 1}`);
      await apiRequest(`/api/papers/${paper.id}/versions`, { method: 'POST', body: fd });
      setRevFile(null);
      setRevNote('');
      await onRefresh();
      notify('success', 'New manuscript version uploaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to upload version.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForReview = async () => {
    setBusy(true);
    try {
      const sub = await apiRequest<{ id: number }>('/api/submissions', {
        method: 'POST',
        body: JSON.stringify({ paperId: paper.id }),
      });
      await onRefresh();
      notify('success', 'Paper submitted for editorial verification.');
      onOpenSubmission(sub.id);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to submit paper.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDraft = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/papers/${paper.id}`, { method: 'DELETE' });
      setConfirmDelete(false);
      await onRefresh();
      onBack();
      notify('success', 'Draft paper deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete draft.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B6472] hover:text-[#202A36] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to papers</span>
      </button>

      <div className="bg-white border border-[#E7E9ED] rounded-md p-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 pb-5 border-b border-[#E7E9ED]">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
              <span>{paper.domain}</span>
              <span aria-hidden="true">·</span>
              <StatusText status={paper.status} />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Version v{paper.currentVersion}</span>
              {paper.isSample ? (
                <>
                  <span aria-hidden="true">·</span>
                  <SampleMarker />
                </>
              ) : null}
            </div>
            {editing ? (
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={`${inputClass} text-[18px] font-semibold`} />
            ) : (
              <h1 className="text-[22px] font-semibold text-[#202A36] leading-snug">{paper.title}</h1>
            )}
            {editing ? (
              <div className="pt-2">
                <label className={labelClass}>Authors (comma-separated)</label>
                <input value={authorsText} onChange={(e) => setAuthorsText(e.target.value)} className={inputClass} />
              </div>
            ) : (
              <p className="text-[13px] text-[#5B6472]">
                Authors: {(paper.authors ?? []).map((a) => a.fullName).join(', ')}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {paper.status === 'Draft' ? (
              <>
                <button type="button" onClick={() => void handleSubmitForReview()} disabled={busy} className={primaryBtnClass}>
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit for Review</span>
                </button>
                <button type="button" onClick={() => setConfirmDelete(true)} disabled={busy} className={secondaryBtnClass}>
                  <Trash2 className="w-3.5 h-3.5 text-[#993838]" />
                  <span>Delete Draft</span>
                </button>
              </>
            ) : null}
            {!editing ? (
              <button type="button" onClick={() => setEditing(true)} className={secondaryBtnClass}>
                Edit Metadata
              </button>
            ) : (
              <>
                <button type="button" onClick={handleCancelEdit} className={secondaryBtnClass}>Cancel</button>
                <button type="button" onClick={() => void handleSaveMeta()} disabled={busy} className={primaryBtnClass}>Save</button>
              </>
            )}
          </div>
        </div>

        <div className="pt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-5">
            <div>
              <h2 className="text-[13.5px] font-semibold text-[#202A36] mb-1.5">Abstract</h2>
              {editing ? (
                <textarea rows={5} value={abstract} onChange={(e) => setAbstract(e.target.value)} className={inputClass} />
              ) : (
                <p className="text-[13.5px] text-[#5B6472] leading-relaxed">{paper.abstract}</p>
              )}
            </div>

            <div>
              <h2 className="text-[13.5px] font-semibold text-[#202A36] mb-1.5">References & Citations</h2>
              {editing ? (
                <textarea rows={4} value={citationsText} onChange={(e) => setCitationsText(e.target.value)} className={inputClass} />
              ) : (
                <p className="text-[13px] text-[#5B6472] whitespace-pre-line leading-relaxed">
                  {paper.citationsText || 'No citations listed.'}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-4">
            {editing ? (
              <div>
                <h2 className="text-[12.5px] font-semibold text-[#202A36] mb-1">Domain</h2>
                <select value={domain} onChange={(e) => setDomain(e.target.value)} className={inputClass}>
                  {RESEARCH_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            ) : null}
            <div>
              <h2 className="text-[12.5px] font-semibold text-[#202A36] mb-1">Keywords</h2>
              {editing ? (
                <input value={keywords} onChange={(e) => setKeywords(e.target.value)} className={inputClass} />
              ) : (
                <p className="text-[13px] text-[#5B6472]">{paper.keywords || '—'}</p>
              )}
            </div>
            <div>
              <h2 className="text-[12.5px] font-semibold text-[#202A36] mb-1">Linked Project</h2>
              {editing ? (
                <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={inputClass}>
                  <option value="">None</option>
                  {projects.map((p) => <option key={p.id} value={String(p.id)}>{p.title}</option>)}
                </select>
              ) : (
                <p className="text-[13px] text-[#5B6472]">{paper.projectTitle || 'Standalone manuscript'}</p>
              )}
            </div>

            {/* Submission Information */}
            <div className="pt-4 border-t border-[#E7E9ED] space-y-1.5">
              <h2 className="text-[12.5px] font-semibold text-[#202A36]">Submission Information</h2>
              {paper.submissionInfo ? (
                <div className="text-[12.5px] space-y-1 text-[#5B6472]">
                  <p className="font-mono text-[#202A36]">{paper.submissionInfo.submissionCode}</p>
                  <p>Status: <StatusText status={paper.submissionInfo.status} /></p>
                  <p>Reviewer: {paper.submissionInfo.assignedReviewer}</p>
                  <p className="font-mono text-[11.5px] tabular-nums text-[#737B87]">
                    Updated {formatDate(paper.submissionInfo.lastStatusUpdate)}
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenSubmission(paper.submissionInfo?.id ?? null)}
                    className="mt-1 inline-flex items-center gap-1 font-medium text-[#334E70] hover:underline cursor-pointer"
                  >
                    <span>Open submission timeline</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <p className="text-[12.5px] text-[#737B87]">
                  Not submitted for review yet. Upload your final PDF and click Submit for Review.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Version History & Upload Revision */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-4">Version History</h2>
          <ul className="divide-y divide-[#E7E9ED]">
            {(paper.versions ?? []).map((v) => (
              <li key={v.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#202A36]">
                    <span className="font-mono text-[#334E70]">v{v.versionNumber}</span> · {v.fileName}
                  </p>
                  <p className="text-[12px] text-[#5B6472] mt-0.5">{v.changeNote}</p>
                  <p className="text-[11.5px] font-mono tabular-nums text-[#737B87] mt-0.5">
                    {formatBytes(v.fileSizeBytes)} · Uploaded {formatDate(v.uploadedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void downloadProtectedFile(
                      `/api/papers/${paper.id}/versions/${v.id}/download`,
                      v.fileName
                    ).catch((err) => notify('error', err instanceof Error ? err.message : 'Download failed.'))
                  }
                  className={secondaryBtnClass}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </li>
            ))}
            {(!paper.versions || paper.versions.length === 0) ? (
              <li className="py-4 text-[13px] text-[#737B87]">No PDF file attached yet.</li>
            ) : null}
          </ul>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-1">Upload Revised Version</h2>
          <p className="text-[12.5px] text-[#737B87] mb-4">
            Add a new PDF revision (v{paper.currentVersion + 1}) without overwriting earlier files.
          </p>
          <form onSubmit={handleUploadVersion} className="space-y-3">
            <input
              type="text"
              placeholder="Summary of changes in this revision"
              value={revNote}
              onChange={(e) => setRevNote(e.target.value)}
              className={inputClass}
            />
            <label className="block px-4 py-3 border border-dashed border-[#D4D8DF] rounded-md bg-[#F8F9FA] hover:bg-[#F2F4F7] cursor-pointer text-[13px] text-[#5B6472]">
              <span className="font-medium text-[#202A36]">
                {revFile ? revFile.name : 'Select revised PDF (.pdf)'}
              </span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => setRevFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
            <button type="submit" disabled={!revFile || busy} className={`${primaryBtnClass} w-full`}>
              <Upload className="w-3.5 h-3.5" />
              <span>Upload v{paper.currentVersion + 1}</span>
            </button>
          </form>
        </section>
      </div>

      <ConfirmModal
        open={confirmDelete}
        title="Delete draft paper?"
        message={`Permanently delete "${paper.title}" and all uploaded draft versions?`}
        confirmLabel="Delete Draft"
        destructive
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleDeleteDraft()}
      />
    </div>
  );
}
