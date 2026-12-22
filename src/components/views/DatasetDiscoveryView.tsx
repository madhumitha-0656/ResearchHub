import { useCallback, useEffect, useState } from 'react';
import {
  Search,
  ExternalLink,
  RefreshCw,
  Globe,
  BookOpen,
  ArrowLeft,
  Lock,
  ChevronLeft,
  ChevronRight,
  Database,
} from 'lucide-react';
import {
  RESEARCH_DOMAINS,
  type DatasetDiscoveryResponse,
  type ExternalDatasetResult,
} from '../../types/research.ts';
import { formatDate } from '../../utils/format.ts';
import {
  EmptyState,
  LoadingPanel,
  PageHeader,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

function getAccessTone(accessType: ExternalDatasetResult['accessType']): string {
  switch (accessType) {
    case 'Open':
      return 'text-[#2E6F52]';
    case 'Restricted':
    case 'Embargoed':
      return 'text-[#8F5B14]';
    case 'Closed':
      return 'text-[#993838]';
    default:
      return 'text-[#737B87]';
  }
}

export function DatasetDiscoveryView({
  publicMode = false,
  onExitPublicMode,
  onOpenMyDatasets,
}: {
  publicMode?: boolean;
  onExitPublicMode?: () => void;
  onOpenMyDatasets?: () => void;
}) {
  const [queryInput, setQueryInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('healthcare');
  const [domain, setDomain] = useState('All');
  const [source, setSource] = useState<'all' | 'openaire' | 'zenodo'>('all');
  const [access, setAccess] = useState<'all' | 'open' | 'restricted' | 'closed'>('all');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<DatasetDiscoveryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSearch = useCallback(
    async (opts?: { q?: string; domain?: string; source?: typeof source; access?: typeof access; page?: number }) => {
      const qVal = opts?.q ?? appliedQuery;
      const domVal = opts?.domain ?? domain;
      const srcVal = opts?.source ?? source;
      const accVal = opts?.access ?? access;
      const pageVal = opts?.page ?? page;

      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          q: qVal,
          domain: domVal,
          source: srcVal,
          access: accVal,
          page: String(pageVal),
          pageSize: '12',
        });
        const res = await fetch(`/api/discovery/datasets?${params.toString()}`);
        const json = (await res.json()) as DatasetDiscoveryResponse & { error?: string };
        if (!res.ok) {
          throw new Error(json.error || 'Unable to query external repositories right now.');
        }
        setData(json);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach external open research repositories right now.'
        );
      } finally {
        setLoading(false);
      }
    },
    [appliedQuery, domain, source, access, page]
  );

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextQ = queryInput.trim() || 'open science';
    setAppliedQuery(nextQ);
    setPage(1);
  };

  const zenodoSearchUrl = `https://zenodo.org/search?q=${encodeURIComponent(
    [appliedQuery, domain !== 'All' ? domain : ''].filter(Boolean).join(' ')
  )}&f=resource_type%3Adataset`;
  const openAireSearchUrl = `https://explore.openaire.eu/search/find/datasets?fv0=${encodeURIComponent(
    [appliedQuery, domain !== 'All' ? domain : ''].filter(Boolean).join(' ')
  )}`;

  const innerContent = (
    <div className="space-y-6">
      <PageHeader
        title="Dataset Discovery"
        description="Search real, publicly published research datasets indexed by OpenAIRE Graph and Zenodo. These records are externally discovered and separate from datasets you upload to ResearchHub."
        actions={
          !publicMode && onOpenMyDatasets ? (
            <button type="button" onClick={onOpenMyDatasets} className={secondaryBtnClass}>
              <Database className="w-3.5 h-3.5" />
              <span>My Uploaded Datasets</span>
            </button>
          ) : undefined
        }
      />

      {/* Public vs private distinction */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 bg-[#EEF2F7] border border-[#D4D8DF] rounded-md text-[13px] text-[#202A36]">
        <div className="flex items-start gap-2.5">
          <Globe className="w-4 h-4 text-[#334E70] mt-0.5 shrink-0" />
          <p className="leading-relaxed">
            <span className="font-semibold">Public external repositories:</span> Dataset Discovery queries OpenAIRE Graph v2 and Zenodo live via our server. Private projects, papers, profiles, submissions, and uploaded datasets always require authentication.
          </p>
        </div>
        {publicMode && onExitPublicMode ? (
          <button
            type="button"
            onClick={onExitPublicMode}
            className={`${primaryBtnClass} shrink-0`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Sign in for Workspace</span>
          </button>
        ) : null}
      </div>

      {/* Search & Filters */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search external datasets by title, keyword, or topic (e.g., climate, genomics, healthcare)..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <button type="submit" disabled={loading} className={primaryBtnClass}>
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by research domain"
            value={domain}
            onChange={(e) => {
              setDomain(e.target.value);
              setPage(1);
            }}
            className={`${inputClass} w-auto`}
          >
            <option value="All">All research domains</option>
            {RESEARCH_DOMAINS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by external repository"
            value={source}
            onChange={(e) => {
              const val = e.target.value;
              setSource(val === 'openaire' || val === 'zenodo' ? val : 'all');
              setPage(1);
            }}
            className={`${inputClass} w-auto`}
          >
            <option value="all">OpenAIRE &amp; Zenodo</option>
            <option value="openaire">OpenAIRE Graph only</option>
            <option value="zenodo">Zenodo only</option>
          </select>

          <select
            aria-label="Filter by access type"
            value={access}
            onChange={(e) => {
              const val = e.target.value;
              setAccess(
                val === 'open' || val === 'restricted' || val === 'closed' ? val : 'all'
              );
              setPage(1);
            }}
            className={`${inputClass} w-auto`}
          >
            <option value="all">All access types</option>
            <option value="open">Open access</option>
            <option value="restricted">Restricted access</option>
            <option value="closed">Closed access</option>
          </select>

          <button
            type="button"
            disabled={loading}
            onClick={() => void runSearch()}
            className={secondaryBtnClass}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </form>

      {/* Honest Live Repository Status Strip */}
      {data?.sources ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#5B6472] px-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {data.sources.map((src) => (
              <span key={src.id} className="inline-flex items-center gap-1.5">
                <span className="font-medium text-[#202A36]">{src.label}:</span>
                {src.status === 'live' ? (
                  <span className="text-[#2E6F52] font-medium">
                    Live ({src.count} returned)
                  </span>
                ) : (
                  <span className="text-[#8F5B14]" title={src.note || 'Unavailable'}>
                    Unavailable{src.note ? ` — ${src.note}` : ''}
                  </span>
                )}
              </span>
            ))}
          </div>
          {data.totalEstimate > 0 ? (
            <span className="font-mono tabular-nums text-[#737B87]">
              {data.totalEstimate.toLocaleString()} indexed matches
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Error State */}
      {error ? (
        <div className="px-5 py-4 bg-[#FAF0F0] border border-[#E6C7C7] rounded-md text-[13px] text-[#993838] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => void runSearch()} className={secondaryBtnClass}>
            Retry
          </button>
        </div>
      ) : null}

      {/* Results */}
      {loading && !data ? (
        <LoadingPanel rows={5} />
      ) : data && data.items.length > 0 ? (
        <div className="space-y-4">
          <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
            {data.items.map((item) => (
              <article key={item.id} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                  <span className="font-semibold text-[#334E70]">
                    External · {item.sourceLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{item.domain}</span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-medium ${getAccessTone(item.accessType)}`}>
                    {item.accessType} access
                  </span>
                  {item.publicationDate ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatDate(item.publicationDate)}
                      </span>
                    </>
                  ) : null}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-[16px] font-semibold text-[#202A36] leading-snug">
                      {item.title}
                    </h2>
                    <p className="text-[12.5px] text-[#5B6472]">
                      <span className="font-medium text-[#202A36]">Creators:</span>{' '}
                      {item.creators.join(', ')} ·{' '}
                      <span className="font-medium text-[#202A36]">Institution:</span>{' '}
                      {item.institution}
                    </p>
                  </div>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${secondaryBtnClass} shrink-0`}
                  >
                    <span>Open Source</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <p className="text-[13.5px] text-[#5B6472] leading-relaxed max-w-4xl">
                  {item.description}
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[12px] text-[#737B87]">
                  <span>
                    <span className="font-medium text-[#5B6472]">License:</span> {item.license}
                  </span>
                  {item.doi ? (
                    <span className="font-mono tabular-nums">DOI {item.doi}</span>
                  ) : null}
                  {item.keywords.length > 0 ? (
                    <span className="truncate max-w-full">
                      <span className="font-medium text-[#5B6472]">Keywords:</span>{' '}
                      {item.keywords.join(', ')}
                    </span>
                  ) : null}
                </div>
              </article>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between pt-2">
            <span className="text-[12.5px] text-[#737B87] font-mono tabular-nums">
              Page {page}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className={secondaryBtnClass}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={loading || data.items.length < 4}
                onClick={() => setPage((p) => p + 1)}
                className={secondaryBtnClass}
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : !loading ? (
        <EmptyState
          title="No matching external datasets returned"
          description="Try another keyword, broaden the access filter, or search directly inside OpenAIRE or Zenodo below."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <a
                href={openAireSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={secondaryBtnClass}
              >
                <span>Search OpenAIRE</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={zenodoSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={secondaryBtnClass}
              >
                <span>Search Zenodo</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          }
        />
      ) : null}
    </div>
  );

  if (publicMode) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] text-[#202A36] flex flex-col">
        <header className="h-14 bg-white border-b border-[#E7E9ED] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-7 h-7 rounded-md bg-[#334E70] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-white" />
            </div>
            <span className="text-[15.5px] font-semibold tracking-tight text-[#202A36] whitespace-nowrap">
              ResearchHub
            </span>
            <span className="hidden sm:inline text-[#D4D8DF]" aria-hidden="true">
              /
            </span>
            <span className="hidden sm:inline text-[13px] text-[#5B6472] truncate">
              Public Open Dataset Discovery
            </span>
          </div>
          {onExitPublicMode ? (
            <button type="button" onClick={onExitPublicMode} className={secondaryBtnClass}>
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Sign In / Register</span>
            </button>
          ) : null}
        </header>
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {innerContent}
        </main>
      </div>
    );
  }

  return innerContent;
}
