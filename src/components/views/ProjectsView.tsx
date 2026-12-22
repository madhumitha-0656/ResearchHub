import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  ArrowLeft,
  Archive,
  Download,
  CheckSquare,
  Square,
  UserPlus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  PROJECT_STATUSES,
  RESEARCH_DOMAINS,
  type DatasetItem,
  type ResearchPaper,
  type ResearchProject,
} from '../../types/research.ts';
import { apiRequest, downloadProtectedFile } from '../../lib/api.ts';
import { formatBytes, formatDate, formatDateTime } from '../../utils/format.ts';
import {
  Avatar,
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

export function ProjectsView({
  projects,
  papers,
  datasets,
  currentUserId,
  selectedProjectId,
  onSelectProject,
  onOpenPaper,
  onOpenDataset,
  onCreateNew,
  onRefresh,
  notify,
}: {
  projects: ResearchProject[];
  papers: ResearchPaper[];
  datasets: DatasetItem[];
  currentUserId?: number | null;
  selectedProjectId: number | null;
  onSelectProject: (id: number | null) => void;
  onOpenPaper: (paperId: number) => void;
  onOpenDataset: (datasetId: number) => void;
  onCreateNew: () => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'progress' | 'endDate'>('updated');
  const [showArchived, setShowArchived] = useState(false);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => (showArchived ? p.archived : !p.archived))
      .filter((p) => domainFilter === 'All' || p.domain === domainFilter)
      .filter((p) => statusFilter === 'All' || p.status === statusFilter)
      .filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.leaderName.toLowerCase().includes(q) ||
          p.domain.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'progress') return b.progress - a.progress;
        if (sortBy === 'endDate') return a.expectedEndDate.localeCompare(b.expectedEndDate);
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [projects, search, domainFilter, statusFilter, sortBy, showArchived]);

  if (selectedProject) {
    return (
      <ProjectDetailPanel
        project={selectedProject}
        currentUserId={currentUserId ?? null}
        relatedPapers={papers.filter((p) => p.projectId === selectedProject.id)}
        relatedDatasets={datasets.filter((d) => d.projectId === selectedProject.id)}
        onBack={() => onSelectProject(null)}
        onOpenPaper={onOpenPaper}
        onOpenDataset={onOpenDataset}
        onRefresh={onRefresh}
        notify={notify}
      />
    );
  }

  const handleArchiveToggle = async (project: ResearchProject) => {
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          archived: !project.archived,
          status: !project.archived ? 'Archived' : 'Active',
        }),
      });
      await onRefresh();
      notify('success', project.archived ? 'Project restored to active list.' : 'Project archived.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update project.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Research Projects"
        description="Manage active investigations, milestones, methodology notes, and assigned research teams."
        actions={
          <button type="button" onClick={onCreateNew} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>Create New Research</span>
          </button>
        }
      />

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by title, leader, or domain..."
            className={`${inputClass} pl-9`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by domain"
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className={`${inputClass} w-auto`}
          >
            <option value="All">All domains</option>
            {RESEARCH_DOMAINS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`${inputClass} w-auto`}
          >
            <option value="All">All statuses</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            aria-label="Sort projects"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className={`${inputClass} w-auto`}
          >
            <option value="updated">Recently updated</option>
            <option value="title">Title (A–Z)</option>
            <option value="progress">Highest progress</option>
            <option value="endDate">Completion date</option>
          </select>

          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={secondaryBtnClass}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{showArchived ? 'Show active' : 'Archived'}</span>
          </button>
        </div>
      </div>

      {/* Tables — separating real user projects from the demonstration project */}
      {filtered.length === 0 ? (
        <EmptyState
          title={showArchived ? 'No archived projects' : 'No matching research projects'}
          description={
            showArchived
              ? 'Projects you archive will appear here for reference.'
              : 'Adjust your search filters or create a new research project to start tracking progress.'
          }
          action={
            !showArchived ? (
              <button type="button" onClick={onCreateNew} className={primaryBtnClass}>
                Create New Research
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {[
            {
              key: 'user',
              heading: 'Your Research Projects',
              subtitle: 'Projects created under your authenticated account',
              items: filtered.filter((p) => !p.isSample && p.accessRole !== 'member'),
              emptyText: 'No user-created research projects yet. Click Create New Research to begin.',
            },
            {
              key: 'shared',
              heading: 'Shared With You',
              subtitle: 'Collaborative projects where you joined as an accepted team member',
              items: filtered.filter((p) => p.accessRole === 'member'),
              emptyText: '',
            },
            {
              key: 'demo',
              heading: 'Demonstration Project',
              subtitle: 'One clearly labeled example project illustrating the workflow — separate from your real records',
              items: filtered.filter((p) => p.isSample && p.accessRole !== 'member'),
              emptyText: '',
            },
          ]
            .filter((section) => section.key === 'user' || section.items.length > 0)
            .map((section) => (
              <section key={section.key} className="space-y-2.5">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#202A36]">
                    {section.heading} ({section.items.length})
                  </h2>
                  <p className="text-[12.5px] text-[#737B87]">{section.subtitle}</p>
                </div>

                {section.items.length === 0 ? (
                  <div className="bg-white border border-[#E7E9ED] rounded-md px-5 py-7 text-center text-[13px] text-[#737B87]">
                    {section.emptyText}
                  </div>
                ) : (
                  <div className="bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E7E9ED] bg-[#F8F9FA] text-[12px] font-medium text-[#5B6472]">
                            <th className="py-2.5 px-5">Project</th>
                            <th className="py-2.5 px-4">Domain</th>
                            <th className="py-2.5 px-4">Lead & Team</th>
                            <th className="py-2.5 px-4">Timeline</th>
                            <th className="py-2.5 px-4 w-36">Progress</th>
                            <th className="py-2.5 px-4">Status</th>
                            <th className="py-2.5 px-5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E9ED] text-[13px]">
                          {section.items.map((proj) => (
                            <tr key={proj.id} className="hover:bg-[#F8F9FA] transition-colors">
                              <td className="py-3.5 px-5 max-w-[320px]">
                                <button
                                  type="button"
                                  onClick={() => onSelectProject(proj.id)}
                                  className="text-left font-medium text-[#202A36] hover:text-[#334E70] cursor-pointer"
                                >
                                  {proj.title}
                                </button>
                                <p className="mt-0.5 text-[12px] text-[#737B87] line-clamp-1">
                                  {proj.description}
                                </p>
                                {proj.isSample ? <SampleMarker /> : null}
                              </td>
                              <td className="py-3.5 px-4 text-[#5B6472] whitespace-nowrap">{proj.domain}</td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <div className="text-[#202A36]">{proj.leaderName}</div>
                                <div className="text-[12px] text-[#737B87] tabular-nums">
                                  {proj.memberCount ?? proj.members?.length ?? 1} members
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-[12px] font-mono tabular-nums text-[#5B6472] whitespace-nowrap">
                                <div>{proj.startDate}</div>
                                <div className="text-[#737B87]">to {proj.expectedEndDate}</div>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-[#ECEEF2] rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-[#334E70] rounded-full"
                                      style={{ width: `${proj.progress}%` }}
                                    />
                                  </div>
                                  <span className="text-[12px] font-mono tabular-nums text-[#5B6472] w-8 text-right">
                                    {proj.progress}%
                                  </span>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <StatusText status={proj.status} />
                              </td>
                              <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-3 text-[12.5px]">
                                  <button
                                    type="button"
                                    onClick={() => onSelectProject(proj.id)}
                                    className="font-medium text-[#334E70] hover:underline cursor-pointer"
                                  >
                                    Details
                                  </button>
                                  {proj.accessRole !== 'member' ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleArchiveToggle(proj)}
                                      className="text-[#737B87] hover:text-[#202A36] cursor-pointer"
                                    >
                                      {proj.archived ? 'Restore' : 'Archive'}
                                    </button>
                                  ) : (
                                    <span className="text-[11.5px] text-[#737B87]">Member</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            ))}
        </div>
      )}
    </div>
  );
}

function ProjectDetailPanel({
  project,
  currentUserId,
  relatedPapers,
  relatedDatasets,
  onBack,
  onOpenPaper,
  onOpenDataset,
  onRefresh,
  notify,
}: {
  project: ResearchProject;
  currentUserId: number | null;
  relatedPapers: ResearchPaper[];
  relatedDatasets: DatasetItem[];
  onBack: () => void;
  onOpenPaper: (paperId: number) => void;
  onOpenDataset: (datasetId: number) => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const isOwner = project.accessRole !== 'member';
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(project.title);
  const [domain, setDomain] = useState(project.domain);
  const [progress, setProgress] = useState(project.progress);
  const [status, setStatus] = useState(project.status);
  const [description, setDescription] = useState(project.description);
  const [objectives, setObjectives] = useState(project.objectives);
  const [methodology, setMethodology] = useState(project.methodology);
  const [startDate, setStartDate] = useState(project.startDate);
  const [expectedEndDate, setExpectedEndDate] = useState(project.expectedEndDate);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [msTitle, setMsTitle] = useState('');
  const [msDueDate, setMsDueDate] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState('Research Associate');
  const [memberResp, setMemberResp] = useState('');
  const [editingMemberId, setEditingMemberId] = useState<number | null>(null);
  const [contributionDraft, setContributionDraft] = useState('');

  useEffect(() => {
    setTitle(project.title);
    setDomain(project.domain);
    setProgress(project.progress);
    setStatus(project.status);
    setDescription(project.description);
    setObjectives(project.objectives);
    setMethodology(project.methodology);
    setStartDate(project.startDate);
    setExpectedEndDate(project.expectedEndDate);
  }, [project]);

  const handleCancelEdit = () => {
    setTitle(project.title);
    setDomain(project.domain);
    setProgress(project.progress);
    setStatus(project.status);
    setDescription(project.description);
    setObjectives(project.objectives);
    setMethodology(project.methodology);
    setStartDate(project.startDate);
    setExpectedEndDate(project.expectedEndDate);
    setEditing(false);
  };

  const handleSaveChanges = async () => {
    if (expectedEndDate < startDate) {
      notify('error', 'Expected completion date must be on or after the start date.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          domain,
          progress,
          status,
          description,
          objectives,
          methodology,
          startDate,
          expectedEndDate,
        }),
      });
      await onRefresh();
      setEditing(false);
      notify('success', 'Project details updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save project changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProject = async () => {
    setSaving(true);
    try {
      await apiRequest(`/api/projects/${project.id}`, { method: 'DELETE' });
      setConfirmDelete(false);
      await onRefresh();
      onBack();
      notify('success', 'Project permanently deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete project.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadDoc = async (file: File | null) => {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('supportingDoc', file);
      await apiRequest(`/api/projects/${project.id}/document`, { method: 'POST', body: fd });
      await onRefresh();
      notify('success', 'Supporting document updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to upload supporting document.');
    }
  };

  const handleToggleMilestone = async (milestoneId: number, completed: boolean) => {
    try {
      await apiRequest(`/api/projects/${project.id}/milestones/${milestoneId}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      });
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update milestone.');
    }
  };

  const handleDeleteMilestone = async (milestoneId: number) => {
    try {
      await apiRequest(`/api/projects/${project.id}/milestones/${milestoneId}`, {
        method: 'DELETE',
      });
      await onRefresh();
      notify('success', 'Milestone removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to remove milestone.');
    }
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim() || !msDueDate) return;
    try {
      await apiRequest(`/api/projects/${project.id}/milestones`, {
        method: 'POST',
        body: JSON.stringify({ title: msTitle.trim(), dueDate: msDueDate }),
      });
      setMsTitle('');
      setMsDueDate('');
      await onRefresh();
      notify('success', 'Milestone added.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add milestone.');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) return;
    try {
      await apiRequest(`/api/projects/${project.id}/members`, {
        method: 'POST',
        body: JSON.stringify({
          fullName: memberName.trim(),
          role: memberRole.trim(),
          responsibility: memberResp.trim(),
        }),
      });
      setMemberName('');
      setMemberResp('');
      await onRefresh();
      notify('success', 'Team member added to project.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add team member.');
    }
  };

  const handleDeleteMember = async (memberId: number) => {
    try {
      await apiRequest(`/api/projects/${project.id}/members/${memberId}`, {
        method: 'DELETE',
      });
      await onRefresh();
      notify('success', 'Team member removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to remove team member.');
    }
  };

  const handleSaveContribution = async (memberId: number) => {
    try {
      await apiRequest(`/api/projects/${project.id}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ contributionNote: contributionDraft.trim() }),
      });
      setEditingMemberId(null);
      setContributionDraft('');
      await onRefresh();
      notify('success', 'Contribution note updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update contribution note.');
    }
  };

  const handleDownloadDoc = async () => {
    try {
      await downloadProtectedFile(
        `/api/projects/${project.id}/document`,
        project.supportingDocName || 'supporting-document.pdf'
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to download document.');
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
        <span>Back to projects</span>
      </button>

      <div className="bg-white border border-[#E7E9ED] rounded-md p-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 pb-5 border-b border-[#E7E9ED]">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
              <span>{project.domain}</span>
              <span aria-hidden="true">·</span>
              <StatusText status={project.status} />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {project.startDate} to {project.expectedEndDate}
              </span>
              {project.isSample ? (
                <>
                  <span aria-hidden="true">·</span>
                  <SampleMarker />
                </>
              ) : null}
            </div>
            {editing ? (
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={`${inputClass} text-[18px] font-semibold`} />
            ) : (
              <h1 className="text-[22px] font-semibold text-[#202A36] leading-snug">
                {project.title}
              </h1>
            )}
            <p className="text-[13px] text-[#5B6472]">
              Project Lead: {project.leaderName}
              {!isOwner ? (
                <span className="ml-2 text-[#4B8B83] font-medium">
                  · Shared project (Owner: {project.ownerName || project.leaderName})
                </span>
              ) : null}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {project.supportingDocName ? (
              <button type="button" onClick={() => void handleDownloadDoc()} className={secondaryBtnClass}>
                <Download className="w-3.5 h-3.5" />
                <span>Document ({formatBytes(project.supportingDocSize)})</span>
              </button>
            ) : null}
            {isOwner ? (
              <>
                <label className={`${secondaryBtnClass} cursor-pointer`}>
                  <Upload className="w-3.5 h-3.5" />
                  <span>{project.supportingDocName ? 'Replace File' : 'Upload File'}</span>
                  <input
                    type="file"
                    accept=".pdf,.csv,.json,.txt,.docx"
                    onChange={(e) => void handleUploadDoc(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
                {!editing ? (
                  <>
                    <button type="button" onClick={() => setEditing(true)} className={primaryBtnClass}>
                      Edit project
                    </button>
                    {(project.status === 'Draft' || project.archived) ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className={secondaryBtnClass}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#993838]" />
                        <span>Delete</span>
                      </button>
                    ) : null}
                  </>
                ) : (
                  <>
                    <button type="button" onClick={handleCancelEdit} className={secondaryBtnClass}>
                      Cancel
                    </button>
                    <button type="button" onClick={() => void handleSaveChanges()} disabled={saving} className={primaryBtnClass}>
                      {saving ? 'Saving…' : 'Save changes'}
                    </button>
                  </>
                )}
              </>
            ) : null}
          </div>
        </div>

        {/* Progress Tracker */}
        <div className="py-5 border-b border-[#E7E9ED]">
          <div className="flex items-center justify-between text-[13px] mb-2">
            <span className="font-medium text-[#202A36]">Overall Progress</span>
            <span className="font-mono tabular-nums font-semibold text-[#334E70]">{progress}%</span>
          </div>
          {editing ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-2">
              <div>
                <label className={labelClass}>Completion ({progress}%)</label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={progress}
                  onChange={(e) => setProgress(Number(e.target.value))}
                  className="w-full accent-[#334E70]"
                />
              </div>
              <div>
                <label className={labelClass}>Status</label>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}>
                  {PROJECT_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Domain</label>
                <select value={domain} onChange={(e) => setDomain(e.target.value)} className={inputClass}>
                  {RESEARCH_DOMAINS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelClass}>Start</label>
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Target</label>
                  <input type="date" value={expectedEndDate} onChange={(e) => setExpectedEndDate(e.target.value)} className={inputClass} />
                </div>
              </div>
            </div>
          ) : (
            <div className="h-2 bg-[#ECEEF2] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#334E70] rounded-full transition-all"
                style={{ width: `${project.progress}%` }}
              />
            </div>
          )}
        </div>

        {/* Overview, Objectives, Methodology */}
        <div className="pt-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div>
            <h2 className="text-[13.5px] font-semibold text-[#202A36] mb-2">Overview</h2>
            {editing ? (
              <textarea
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
              />
            ) : (
              <p className="text-[13.5px] text-[#5B6472] leading-relaxed whitespace-pre-line">
                {project.description}
              </p>
            )}
          </div>
          <div>
            <h2 className="text-[13.5px] font-semibold text-[#202A36] mb-2">Research Objectives</h2>
            {editing ? (
              <textarea
                rows={5}
                value={objectives}
                onChange={(e) => setObjectives(e.target.value)}
                className={inputClass}
              />
            ) : (
              <p className="text-[13.5px] text-[#5B6472] leading-relaxed whitespace-pre-line">
                {project.objectives || 'No objectives recorded yet.'}
              </p>
            )}
          </div>
          <div>
            <h2 className="text-[13.5px] font-semibold text-[#202A36] mb-2">Methodology</h2>
            {editing ? (
              <textarea
                rows={5}
                value={methodology}
                onChange={(e) => setMethodology(e.target.value)}
                className={inputClass}
              />
            ) : (
              <p className="text-[13.5px] text-[#5B6472] leading-relaxed whitespace-pre-line">
                {project.methodology || 'No methodology notes added yet.'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Milestones & Team */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-4">Project Milestones</h2>
          <ul className="divide-y divide-[#E7E9ED] mb-4">
            {(project.milestones ?? []).map((ms) => (
              <li key={ms.id} className="py-2.5 flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggleMilestone(ms.id, !ms.completed)}
                  className="mt-0.5 text-[#334E70] cursor-pointer shrink-0"
                  aria-label={ms.completed ? 'Mark milestone incomplete' : 'Mark milestone complete'}
                >
                  {ms.completed ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-[#8E96A2]" />}
                </button>
                <div className="flex-1 min-w-0">
                  <p className={`text-[13px] ${ms.completed ? 'line-through text-[#737B87]' : 'text-[#202A36] font-medium'}`}>
                    {ms.title}
                  </p>
                  <p className="text-[11.5px] font-mono tabular-nums text-[#737B87]">
                    Due {formatDate(ms.dueDate)}
                    {ms.completed && ms.completedAt ? ` · Completed ${formatDate(ms.completedAt)}` : ''}
                  </p>
                </div>
                {isOwner ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteMilestone(ms.id)}
                    className="p-1 text-[#A0A7B2] hover:text-[#993838] cursor-pointer shrink-0"
                    aria-label="Remove milestone"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </li>
            ))}
            {(!project.milestones || project.milestones.length === 0) ? (
              <li className="py-4 text-[13px] text-[#737B87]">No milestones added yet.</li>
            ) : null}
          </ul>

          <form onSubmit={handleAddMilestone} className="pt-4 border-t border-[#E7E9ED] flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              placeholder="New milestone title..."
              value={msTitle}
              onChange={(e) => setMsTitle(e.target.value)}
              className={`${inputClass} flex-1`}
              required
            />
            <input
              type="date"
              value={msDueDate}
              onChange={(e) => setMsDueDate(e.target.value)}
              className={`${inputClass} sm:w-40`}
              required
            />
            <button type="submit" className={secondaryBtnClass}>Add</button>
          </form>
        </section>

        <section className="bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-4">Research Team</h2>
          <ul className="divide-y divide-[#E7E9ED] mb-4">
            {(project.members ?? []).map((m) => {
              const canEditNote = isOwner || (currentUserId !== null && m.userId === currentUserId);
              const isEditingNote = editingMemberId === m.id;
              return (
                <li key={m.id} className="py-3 flex items-start gap-3">
                  <Avatar src={m.avatarUrl} name={m.fullName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-medium text-[#202A36]">{m.fullName}</span>
                      <span className="text-[12px] text-[#5B6472]">{m.role}</span>
                    </div>
                    {m.responsibility ? (
                      <p className="text-[12px] text-[#737B87] mt-0.5">{m.responsibility}</p>
                    ) : null}
                    {isEditingNote ? (
                      <div className="mt-2 flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={contributionDraft}
                          onChange={(e) => setContributionDraft(e.target.value)}
                          placeholder="Update contribution summary..."
                          className={`${inputClass} flex-1 text-[12px] py-1.5`}
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleSaveContribution(m.id)}
                            className={primaryBtnClass}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemberId(null);
                              setContributionDraft('');
                            }}
                            className={secondaryBtnClass}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[#5B6472]">
                        {m.contributionNote ? <span>Contribution: {m.contributionNote}</span> : null}
                        {canEditNote ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemberId(m.id);
                              setContributionDraft(m.contributionNote || '');
                            }}
                            className="text-[#334E70] hover:underline cursor-pointer"
                          >
                            {m.contributionNote ? 'Edit note' : 'Add contribution note'}
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                  {isOwner ? (
                    <button
                      type="button"
                      onClick={() => void handleDeleteMember(m.id)}
                      className="p-1 text-[#A0A7B2] hover:text-[#993838] cursor-pointer shrink-0"
                      aria-label={`Remove ${m.fullName}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {isOwner ? (
            <form onSubmit={handleAddMember} className="pt-4 border-t border-[#E7E9ED] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Member full name"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  className={inputClass}
                  required
                />
                <input
                  type="text"
                  placeholder="Role (e.g., Analyst)"
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Primary responsibility"
                  value={memberResp}
                  onChange={(e) => setMemberResp(e.target.value)}
                  className={`${inputClass} flex-1`}
                />
                <button type="submit" className={secondaryBtnClass}>
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </form>
          ) : (
            <p className="pt-3 border-t border-[#E7E9ED] text-[12px] text-[#737B87]">
              Only the project owner can add or remove team members.
            </p>
          )}
        </section>
      </div>

      {/* Linked Papers, Datasets, & Recent Project Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-3">Related Research Papers</h2>
          {relatedPapers.length > 0 ? (
            <ul className="divide-y divide-[#E7E9ED]">
              {relatedPapers.map((p) => (
                <li key={p.id} className="py-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenPaper(p.id)}
                    className="w-full text-left flex items-center justify-between gap-3 hover:text-[#334E70] cursor-pointer"
                  >
                    <span className="text-[13px] font-medium truncate">{p.title}</span>
                    <StatusText status={p.status} className="text-[11.5px] shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-[#737B87]">No papers linked to this project yet.</p>
          )}
        </section>

        <section className="bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-3">Related Datasets</h2>
          {relatedDatasets.length > 0 ? (
            <ul className="divide-y divide-[#E7E9ED]">
              {relatedDatasets.map((d) => (
                <li key={d.id} className="py-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenDataset(d.id)}
                    className="w-full text-left flex items-center justify-between gap-3 hover:text-[#334E70] cursor-pointer"
                  >
                    <span className="text-[13px] font-medium truncate">{d.title}</span>
                    <span className="text-[11.5px] text-[#5B6472] shrink-0 font-mono tabular-nums">
                      {d.accessLevel} · v{d.currentVersion}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-[#737B87]">No datasets linked to this project yet.</p>
          )}
        </section>

        <section className="bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-3">Recent Project Activity</h2>
          {project.activities && project.activities.length > 0 ? (
            <ul className="divide-y divide-[#E7E9ED]">
              {project.activities.map((act) => (
                <li key={act.id} className="py-2.5 first:pt-0 last:pb-0">
                  <p className="text-[13px] font-medium text-[#202A36]">{act.title}</p>
                  <p className="text-[12px] text-[#5B6472] mt-0.5">{act.summary}</p>
                  <p className="text-[11px] font-mono tabular-nums text-[#737B87] mt-0.5">
                    {act.actorName ? `${act.actorName} · ` : ''}
                    {formatDateTime(act.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-[#737B87]">Updates and milestone completions will appear here.</p>
          )}
        </section>
      </div>

      <ConfirmModal
        open={confirmDelete}
        title="Delete project?"
        message={`Permanently delete "${project.title}" and all its milestones and member records? Linked papers and datasets will remain intact.`}
        confirmLabel="Delete Project"
        destructive
        busy={saving}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleDeleteProject()}
      />
    </div>
  );
}
