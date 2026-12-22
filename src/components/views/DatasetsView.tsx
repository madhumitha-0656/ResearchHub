import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Database,
  ArrowLeft,
  Download,
  Upload,
  Trash2,
  Compass,
} from 'lucide-react';
import {
  DATASET_ACCESS_LEVELS,
  DATASET_CATEGORIES,
  type DatasetItem,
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

export function DatasetsView({
  datasets,
  projects,
  selectedDatasetId,
  onSelectDataset,
  openCreate,
  onClearOpenCreate,
  defaultAccessLevel,
  onOpenProject,
  onOpenDiscovery,
  onRefresh,
  notify,
}: {
  datasets: DatasetItem[];
  projects: ResearchProject[];
  selectedDatasetId: number | null;
  onSelectDataset: (id: number | null) => void;
  openCreate: boolean;
  onClearOpenCreate: () => void;
  defaultAccessLevel: 'Public' | 'Restricted' | 'Private';
  onOpenProject: (projectId: number) => void;
  onOpenDiscovery?: () => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [creating, setCreating] = useState(openCreate);

  useEffect(() => {
    if (openCreate) {
      setCreating(true);
      onClearOpenCreate();
    }
  }, [openCreate, onClearOpenCreate]);

  const selectedDataset = useMemo(
    () => datasets.find((d) => d.id === selectedDatasetId) ?? null,
    [datasets, selectedDatasetId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return datasets
      .filter((d) => accessFilter === 'All' || d.accessLevel === accessFilter)
      .filter((d) => categoryFilter === 'All' || d.category === categoryFilter)
      .filter(
        (d) =>
          !q ||
          d.title.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q) ||
          d.keywords.toLowerCase().includes(q)
      );
  }, [datasets, search, accessFilter, categoryFilter]);

  if (creating) {
    return (
      <CreateDatasetForm
        projects={projects}
        defaultAccessLevel={defaultAccessLevel}
        onCancel={() => setCreating(false)}
        onCreated={async () => {
          setCreating(false);
          await onRefresh();
        }}
        notify={notify}
      />
    );
  }

  if (selectedDataset) {
    return (
      <DatasetDetailPanel
        dataset={selectedDataset}
        projects={projects}
        onBack={() => onSelectDataset(null)}
        onOpenProject={onOpenProject}
        onRefresh={onRefresh}
        notify={notify}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Datasets"
        description="Your uploaded research datasets stored privately in PostgreSQL — separate from externally discovered open datasets on OpenAIRE and Zenodo."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {onOpenDiscovery ? (
              <button type="button" onClick={onOpenDiscovery} className={secondaryBtnClass}>
                <Compass className="w-3.5 h-3.5" />
                <span>Dataset Discovery</span>
              </button>
            ) : null}
            <button type="button" onClick={() => setCreating(true)} className={primaryBtnClass}>
              <Database className="w-4 h-4" />
              <span>Add Dataset</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search datasets by title, category, or keywords..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className={`${inputClass} sm:w-52`}
        >
          <option value="All">All categories</option>
          {DATASET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select
          aria-label="Filter by access level"
          value={accessFilter}
          onChange={(e) => setAccessFilter(e.target.value)}
          className={`${inputClass} sm:w-44`}
        >
          <option value="All">All access levels</option>
          {DATASET_ACCESS_LEVELS.map((lvl) => (
            <option key={lvl} value={lvl}>{lvl}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No datasets uploaded yet"
          description="Upload a real CSV, JSON, TSV, XLSX, ZIP, or PDF dataset file to store it with your account, or explore published datasets in Dataset Discovery."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              {onOpenDiscovery ? (
                <button type="button" onClick={onOpenDiscovery} className={secondaryBtnClass}>
                  <Compass className="w-3.5 h-3.5" />
                  <span>Explore External Datasets</span>
                </button>
              ) : null}
              <button type="button" onClick={() => setCreating(true)} className={primaryBtnClass}>
                Upload Dataset
              </button>
            </div>
          }
        />
      ) : (
        <div className="bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7E9ED] bg-[#F8F9FA] text-[12px] font-medium text-[#5B6472]">
                  <th className="py-2.5 px-5">Dataset</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Format</th>
                  <th className="py-2.5 px-4">Access</th>
                  <th className="py-2.5 px-4">Version</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E9ED] text-[13px]">
                {filtered.map((ds) => (
                  <tr key={ds.id} className="hover:bg-[#F8F9FA] transition-colors">
                    <td className="py-3.5 px-5 max-w-[360px]">
                      <button
                        type="button"
                        onClick={() => onSelectDataset(ds.id)}
                        className="text-left font-medium text-[#202A36] hover:text-[#334E70] cursor-pointer"
                      >
                        {ds.title}
                      </button>
                      <p className="mt-0.5 text-[12px] text-[#737B87] truncate">
                        {ds.projectTitle ? `${ds.projectTitle} · ` : ''}
                        {ds.license}
                      </p>
                      {ds.isSample ? <SampleMarker /> : null}
                    </td>
                    <td className="py-3.5 px-4 text-[#5B6472] whitespace-nowrap">{ds.category}</td>
                    <td className="py-3.5 px-4 font-mono text-[12px] text-[#5B6472] whitespace-nowrap">{ds.format}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusText status={ds.accessLevel} />
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-[#5B6472] whitespace-nowrap">
                      v{ds.currentVersion}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectDataset(ds.id)}
                        className="text-[12.5px] font-medium text-[#334E70] hover:underline cursor-pointer"
                      >
                        View details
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

function CreateDatasetForm({
  projects,
  defaultAccessLevel,
  onCancel,
  onCreated,
  notify,
}: {
  projects: ResearchProject[];
  defaultAccessLevel: 'Public' | 'Restricted' | 'Private';
  onCancel: () => void;
  onCreated: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(DATASET_CATEGORIES[0]);
  const [keywords, setKeywords] = useState('');
  const [license, setLicense] = useState('CC BY 4.0');
  const [metadataSummary, setMetadataSummary] = useState('');
  const [accessLevel, setAccessLevel] = useState<'Public' | 'Restricted' | 'Private'>(defaultAccessLevel);
  const [projectId, setProjectId] = useState('');
  const [recordCount, setRecordCount] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('title', title.trim());
      fd.append('description', description.trim());
      fd.append('category', category);
      fd.append('keywords', keywords.trim());
      fd.append('license', license.trim());
      fd.append('metadataSummary', metadataSummary.trim());
      fd.append('accessLevel', accessLevel);
      if (projectId) fd.append('projectId', projectId);
      if (recordCount) fd.append('recordCount', recordCount);
      if (file) fd.append('file', file);

      await apiRequest('/api/datasets', { method: 'POST', body: fd });
      notify('success', 'Dataset created and archived.');
      await onCreated();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to upload dataset.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <button type="button" onClick={onCancel} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B6472] hover:text-[#202A36] cursor-pointer">
        <ArrowLeft className="w-4 h-4" />
        <span>Back to datasets</span>
      </button>

      <PageHeader title="Add Research Dataset" description="Register metadata, assign access controls, and upload the initial dataset file." />

      <form onSubmit={handleSubmit} className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-5">
        <div>
          <label htmlFor="ds-title" className={labelClass}>Dataset title *</label>
          <input id="ds-title" required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="ds-desc" className={labelClass}>Description *</label>
          <textarea id="ds-desc" required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ds-cat" className={labelClass}>Category *</label>
            <select id="ds-cat" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
              {DATASET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ds-access" className={labelClass}>Access permission *</label>
            <select id="ds-access" value={accessLevel} onChange={(e) => setAccessLevel(e.target.value as typeof accessLevel)} className={inputClass}>
              {DATASET_ACCESS_LEVELS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ds-proj" className={labelClass}>Associated project</label>
            <select id="ds-proj" value={projectId} onChange={(e) => setProjectId(e.target.value)} className={inputClass}>
              <option value="">None</option>
              {projects.filter((p) => !p.archived).map((p) => <option key={p.id} value={String(p.id)}>{p.title}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ds-lic" className={labelClass}>License</label>
            <input id="ds-lic" value={license} onChange={(e) => setLicense(e.target.value)} className={inputClass} />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ds-kw" className={labelClass}>Keywords</label>
            <input id="ds-kw" value={keywords} onChange={(e) => setKeywords(e.target.value)} className={inputClass} placeholder="clinical, anonymized, benchmark" />
          </div>
          <div>
            <label htmlFor="ds-cnt" className={labelClass}>Approximate row/record count</label>
            <input id="ds-cnt" type="number" min={0} value={recordCount} onChange={(e) => setRecordCount(e.target.value)} className={inputClass} />
          </div>
        </div>
        <div>
          <label htmlFor="ds-meta" className={labelClass}>Schema / metadata notes</label>
          <input id="ds-meta" value={metadataSummary} onChange={(e) => setMetadataSummary(e.target.value)} className={inputClass} placeholder="e.g., 18 attributes · train/validation/test split" />
        </div>
        <div>
          <label htmlFor="ds-file" className={labelClass}>Dataset file (CSV, JSON, TSV, TXT, XLSX, ZIP, PDF · max 8 MB)</label>
          <label className="flex items-center gap-3 px-4 py-3 border border-dashed border-[#D4D8DF] rounded-md bg-[#F8F9FA] hover:bg-[#F2F4F7] cursor-pointer text-[13px]">
            <Upload className="w-4 h-4 text-[#5B6472] shrink-0" />
            <span className="truncate font-medium text-[#202A36]">{file ? `${file.name} (${formatBytes(file.size)})` : 'Choose dataset file'}</span>
            <input id="ds-file" type="file" accept=".csv,.json,.tsv,.txt,.xlsx,.zip,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="sr-only" />
          </label>
        </div>
        <div className="pt-4 border-t border-[#E7E9ED] flex justify-end gap-2.5">
          <button type="button" onClick={onCancel} className={secondaryBtnClass}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryBtnClass}>{busy ? 'Uploading…' : 'Save Dataset'}</button>
        </div>
      </form>
    </div>
  );
}

function DatasetDetailPanel({
  dataset,
  projects,
  onBack,
  onOpenProject,
  onRefresh,
  notify,
}: {
  dataset: DatasetItem;
  projects: ResearchProject[];
  onBack: () => void;
  onOpenProject: (projectId: number) => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(dataset.title);
  const [description, setDescription] = useState(dataset.description);
  const [category, setCategory] = useState(dataset.category);
  const [license, setLicense] = useState(dataset.license);
  const [keywords, setKeywords] = useState(dataset.keywords);
  const [metadataSummary, setMetadataSummary] = useState(dataset.metadataSummary);
  const [projectId, setProjectId] = useState(dataset.projectId ? String(dataset.projectId) : '');
  const [accessLevel, setAccessLevel] = useState(dataset.accessLevel);
  const [file, setFile] = useState<File | null>(null);
  const [recordCount, setRecordCount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setTitle(dataset.title);
    setDescription(dataset.description);
    setCategory(dataset.category);
    setLicense(dataset.license);
    setKeywords(dataset.keywords);
    setMetadataSummary(dataset.metadataSummary);
    setProjectId(dataset.projectId ? String(dataset.projectId) : '');
    setAccessLevel(dataset.accessLevel);
  }, [dataset]);

  const handleCancelEdit = () => {
    setTitle(dataset.title);
    setDescription(dataset.description);
    setCategory(dataset.category);
    setLicense(dataset.license);
    setKeywords(dataset.keywords);
    setMetadataSummary(dataset.metadataSummary);
    setProjectId(dataset.projectId ? String(dataset.projectId) : '');
    setEditing(false);
  };

  const handleSaveMeta = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/datasets/${dataset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          description,
          category,
          license,
          keywords,
          metadataSummary,
          projectId: projectId ? Number(projectId) : null,
        }),
      });
      setEditing(false);
      await onRefresh();
      notify('success', 'Dataset metadata saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save metadata.');
    } finally {
      setBusy(false);
    }
  };

  const handleAccessChange = async (newLevel: 'Public' | 'Restricted' | 'Private') => {
    setAccessLevel(newLevel);
    try {
      await apiRequest(`/api/datasets/${dataset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ accessLevel: newLevel }),
      });
      await onRefresh();
      notify('success', `Access permission updated to ${newLevel}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update access level.');
    }
  };

  const handleDeleteDataset = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/datasets/${dataset.id}`, { method: 'DELETE' });
      setConfirmDelete(false);
      await onRefresh();
      onBack();
      notify('success', 'Dataset deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete dataset.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('changeNote', note.trim() || `Updated release v${dataset.currentVersion + 1}`);
      if (recordCount) fd.append('recordCount', recordCount);
      await apiRequest(`/api/datasets/${dataset.id}/versions`, { method: 'POST', body: fd });
      setFile(null);
      setNote('');
      setRecordCount('');
      await onRefresh();
      notify('success', 'New dataset version uploaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to upload version.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B6472] hover:text-[#202A36] cursor-pointer">
        <ArrowLeft className="w-4 h-4" />
        <span>Back to datasets</span>
      </button>

      <div className="bg-white border border-[#E7E9ED] rounded-md p-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 pb-5 border-b border-[#E7E9ED]">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
              <span>{dataset.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{dataset.format}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">v{dataset.currentVersion}</span>
              {dataset.isSample ? (
                <>
                  <span aria-hidden="true">·</span>
                  <SampleMarker />
                </>
              ) : null}
            </div>
            {editing ? (
              <div className="space-y-3 mt-2">
                <input value={title} onChange={(e) => setTitle(e.target.value)} className={`${inputClass} text-[17px] font-semibold`} />
                <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
              </div>
            ) : (
              <>
                <h1 className="mt-1 text-[22px] font-semibold text-[#202A36]">{dataset.title}</h1>
                <p className="mt-2 text-[13.5px] text-[#5B6472] max-w-3xl leading-relaxed">
                  {dataset.description}
                </p>
              </>
            )}
          </div>
          <div className="flex flex-col gap-2.5 w-full md:w-52 shrink-0">
            <div>
              <label htmlFor="ds-perm" className={labelClass}>Access Permission</label>
              <select
                id="ds-perm"
                value={accessLevel}
                onChange={(e) => void handleAccessChange(e.target.value as typeof accessLevel)}
                className={inputClass}
              >
                {DATASET_ACCESS_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div className="flex gap-2">
              {!editing ? (
                <>
                  <button type="button" onClick={() => setEditing(true)} className={`${secondaryBtnClass} flex-1`}>
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className={secondaryBtnClass}
                    aria-label="Delete dataset"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#993838]" />
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={handleCancelEdit} className={`${secondaryBtnClass} flex-1`}>Cancel</button>
                  <button type="button" onClick={() => void handleSaveMeta()} disabled={busy} className={`${primaryBtnClass} flex-1`}>Save</button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="pt-5 grid grid-cols-1 md:grid-cols-3 gap-5 text-[13px]">
          <div>
            <p className="text-[#737B87] mb-1">Metadata Summary</p>
            {editing ? (
              <input value={metadataSummary} onChange={(e) => setMetadataSummary(e.target.value)} className={inputClass} />
            ) : (
              <p className="text-[#202A36]">{dataset.metadataSummary || '—'}</p>
            )}
          </div>
          <div>
            <p className="text-[#737B87] mb-1">Category, License & Project</p>
            {editing ? (
              <div className="space-y-2">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
                  {DATASET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input value={license} onChange={(e) => setLicense(e.target.value)} className={inputClass} placeholder="License" />
                <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={inputClass}>
                  <option value="">No linked project</option>
                  {projects.map((p) => <option key={p.id} value={String(p.id)}>{p.title}</option>)}
                </select>
              </div>
            ) : (
              <p className="text-[#202A36]">
                {dataset.license} ·{' '}
                {dataset.projectId && dataset.projectTitle ? (
                  <button
                    type="button"
                    onClick={() => onOpenProject(dataset.projectId!)}
                    className="text-[#334E70] hover:underline cursor-pointer"
                  >
                    {dataset.projectTitle}
                  </button>
                ) : (
                  'Standalone'
                )}
              </p>
            )}
          </div>
          <div>
            <p className="text-[#737B87] mb-1">Keywords</p>
            {editing ? (
              <input value={keywords} onChange={(e) => setKeywords(e.target.value)} className={inputClass} />
            ) : (
              <p className="text-[#202A36]">{dataset.keywords || '—'}</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-4">Dataset Version History</h2>
          <ul className="divide-y divide-[#E7E9ED]">
            {(dataset.versions ?? []).map((v) => (
              <li key={v.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#202A36]">
                    <span className="font-mono text-[#334E70]">v{v.versionNumber}</span> · {v.fileName}
                  </p>
                  <p className="text-[12px] text-[#5B6472] mt-0.5">{v.changeNote}</p>
                  <p className="text-[11.5px] font-mono tabular-nums text-[#737B87] mt-0.5">
                    {v.recordCount ? `${v.recordCount.toLocaleString()} records · ` : ''}
                    {formatBytes(v.fileSizeBytes)} · {formatDate(v.uploadedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void downloadProtectedFile(
                      `/api/datasets/${dataset.id}/versions/${v.id}/download`,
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
            {(!dataset.versions || dataset.versions.length === 0) ? (
              <li className="py-4 text-[13px] text-[#737B87]">No dataset file uploaded yet.</li>
            ) : null}
          </ul>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15px] font-semibold text-[#202A36] mb-1">Upload Updated Version</h2>
          <p className="text-[12.5px] text-[#737B87] mb-4">Publish version v{dataset.currentVersion + 1} with a change note.</p>
          <form onSubmit={handleUploadVersion} className="space-y-3">
            <input type="text" placeholder="Describe dataset changes" value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
            <input type="number" min={0} placeholder="Record count (optional)" value={recordCount} onChange={(e) => setRecordCount(e.target.value)} className={inputClass} />
            <label className="block px-4 py-3 border border-dashed border-[#D4D8DF] rounded-md bg-[#F8F9FA] hover:bg-[#F2F4F7] cursor-pointer text-[13px]">
              <span className="font-medium text-[#202A36]">{file ? file.name : 'Choose updated file'}</span>
              <input type="file" accept=".csv,.json,.tsv,.txt,.xlsx,.zip,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="sr-only" />
            </label>
            <button type="submit" disabled={!file || busy} className={`${primaryBtnClass} w-full`}>
              <Upload className="w-3.5 h-3.5" />
              <span>Upload v{dataset.currentVersion + 1}</span>
            </button>
          </form>
        </section>
      </div>

      <ConfirmModal
        open={confirmDelete}
        title="Delete dataset?"
        message={`Permanently delete "${dataset.title}" and all archived versions?`}
        confirmLabel="Delete Dataset"
        destructive
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleDeleteDataset()}
      />
    </div>
  );
}
