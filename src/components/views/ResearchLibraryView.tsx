import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Library,
  Search,
  Trash2,
} from 'lucide-react';
import {
  RESEARCH_DOMAINS,
  type ExternalResearchPaper,
  type SavedExternalPaper,
} from '../../types/research.ts';
import { API_BASE_URL } from '../../lib/firebase.ts';
import { apiRequest } from '../../lib/api.ts';
import {
  EmptyState,
  PageHeader,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

interface LibrarySourceStatus {
  id: 'openalex' | 'crossref' | 'openaire' | 'europepmc' | 'arxiv' | 'zenodo';
  label: string;
  status: 'live' | 'unavailable' | 'timeout';
  count: number;
  note?: string;
}

interface ResearchLibraryResponse {
  query: string;
  year: string;
  source: string;
  domain: string;
  access: string;
  totalResults: number;
  cached: boolean;
  items: ExternalResearchPaper[];
  sources: LibrarySourceStatus[];
}

const SOURCE_OPTIONS = [
  { id: 'all', label: 'All 6 repositories' },
  { id: 'openalex', label: 'OpenAlex' },
  { id: 'crossref', label: 'Crossref' },
  { id: 'openaire', label: 'OpenAIRE' },
  { id: 'europepmc', label: 'Europe PMC' },
  { id: 'arxiv', label: 'arXiv' },
  { id: 'zenodo', label: 'Zenodo' },
] as const;

function buildApaCitation(paper: {
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string;
  sourceUrl: string;
}): string {
  const authorPart =
    paper.authors.length === 0
      ? 'Unknown Author'
      : paper.authors.length === 1
      ? paper.authors[0]
      : paper.authors.slice(0, 6).join(', ') + (paper.authors.length > 6 ? ', et al.' : '');
  const yearPart = paper.year ? `(${paper.year}).` : '(n.d.).';
  const venuePart = paper.venue ? ` ${paper.venue}.` : '';
  const linkPart = paper.doi
    ? ` https://doi.org/${paper.doi}`
    : paper.sourceUrl
    ? ` ${paper.sourceUrl}`
    : '';
  return `${authorPart} ${yearPart} ${paper.title}.${venuePart}${linkPart}`.trim();
}

function buildBibtexCitation(paper: {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string;
  sourceUrl: string;
  workType: string;
}): string {
  const firstAuthor = (paper.authors[0] || 'research').split(/\s+/).pop() || 'ref';
  const key = `${firstAuthor.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}${paper.year ?? 'nd'}`;
  const entryType = paper.workType === 'dataset' ? 'misc' : paper.workType === 'preprint' ? 'misc' : 'article';
  const lines = [
    `@${entryType}{${key},`,
    `  title = {${paper.title}},`,
    paper.authors.length ? `  author = {${paper.authors.join(' and ')}},` : null,
    paper.year ? `  year = {${paper.year}},` : null,
    paper.venue ? `  journal = {${paper.venue}},` : null,
    paper.doi ? `  doi = {${paper.doi}},` : null,
    paper.sourceUrl ? `  url = {${paper.sourceUrl}},` : null,
    `}`,
  ].filter(Boolean);
  return lines.join('\n');
}

function workTypeLabel(workType: string): string {
  if (workType === 'peer-reviewed') return 'Peer-reviewed';
  if (workType === 'preprint') return 'Preprint';
  if (workType === 'dataset') return 'Dataset';
  return 'Scholarly record';
}

export function ResearchLibraryView({
  publicMode = false,
  onExitPublicMode,
  notify,
}: {
  publicMode?: boolean;
  onExitPublicMode?: () => void;
  notify?: (type: 'success' | 'error', message: string) => void;
}) {
  const [tab, setTab] = useState<'explore' | 'saved'>('explore');
  const [query, setQuery] = useState('privacy preserving machine learning');
  const [source, setSource] = useState('all');
  const [domain, setDomain] = useState('All');
  const [year, setYear] = useState('');
  const [access, setAccess] = useState('all');
  const [doiInput, setDoiInput] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [response, setResponse] = useState<ResearchLibraryResponse | null>(null);
  const [doiResult, setDoiResult] = useState<ExternalResearchPaper | null>(null);
  const [doiBusy, setDoiBusy] = useState(false);

  const [savedItems, setSavedItems] = useState<SavedExternalPaper[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const report = useCallback(
    (type: 'success' | 'error', message: string) => {
      if (notify) {
        notify(type, message);
      } else if (type === 'error') {
        setError(message);
      }
    },
    [notify]
  );

  const loadSaved = useCallback(async () => {
    if (publicMode) return;
    setSavedLoading(true);
    try {
      const rows = await apiRequest<SavedExternalPaper[]>('/api/library/saved');
      setSavedItems(rows);
      const drafts: Record<number, string> = {};
      rows.forEach((r) => {
        drafts[r.id] = r.notes || '';
      });
      setNoteDrafts(drafts);
    } catch {
      // Silently ignore if user isn't authenticated yet
    } finally {
      setSavedLoading(false);
    }
  }, [publicMode]);

  const runSearch = useCallback(
    async (opts?: { q?: string; src?: string; dom?: string; yr?: string; acc?: string }) => {
      const q = (opts?.q ?? query).trim();
      const src = opts?.src ?? source;
      const dom = opts?.dom ?? domain;
      const yr = (opts?.yr ?? year).trim();
      const acc = opts?.acc ?? access;

      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (src && src !== 'all') params.set('source', src);
        if (dom && dom !== 'All') params.set('domain', dom);
        if (yr) params.set('year', yr);
        if (acc && acc !== 'all') params.set('access', acc);

        const target = `${API_BASE_URL || ''}/api/library/search?${params.toString()}`;
        const res = await fetch(target);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Search failed (${res.status}).`);
        }
        const payload = (await res.json()) as ResearchLibraryResponse;
        setResponse(payload);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to query external research repositories.');
      } finally {
        setLoading(false);
      }
    },
    [query, source, domain, year, access]
  );

  useEffect(() => {
    void runSearch();
    void loadSaved();
  }, [loadSaved]); // eslint-disable-line react-hooks/exhaustive-deps

  const savedIdSet = useMemo(() => new Set(savedItems.map((s) => s.externalId)), [savedItems]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDoiResult(null);
    void runSearch();
  };

  const handleDoiLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = doiInput.trim();
    if (!cleaned) return;
    setDoiBusy(true);
    setError('');
    setDoiResult(null);
    try {
      const target = `${API_BASE_URL || ''}/api/library/doi?doi=${encodeURIComponent(cleaned)}`;
      const res = await fetch(target);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'DOI not found in Crossref or OpenAlex.');
      }
      setDoiResult(data as ExternalResearchPaper);
    } catch (err) {
      report('error', err instanceof Error ? err.message : 'DOI lookup failed.');
    } finally {
      setDoiBusy(false);
    }
  };

  const handleSavePaper = async (paper: ExternalResearchPaper) => {
    if (publicMode) {
      report('error', 'Sign in to save external papers to your personal library.');
      return;
    }
    setSavingId(paper.id);
    try {
      await apiRequest('/api/library/saved', {
        method: 'POST',
        body: JSON.stringify({
          externalId: paper.id,
          source: paper.source,
          sourceLabel: paper.sourceLabel,
          title: paper.title,
          authorsText: paper.authors.join(', '),
          abstract: paper.abstract,
          publicationDate: paper.publicationDate,
          year: paper.year,
          venue: paper.venue,
          doi: paper.doi,
          workType: paper.workType,
          isOpenAccess: paper.isOpenAccess,
          accessLabel: paper.accessLabel,
          sourceUrl: paper.sourceUrl,
          fullTextUrl: paper.fullTextUrl,
          domain: paper.domain,
          keywordsText: paper.keywords.join(', '),
        }),
      });
      await loadSaved();
      report('success', 'Saved to your Research Library bookmarks.');
    } catch (err) {
      report('error', err instanceof Error ? err.message : 'Unable to save this record.');
    } finally {
      setSavingId(null);
    }
  };

  const handleRemoveSaved = async (id: number) => {
    try {
      await apiRequest(`/api/library/saved/${id}`, { method: 'DELETE' });
      await loadSaved();
      report('success', 'Removed from your saved library.');
    } catch (err) {
      report('error', err instanceof Error ? err.message : 'Unable to remove saved record.');
    }
  };

  const handleSaveNotes = async (id: number) => {
    try {
      await apiRequest(`/api/library/saved/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ notes: noteDrafts[id] ?? '' }),
      });
      await loadSaved();
      report('success', 'Reading notes saved.');
    } catch (err) {
      report('error', err instanceof Error ? err.message : 'Unable to save notes.');
    }
  };

  const copyCitation = async (key: string, text: string, format: 'APA' | 'BibTeX') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      report('success', `${format} citation copied to clipboard.`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      report('error', 'Could not copy automatically. Please copy from your browser.');
    }
  };

  const renderPaperCard = (paper: ExternalResearchPaper) => {
    const isSaved = savedIdSet.has(paper.id);
    const apa = buildApaCitation(paper);
    const bib = buildBibtexCitation(paper);

    return (
      <article
        key={paper.id}
        className="bg-white border border-[#E7E9ED] rounded-md p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#737B87]">
              <span className="font-semibold text-[#334E70]">External · {paper.sourceLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{workTypeLabel(paper.workType)}</span>
              <span aria-hidden="true">·</span>
              <span className={paper.isOpenAccess ? 'text-[#2E6F52] font-medium' : 'text-[#5B6472]'}>
                {paper.accessLabel}
              </span>
              {paper.publicationDate || paper.year ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{paper.publicationDate || paper.year}</span>
                </>
              ) : null}
            </div>
            <h3 className="text-[15.5px] font-semibold text-[#202A36] leading-snug">
              {paper.title}
            </h3>
            {paper.authors.length > 0 ? (
              <p className="text-[12.5px] text-[#5B6472]">
                {paper.authors.slice(0, 8).join(', ')}
                {paper.authors.length > 8 ? ` +${paper.authors.length - 8} more` : ''}
              </p>
            ) : null}
            {paper.venue ? (
              <p className="text-[12px] text-[#737B87]">{paper.venue}</p>
            ) : null}
          </div>

          {!publicMode ? (
            <button
              type="button"
              disabled={savingId === paper.id || isSaved}
              onClick={() => void handleSavePaper(paper)}
              className={isSaved ? `${secondaryBtnClass} text-[#2E6F52]` : secondaryBtnClass}
            >
              {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
              <span>{isSaved ? 'Saved' : savingId === paper.id ? 'Saving…' : 'Save'}</span>
            </button>
          ) : null}
        </div>

        {paper.abstract ? (
          <p className="text-[13px] text-[#5B6472] leading-relaxed line-clamp-3">
            {paper.abstract}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[#E7E9ED] text-[12.5px]">
          <div className="flex flex-wrap items-center gap-3">
            {paper.sourceUrl ? (
              <a
                href={paper.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#334E70] hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Original source</span>
              </a>
            ) : null}
            {paper.fullTextUrl && paper.fullTextUrl !== paper.sourceUrl ? (
              <a
                href={paper.fullTextUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#4B8B83] hover:underline"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Full text</span>
              </a>
            ) : null}
            {paper.externalContactUrl ? (
              <a
                href={paper.externalContactUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#5B6472] hover:text-[#202A36] hover:underline"
                title="External author profile (not a registered ResearchHub account)"
              >
                <span>External author link</span>
              </a>
            ) : null}
            {paper.doi ? (
              <span className="font-mono text-[11.5px] text-[#737B87]">DOI: {paper.doi}</span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void copyCitation(`${paper.id}:apa`, apa, 'APA')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#334E70] bg-[#EEF2F7] hover:bg-[#E2E8F0] rounded cursor-pointer"
            >
              {copiedKey === `${paper.id}:apa` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>APA</span>
            </button>
            <button
              type="button"
              onClick={() => void copyCitation(`${paper.id}:bib`, bib, 'BibTeX')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#202A36] bg-[#F2F4F7] hover:bg-[#E7E9ED] rounded cursor-pointer"
            >
              {copiedKey === `${paper.id}:bib` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>BibTeX</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  const content = (
    <div className="space-y-6">
      <PageHeader
        title="External Research Library"
        description="Search real scholarly literature across OpenAlex, Crossref, OpenAIRE, Europe PMC, arXiv, and Zenodo. Records shown here are externally sourced and strictly separated from your uploaded manuscripts."
        actions={
          publicMode && onExitPublicMode ? (
            <button type="button" onClick={onExitPublicMode} className={secondaryBtnClass}>
              <ArrowLeft className="w-4 h-4" />
              <span>Back to sign in</span>
            </button>
          ) : null
        }
      />

      {!publicMode ? (
        <div className="inline-flex items-center gap-1 p-1 bg-[#ECEEF2] rounded-md">
          <button
            type="button"
            onClick={() => setTab('explore')}
            className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
              tab === 'explore' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
            }`}
          >
            Discover Literature
          </button>
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
              tab === 'saved' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
            }`}
          >
            Saved Bookmarks ({savedItems.length})
          </button>
        </div>
      ) : null}

      {tab === 'explore' ? (
        <div className="space-y-5">
          {/* Search & Filters */}
          <form onSubmit={handleSearchSubmit} className="bg-white border border-[#E7E9ED] rounded-md p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <label htmlFor="lib-query" className={labelClass}>Keywords or topic</label>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="lib-query"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g., differential privacy, climate modeling, transformers"
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="lib-source" className={labelClass}>Source</label>
                <select id="lib-source" value={source} onChange={(e) => setSource(e.target.value)} className={inputClass}>
                  {SOURCE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="lib-domain" className={labelClass}>Domain</label>
                <select id="lib-domain" value={domain} onChange={(e) => setDomain(e.target.value)} className={inputClass}>
                  <option value="All">All domains</option>
                  {RESEARCH_DOMAINS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-1">
                <label htmlFor="lib-year" className={labelClass}>Year</label>
                <input
                  id="lib-year"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={year}
                  onChange={(e) => setYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                  placeholder="2024"
                  className={inputClass}
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="lib-access" className={labelClass}>Access</label>
                <select id="lib-access" value={access} onChange={(e) => setAccess(e.target.value)} className={inputClass}>
                  <option value="all">All types</option>
                  <option value="open">Open access only</option>
                  <option value="peer-reviewed">Peer-reviewed</option>
                  <option value="preprint">Preprints</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[12px] text-[#737B87]">
                Each external repository is queried independently with timeouts and caching so one slow API never blocks results.
              </p>
              <button type="submit" disabled={loading} className={primaryBtnClass}>
                <Search className="w-3.5 h-3.5" />
                <span>{loading ? 'Searching…' : 'Search Repositories'}</span>
              </button>
            </div>
          </form>

          {/* DOI Lookup */}
          <form onSubmit={handleDoiLookup} className="bg-white border border-[#E7E9ED] rounded-md px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#202A36] shrink-0">
              <Library className="w-4 h-4 text-[#334E70]" />
              <span>DOI Lookup</span>
            </div>
            <input
              type="text"
              value={doiInput}
              onChange={(e) => setDoiInput(e.target.value)}
              placeholder="Enter DOI (e.g., 10.1038/nature12373)"
              className={`${inputClass} flex-1 font-mono text-[12.5px]`}
            />
            <button type="submit" disabled={doiBusy} className={secondaryBtnClass}>
              {doiBusy ? 'Looking up…' : 'Resolve DOI'}
            </button>
          </form>

          {error ? (
            <div className="p-4 rounded-md border border-[#E6C7C7] bg-[#FAF0F0] text-[13px] text-[#993838]">
              {error}
            </div>
          ) : null}

          {doiResult ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[13.5px] font-semibold text-[#202A36]">DOI Lookup Result</h2>
                <button
                  type="button"
                  onClick={() => setDoiResult(null)}
                  className="text-[12px] text-[#334E70] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
              {renderPaperCard(doiResult)}
            </section>
          ) : null}

          {/* Source Coverage Strip */}
          {response?.sources?.length ? (
            <div className="bg-white border border-[#E7E9ED] rounded-md px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px]">
              {response.sources.map((s) => (
                <div key={s.id} className="inline-flex items-center gap-1.5" title={s.note || undefined}>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      s.status === 'live'
                        ? 'bg-[#2E6F52]'
                        : s.status === 'timeout'
                        ? 'bg-[#B7791F]'
                        : 'bg-[#993838]'
                    }`}
                  />
                  <span className="font-medium text-[#202A36]">{s.label}</span>
                  <span className="font-mono tabular-nums text-[#737B87]">
                    {s.status === 'live' ? s.count : s.status === 'timeout' ? 'timeout' : 'unavailable'}
                  </span>
                </div>
              ))}
              {response.cached ? (
                <span className="ml-auto text-[11.5px] text-[#737B87]">Cached result</span>
              ) : null}
            </div>
          ) : null}

          {/* Results */}
          {loading ? (
            <div className="bg-white border border-[#E7E9ED] rounded-md p-10 text-center text-[13.5px] text-[#5B6472]">
              Querying external academic repositories…
            </div>
          ) : response && response.items.length === 0 ? (
            <EmptyState
              title="No matching external records found"
              description="Try broader keywords, remove the year filter, or select All 6 repositories."
            />
          ) : (
            <div className="space-y-4">
              {response?.items.map(renderPaperCard)}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {savedLoading ? (
            <div className="bg-white border border-[#E7E9ED] rounded-md p-8 text-center text-[13px] text-[#5B6472]">
              Loading your saved library…
            </div>
          ) : savedItems.length === 0 ? (
            <EmptyState
              title="No saved external papers yet"
              description="Use the Save button on any record in Discover Literature to bookmark it here with personal reading notes."
            />
          ) : (
            savedItems.map((item) => {
              const authors = item.authorsText
                ? item.authorsText.split(',').map((a) => a.trim()).filter(Boolean)
                : [];
              const apa = buildApaCitation({
                title: item.title,
                authors,
                year: item.year,
                venue: item.venue,
                doi: item.doi,
                sourceUrl: item.sourceUrl,
              });
              const bib = buildBibtexCitation({
                id: item.externalId,
                title: item.title,
                authors,
                year: item.year,
                venue: item.venue,
                doi: item.doi,
                sourceUrl: item.sourceUrl,
                workType: item.workType,
              });
              return (
                <article key={item.id} className="bg-white border border-[#E7E9ED] rounded-md p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                        <span className="font-semibold text-[#334E70]">External · {item.sourceLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{workTypeLabel(item.workType)}</span>
                        {item.year ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{item.year}</span>
                          </>
                        ) : null}
                      </div>
                      <h3 className="text-[15.5px] font-semibold text-[#202A36]">{item.title}</h3>
                      {item.authorsText ? (
                        <p className="text-[12.5px] text-[#5B6472]">{item.authorsText}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveSaved(item.id)}
                      className="p-2 text-[#737B87] hover:text-[#993838] hover:bg-[#FAF0F0] border border-[#E7E9ED] rounded-md cursor-pointer self-start"
                      aria-label={`Remove ${item.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-[#E7E9ED]">
                    <label htmlFor={`note-${item.id}`} className="block text-[12px] font-medium text-[#5B6472]">
                      Personal reading notes
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <textarea
                        id={`note-${item.id}`}
                        rows={2}
                        value={noteDrafts[item.id] ?? ''}
                        onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        placeholder="Add key takeaways, relevance to your project, or methodology notes..."
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveNotes(item.id)}
                        className={`${secondaryBtnClass} sm:self-end`}
                      >
                        Save Notes
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[12.5px]">
                    <div className="flex items-center gap-3">
                      {item.sourceUrl ? (
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#334E70] hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Original source</span>
                        </a>
                      ) : null}
                      {item.fullTextUrl && item.fullTextUrl !== item.sourceUrl ? (
                        <a
                          href={item.fullTextUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#4B8B83] hover:underline"
                        >
                          <span>Full text</span>
                        </a>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyCitation(`saved-${item.id}:apa`, apa, 'APA')}
                        className="px-2.5 py-1 text-[12px] font-medium text-[#334E70] bg-[#EEF2F7] hover:bg-[#E2E8F0] rounded cursor-pointer"
                      >
                        Copy APA
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyCitation(`saved-${item.id}:bib`, bib, 'BibTeX')}
                        className="px-2.5 py-1 text-[12px] font-medium text-[#202A36] bg-[#F2F4F7] hover:bg-[#E7E9ED] rounded cursor-pointer"
                      >
                        Copy BibTeX
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}
    </div>
  );

  if (publicMode) {
    return (
      <div className="min-h-screen bg-[#F8F9FA]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">{content}</div>
      </div>
    );
  }
  return content;
}
