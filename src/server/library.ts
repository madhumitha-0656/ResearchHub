export type LibrarySourceId =
  | 'openalex'
  | 'crossref'
  | 'openaire'
  | 'europepmc'
  | 'arxiv'
  | 'zenodo';

export interface ExternalResearchPaper {
  id: string;
  source: LibrarySourceId;
  sourceLabel: string;
  title: string;
  authors: string[];
  abstract: string;
  publicationDate: string;
  year: number | null;
  venue: string;
  doi: string;
  workType: 'peer-reviewed' | 'preprint' | 'dataset' | 'other';
  isOpenAccess: boolean;
  accessLabel: 'Open Access' | 'Restricted' | 'Closed' | 'Unknown';
  sourceUrl: string;
  fullTextUrl: string;
  domain: string;
  keywords: string[];
  externalContactUrl: string;
}

export interface LibrarySourceStatus {
  id: LibrarySourceId;
  label: string;
  status: 'live' | 'unavailable' | 'timeout';
  count: number;
  note?: string;
}

export interface ResearchLibraryResponse {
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

const REQUEST_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'ResearchHub-Academic-Portal/1.0 (mailto:researchhub@example.org)',
};

const SOURCE_TIMEOUT_MS = 6500;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;

const searchCache = new Map<string, { expiresAt: number; payload: ResearchLibraryResponse }>();

function getCached(key: string): ResearchLibraryResponse | null {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return { ...hit.payload, cached: true };
}

function setCached(key: string, payload: ResearchLibraryResponse): void {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeHttpUrl(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function normalizeDoi(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();
}

function extractYear(dateStr: string | undefined | null): number | null {
  if (!dateStr) return null;
  const m = String(dateStr).match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : null;
}

function reconstructOpenAlexAbstract(index: Record<string, number[]> | undefined): string {
  if (!index || typeof index !== 'object') return '';
  const words: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number') words.push([pos, word]);
    }
  }
  words.sort((a, b) => a[0] - b[0]);
  return words.map((w) => w[1]).join(' ').slice(0, 1200);
}

function inferDomain(keywords: string[], fallback: string): string {
  if (fallback && fallback !== 'All') return fallback;
  const hay = keywords.join(' ').toLowerCase();
  if (/health|clinic|medic|biomed|patient|epidemi|cancer/.test(hay)) return 'Healthcare Technology';
  if (/cyber|security|privacy|encrypt|intrusion|malware/.test(hay)) return 'Cybersecurity';
  if (/nlp|language|text|corpus|linguist|transformer/.test(hay)) return 'Natural Language Processing';
  if (/vision|image|segment|microscop|imaging/.test(hay)) return 'Computer Vision';
  if (/climate|air|water|soil|enviro|ecology|ocean/.test(hay)) return 'Environmental Science';
  if (/machine learning|neural|deep learn|artificial intelligence/.test(hay)) return 'Artificial Intelligence';
  return keywords[0] || 'Interdisciplinary';
}

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string> = REQUEST_HEADERS,
  timeoutMs = SOURCE_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOpenAlex(q: string, year: string, limit: number): Promise<ExternalResearchPaper[]> {
  const params = new URLSearchParams({
    search: q,
    'per-page': String(limit),
  });
  if (year && /^\d{4}$/.test(year)) {
    params.set('filter', `publication_year:${year}`);
  }
  const res = await fetchWithTimeout(`https://api.openalex.org/works?${params.toString()}`);
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      publication_date?: string;
      publication_year?: number;
      doi?: string;
      type?: string;
      abstract_inverted_index?: Record<string, number[]>;
      primary_location?: {
        landing_page_url?: string;
        pdf_url?: string;
        source?: { display_name?: string; type?: string };
      };
      open_access?: { is_oa?: boolean; oa_url?: string };
      authorships?: Array<{ author?: { display_name?: string; orcid?: string } }>;
      concepts?: Array<{ display_name?: string }>;
    }>;
  };
  const items = Array.isArray(data.results) ? data.results : [];
  return items
    .map((w): ExternalResearchPaper | null => {
      const title = stripHtml(w.title ?? '');
      if (!title) return null;
      const doi = normalizeDoi(w.doi);
      const isOa = Boolean(w.open_access?.is_oa);
      const typeLower = (w.type ?? '').toLowerCase();
      const workType: ExternalResearchPaper['workType'] = typeLower.includes('preprint')
        ? 'preprint'
        : typeLower.includes('dataset')
        ? 'dataset'
        : typeLower === 'article' || typeLower.includes('journal') || typeLower.includes('proceedings')
        ? 'peer-reviewed'
        : 'other';
      const keywords = (w.concepts ?? []).map((c) => c.display_name ?? '').filter(Boolean).slice(0, 6);
      const firstOrcid = w.authorships?.find((a) => a.author?.orcid)?.author?.orcid ?? '';
      return {
        id: `openalex:${w.id ?? doi ?? title.slice(0, 40)}`,
        source: 'openalex',
        sourceLabel: 'OpenAlex',
        title,
        authors: (w.authorships ?? []).map((a) => a.author?.display_name ?? '').filter(Boolean).slice(0, 12),
        abstract: reconstructOpenAlexAbstract(w.abstract_inverted_index),
        publicationDate: w.publication_date ?? '',
        year: w.publication_year ?? extractYear(w.publication_date),
        venue: w.primary_location?.source?.display_name ?? '',
        doi,
        workType,
        isOpenAccess: isOa,
        accessLabel: isOa ? 'Open Access' : w.open_access ? 'Closed' : 'Unknown',
        sourceUrl: sanitizeHttpUrl(w.primary_location?.landing_page_url || (doi ? `https://doi.org/${doi}` : w.id)),
        fullTextUrl: sanitizeHttpUrl(w.primary_location?.pdf_url || w.open_access?.oa_url || ''),
        domain: inferDomain(keywords, ''),
        keywords,
        externalContactUrl: sanitizeHttpUrl(firstOrcid),
      };
    })
    .filter((x): x is ExternalResearchPaper => x !== null);
}

async function fetchCrossref(q: string, year: string, limit: number): Promise<ExternalResearchPaper[]> {
  const params = new URLSearchParams({
    query: q,
    rows: String(limit),
  });
  if (year && /^\d{4}$/.test(year)) {
    params.set('filter', `from-pub-date:${year}-01-01,until-pub-date:${year}-12-31`);
  }
  const res = await fetchWithTimeout(`https://api.crossref.org/works?${params.toString()}`, REQUEST_HEADERS, 5000);
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = (await res.json()) as {
    message?: {
      items?: Array<{
        DOI?: string;
        URL?: string;
        title?: string[];
        abstract?: string;
        type?: string;
        author?: Array<{ given?: string; family?: string; ORCID?: string }>;
        'container-title'?: string[];
        issued?: { 'date-parts'?: number[][] };
        subject?: string[];
        link?: Array<{ URL?: string; 'content-type'?: string }>;
        license?: Array<{ URL?: string }>;
      }>;
    };
  };
  const items = Array.isArray(data.message?.items) ? data.message!.items! : [];
  return items
    .map((w): ExternalResearchPaper | null => {
      const title = stripHtml(w.title?.[0] ?? '');
      if (!title) return null;
      const doi = normalizeDoi(w.DOI);
      const dp = w.issued?.['date-parts']?.[0] ?? [];
      const pubDate = dp.length ? dp.map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, '0'))).join('-') : '';
      const typeLower = (w.type ?? '').toLowerCase();
      const workType: ExternalResearchPaper['workType'] = typeLower.includes('posted-content')
        ? 'preprint'
        : typeLower.includes('dataset')
        ? 'dataset'
        : typeLower.includes('journal') || typeLower.includes('proceedings')
        ? 'peer-reviewed'
        : 'other';
      const hasOpenLicense = Boolean(w.license?.some((l) => /creativecommons|cc-by|open/i.test(l.URL ?? '')));
      const pdfLink = w.link?.find((l) => (l['content-type'] ?? '').includes('pdf'))?.URL ?? '';
      const firstOrcid = w.author?.find((a) => a.ORCID)?.ORCID ?? '';
      const keywords = (w.subject ?? []).slice(0, 6);
      return {
        id: `crossref:${doi || title.slice(0, 40)}`,
        source: 'crossref',
        sourceLabel: 'Crossref',
        title,
        authors: (w.author ?? [])
          .map((a) => [a.given, a.family].filter(Boolean).join(' ').trim())
          .filter(Boolean)
          .slice(0, 12),
        abstract: stripHtml(w.abstract ?? '').slice(0, 1200),
        publicationDate: pubDate,
        year: dp[0] ?? extractYear(pubDate),
        venue: w['container-title']?.[0] ?? '',
        doi,
        workType,
        isOpenAccess: hasOpenLicense,
        accessLabel: hasOpenLicense ? 'Open Access' : 'Unknown',
        sourceUrl: sanitizeHttpUrl(w.URL || (doi ? `https://doi.org/${doi}` : '')),
        fullTextUrl: sanitizeHttpUrl(pdfLink),
        domain: inferDomain(keywords, ''),
        keywords,
        externalContactUrl: sanitizeHttpUrl(firstOrcid),
      };
    })
    .filter((x): x is ExternalResearchPaper => x !== null);
}

async function fetchOpenAIRE(q: string, year: string, limit: number): Promise<ExternalResearchPaper[]> {
  const params = new URLSearchParams({
    search: q,
    type: 'publication',
    pageSize: String(limit),
    page: '1',
  });
  if (year && /^\d{4}$/.test(year)) {
    params.set('fromPublicationDate', `${year}-01-01`);
    params.set('toPublicationDate', `${year}-12-31`);
  }
  const res = await fetchWithTimeout(`https://api.openaire.eu/graph/v2/researchProducts?${params.toString()}`);
  if (!res.ok) throw new Error(`OpenAIRE HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      mainTitle?: string;
      descriptions?: string[];
      publicationDate?: string;
      publisher?: string;
      authors?: Array<{ fullName?: string; name?: string; surname?: string }>;
      subjects?: Array<{ subject?: { value?: string } }>;
      bestAccessRight?: { label?: string };
      pids?: Array<{ scheme?: string; value?: string }>;
      instances?: Array<{ urls?: string[]; type?: string }>;
    }>;
  };
  const items = Array.isArray(data.results) ? data.results : [];
  return items
    .map((p): ExternalResearchPaper | null => {
      const title = stripHtml(p.mainTitle ?? '');
      if (!title) return null;
      const doiPid = p.pids?.find((pid) => (pid.scheme ?? '').toLowerCase() === 'doi')?.value ?? '';
      const doi = normalizeDoi(doiPid);
      const accessRaw = (p.bestAccessRight?.label ?? '').toLowerCase();
      const isOa = accessRaw.includes('open');
      const instUrl = p.instances?.find((i) => Array.isArray(i.urls) && i.urls.length > 0)?.urls?.[0] ?? '';
      const instType = (p.instances?.[0]?.type ?? '').toLowerCase();
      const workType: ExternalResearchPaper['workType'] = instType.includes('preprint')
        ? 'preprint'
        : instType.includes('article') || instType.includes('journal') || instType.includes('conference')
        ? 'peer-reviewed'
        : 'other';
      const keywords = (p.subjects ?? []).map((s) => s.subject?.value ?? '').filter(Boolean).slice(0, 6);
      return {
        id: `openaire:${p.id ?? doi ?? title.slice(0, 40)}`,
        source: 'openaire',
        sourceLabel: 'OpenAIRE Graph',
        title,
        authors: (p.authors ?? [])
          .map((a) => a.fullName || [a.name, a.surname].filter(Boolean).join(' ').trim())
          .filter(Boolean)
          .slice(0, 12),
        abstract: stripHtml(p.descriptions?.[0] ?? '').slice(0, 1200),
        publicationDate: p.publicationDate ?? '',
        year: extractYear(p.publicationDate),
        venue: p.publisher ?? '',
        doi,
        workType,
        isOpenAccess: isOa,
        accessLabel: isOa ? 'Open Access' : accessRaw.includes('closed') ? 'Closed' : accessRaw.includes('restrict') ? 'Restricted' : 'Unknown',
        sourceUrl: sanitizeHttpUrl(instUrl || (doi ? `https://doi.org/${doi}` : '')),
        fullTextUrl: isOa ? sanitizeHttpUrl(instUrl) : '',
        domain: inferDomain(keywords, ''),
        keywords,
        externalContactUrl: '',
      };
    })
    .filter((x): x is ExternalResearchPaper => x !== null);
}

async function fetchEuropePMC(q: string, year: string, limit: number): Promise<ExternalResearchPaper[]> {
  const queryText = year && /^\d{4}$/.test(year) ? `(${q}) AND PUB_YEAR:${year}` : q;
  const params = new URLSearchParams({
    query: queryText,
    format: 'json',
    pageSize: String(limit),
    resultType: 'core',
  });
  const res = await fetchWithTimeout(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params.toString()}`);
  if (!res.ok) throw new Error(`Europe PMC HTTP ${res.status}`);
  const data = (await res.json()) as {
    resultList?: {
      result?: Array<{
        id?: string;
        source?: string;
        title?: string;
        authorString?: string;
        abstractText?: string;
        firstPublicationDate?: string;
        pubYear?: string;
        journalTitle?: string;
        doi?: string;
        pubType?: string;
        isOpenAccess?: string;
        fullTextUrlList?: { fullTextUrl?: Array<{ url?: string; documentStyle?: string }> };
      }>;
    };
  };
  const items = Array.isArray(data.resultList?.result) ? data.resultList!.result! : [];
  return items
    .map((r): ExternalResearchPaper | null => {
      const title = stripHtml(r.title ?? '');
      if (!title) return null;
      const doi = normalizeDoi(r.doi);
      const isOa = r.isOpenAccess === 'Y';
      const srcCode = (r.source ?? 'MED').toUpperCase();
      const workType: ExternalResearchPaper['workType'] =
        srcCode === 'PPR' || (r.pubType ?? '').toLowerCase().includes('preprint')
          ? 'preprint'
          : 'peer-reviewed';
      const pdfUrl =
        r.fullTextUrlList?.fullTextUrl?.find((u) => (u.documentStyle ?? '').toLowerCase() === 'pdf')?.url ?? '';
      const pmcUrl = r.id ? `https://europepmc.org/article/${encodeURIComponent(srcCode)}/${encodeURIComponent(r.id)}` : '';
      return {
        id: `europepmc:${srcCode}:${r.id ?? doi ?? title.slice(0, 40)}`,
        source: 'europepmc',
        sourceLabel: 'Europe PMC',
        title,
        authors: (r.authorString ?? '')
          .split(',')
          .map((a) => a.trim().replace(/\.$/, ''))
          .filter(Boolean)
          .slice(0, 12),
        abstract: stripHtml(r.abstractText ?? '').slice(0, 1200),
        publicationDate: r.firstPublicationDate ?? r.pubYear ?? '',
        year: extractYear(r.pubYear ?? r.firstPublicationDate),
        venue: r.journalTitle ?? '',
        doi,
        workType,
        isOpenAccess: isOa,
        accessLabel: isOa ? 'Open Access' : 'Unknown',
        sourceUrl: sanitizeHttpUrl(pmcUrl || (doi ? `https://doi.org/${doi}` : '')),
        fullTextUrl: sanitizeHttpUrl(pdfUrl),
        domain: 'Healthcare Technology',
        keywords: [],
        externalContactUrl: '',
      };
    })
    .filter((x): x is ExternalResearchPaper => x !== null);
}

function extractXmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? stripHtml(m[1]) : '';
}

async function fetchArxiv(q: string, year: string, limit: number): Promise<ExternalResearchPaper[]> {
  const params = new URLSearchParams({
    search_query: `all:${q}`,
    start: '0',
    max_results: String(limit),
  });
  const res = await fetchWithTimeout(
    `https://export.arxiv.org/api/query?${params.toString()}`,
    { Accept: 'application/atom+xml', 'User-Agent': REQUEST_HEADERS['User-Agent'] }
  );
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? [];
  const parsed = entries
    .map((entry): ExternalResearchPaper | null => {
      const title = extractXmlTag(entry, 'title');
      if (!title) return null;
      const idUrl = extractXmlTag(entry, 'id');
      const published = extractXmlTag(entry, 'published').slice(0, 10);
      const summary = extractXmlTag(entry, 'summary').slice(0, 1200);
      const authors = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi))
        .map((m) => stripHtml(m[1]))
        .filter(Boolean)
        .slice(0, 12);
      const categories = Array.from(entry.matchAll(/<category[^>]*term="([^"]+)"/gi))
        .map((m) => m[1])
        .slice(0, 6);
      const pdfMatch = entry.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/i);
      const doiMatch = entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/i);
      const pubYear = extractYear(published);
      if (year && /^\d{4}$/.test(year) && pubYear !== Number(year)) return null;
      return {
        id: `arxiv:${idUrl || title.slice(0, 40)}`,
        source: 'arxiv',
        sourceLabel: 'arXiv',
        title,
        authors,
        abstract: summary,
        publicationDate: published,
        year: pubYear,
        venue: 'arXiv Preprint',
        doi: normalizeDoi(doiMatch ? stripHtml(doiMatch[1]) : ''),
        workType: 'preprint',
        isOpenAccess: true,
        accessLabel: 'Open Access',
        sourceUrl: sanitizeHttpUrl(idUrl),
        fullTextUrl: sanitizeHttpUrl(pdfMatch?.[1] ?? ''),
        domain: inferDomain(categories, ''),
        keywords: categories,
        externalContactUrl: '',
      };
    })
    .filter((x): x is ExternalResearchPaper => x !== null);
  return parsed;
}

async function fetchZenodo(q: string, year: string, limit: number): Promise<ExternalResearchPaper[]> {
  const params = new URLSearchParams({
    q: year && /^\d{4}$/.test(year) ? `${q} AND publication_date:[${year}-01-01 TO ${year}-12-31]` : q,
    type: 'publication',
    size: String(limit),
  });
  const headers: Record<string, string> = { ...REQUEST_HEADERS };
  const token = process.env['ZENODO_ACCESS_TOKEN']?.trim();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetchWithTimeout(`https://zenodo.org/api/records?${params.toString()}`, headers);
  if (!res.ok) throw new Error(`Zenodo HTTP ${res.status}`);
  const data = (await res.json()) as {
    hits?: {
      hits?: Array<{
        id?: number | string;
        doi?: string;
        doi_url?: string;
        links?: { self_html?: string; html?: string };
        metadata?: {
          title?: string;
          description?: string;
          publication_date?: string;
          access_right?: string;
          resource_type?: { type?: string; subtype?: string };
          creators?: Array<{ name?: string; orcid?: string }>;
          keywords?: string[];
          journal?: { title?: string };
        };
      }>;
    };
  };
  const hits = Array.isArray(data.hits?.hits) ? data.hits!.hits! : [];
  return hits
    .map((r): ExternalResearchPaper | null => {
      const title = stripHtml(r.metadata?.title ?? '');
      if (!title) return null;
      const doi = normalizeDoi(r.doi);
      const isOa = (r.metadata?.access_right ?? '').toLowerCase() === 'open';
      const subtype = (r.metadata?.resource_type?.subtype ?? '').toLowerCase();
      const workType: ExternalResearchPaper['workType'] = subtype.includes('preprint')
        ? 'preprint'
        : subtype.includes('article') || subtype.includes('conference')
        ? 'peer-reviewed'
        : 'other';
      const firstOrcid = r.metadata?.creators?.find((c) => c.orcid)?.orcid;
      const keywords = (r.metadata?.keywords ?? []).slice(0, 6);
      return {
        id: `zenodo:${r.id ?? doi ?? title.slice(0, 40)}`,
        source: 'zenodo',
        sourceLabel: 'Zenodo',
        title,
        authors: (r.metadata?.creators ?? []).map((c) => c.name ?? '').filter(Boolean).slice(0, 12),
        abstract: stripHtml(r.metadata?.description ?? '').slice(0, 1200),
        publicationDate: r.metadata?.publication_date ?? '',
        year: extractYear(r.metadata?.publication_date),
        venue: r.metadata?.journal?.title ?? 'Zenodo',
        doi,
        workType,
        isOpenAccess: isOa,
        accessLabel: isOa ? 'Open Access' : (r.metadata?.access_right ?? '').toLowerCase() === 'restricted' ? 'Restricted' : 'Unknown',
        sourceUrl: sanitizeHttpUrl(r.links?.self_html || r.links?.html || r.doi_url || ''),
        fullTextUrl: '',
        domain: inferDomain(keywords, ''),
        keywords,
        externalContactUrl: firstOrcid ? sanitizeHttpUrl(`https://orcid.org/${firstOrcid.replace(/^https?:\/\/orcid\.org\//i, '')}`) : '',
      };
    })
    .filter((x): x is ExternalResearchPaper => x !== null);
}

const SOURCE_LABELS: Record<LibrarySourceId, string> = {
  openalex: 'OpenAlex',
  crossref: 'Crossref',
  openaire: 'OpenAIRE Graph',
  europepmc: 'Europe PMC',
  arxiv: 'arXiv',
  zenodo: 'Zenodo',
};

export async function searchExternalResearchLibrary(params: {
  query: string;
  year?: string;
  source?: string;
  domain?: string;
  access?: string;
  perSourceLimit?: number;
}): Promise<ResearchLibraryResponse> {
  const query = (params.query || '').trim() || (params.domain && params.domain !== 'All' ? params.domain : 'machine learning healthcare');
  const year = (params.year ?? '').trim();
  const sourceFilter = (params.source ?? 'all').toLowerCase();
  const domain = (params.domain ?? 'All').trim() || 'All';
  const access = (params.access ?? 'all').toLowerCase();
  const limit = Math.min(12, Math.max(3, params.perSourceLimit ?? 6));

  const effectiveQuery =
    domain !== 'All' && !query.toLowerCase().includes(domain.toLowerCase())
      ? `${query} ${domain}`
      : query;

  const cacheKey = JSON.stringify({ q: effectiveQuery.toLowerCase(), year, sourceFilter, domain, access, limit });
  const hit = getCached(cacheKey);
  if (hit) return hit;

  const allSources: LibrarySourceId[] = ['openalex', 'crossref', 'openaire', 'europepmc', 'arxiv', 'zenodo'];
  const activeSources =
    sourceFilter !== 'all' && allSources.includes(sourceFilter as LibrarySourceId)
      ? [sourceFilter as LibrarySourceId]
      : allSources;

  const fetchers: Record<LibrarySourceId, () => Promise<ExternalResearchPaper[]>> = {
    openalex: () => fetchOpenAlex(effectiveQuery, year, limit),
    crossref: () => fetchCrossref(effectiveQuery, year, limit),
    openaire: () => fetchOpenAIRE(effectiveQuery, year, limit),
    europepmc: () => fetchEuropePMC(effectiveQuery, year, limit),
    arxiv: () => fetchArxiv(effectiveQuery, year, limit),
    zenodo: () => fetchZenodo(effectiveQuery, year, limit),
  };

  const settled = await Promise.allSettled(activeSources.map((id) => fetchers[id]()));
  const sources: LibrarySourceStatus[] = [];
  let combined: ExternalResearchPaper[] = [];

  settled.forEach((result, idx) => {
    const id = activeSources[idx];
    if (result.status === 'fulfilled') {
      combined = combined.concat(result.value);
      sources.push({
        id,
        label: SOURCE_LABELS[id],
        status: 'live',
        count: result.value.length,
      });
    } else {
      const msg = result.reason instanceof Error ? result.reason.message : 'Unavailable';
      const isTimeout = /abort|timeout/i.test(msg);
      sources.push({
        id,
        label: SOURCE_LABELS[id],
        status: isTimeout ? 'timeout' : 'unavailable',
        count: 0,
        note: isTimeout ? 'Timed out — other sources unaffected.' : msg,
      });
    }
  });

  if (access === 'open') {
    combined = combined.filter((item) => item.isOpenAccess);
  } else if (access === 'peer-reviewed') {
    combined = combined.filter((item) => item.workType === 'peer-reviewed');
  } else if (access === 'preprint') {
    combined = combined.filter((item) => item.workType === 'preprint');
  }

  // Deduplicate by normalized DOI where available
  const seenDois = new Set<string>();
  const deduped: ExternalResearchPaper[] = [];
  for (const item of combined) {
    const doiKey = item.doi.toLowerCase();
    if (doiKey && seenDois.has(doiKey)) continue;
    if (doiKey) seenDois.add(doiKey);
    deduped.push(item);
  }

  const payload: ResearchLibraryResponse = {
    query,
    year,
    source: sourceFilter,
    domain,
    access,
    totalResults: deduped.length,
    cached: false,
    items: deduped,
    sources,
  };

  if (deduped.length > 0) {
    setCached(cacheKey, payload);
  }
  return payload;
}

export async function lookupByDoi(rawDoi: string): Promise<ExternalResearchPaper | null> {
  const doi = normalizeDoi(rawDoi);
  if (!doi || !/^10\.\d{4,9}\/\S+$/i.test(doi)) return null;

  // Query Crossref and OpenAlex in parallel; return the richer genuine record
  const [crRes, oaRes] = await Promise.allSettled([
    fetchWithTimeout(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, REQUEST_HEADERS, 6000),
    fetchWithTimeout(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`, REQUEST_HEADERS, 6000),
  ]);

  let fromOa: ExternalResearchPaper | null = null;
  if (oaRes.status === 'fulfilled' && oaRes.value.ok) {
    const w = (await oaRes.value.json()) as {
      id?: string;
      title?: string;
      publication_date?: string;
      publication_year?: number;
      doi?: string;
      type?: string;
      abstract_inverted_index?: Record<string, number[]>;
      primary_location?: { landing_page_url?: string; pdf_url?: string; source?: { display_name?: string } };
      open_access?: { is_oa?: boolean; oa_url?: string };
      authorships?: Array<{ author?: { display_name?: string; orcid?: string } }>;
      concepts?: Array<{ display_name?: string }>;
    };
    const title = stripHtml(w.title ?? '');
    if (title) {
      const keywords = (w.concepts ?? []).map((c) => c.display_name ?? '').filter(Boolean).slice(0, 6);
      const isOa = Boolean(w.open_access?.is_oa);
      fromOa = {
        id: `openalex:${w.id ?? doi}`,
        source: 'openalex',
        sourceLabel: 'OpenAlex',
        title,
        authors: (w.authorships ?? []).map((a) => a.author?.display_name ?? '').filter(Boolean).slice(0, 12),
        abstract: reconstructOpenAlexAbstract(w.abstract_inverted_index),
        publicationDate: w.publication_date ?? '',
        year: w.publication_year ?? extractYear(w.publication_date),
        venue: w.primary_location?.source?.display_name ?? '',
        doi,
        workType: (w.type ?? '').toLowerCase().includes('preprint') ? 'preprint' : 'peer-reviewed',
        isOpenAccess: isOa,
        accessLabel: isOa ? 'Open Access' : 'Closed',
        sourceUrl: sanitizeHttpUrl(w.primary_location?.landing_page_url || `https://doi.org/${doi}`),
        fullTextUrl: sanitizeHttpUrl(w.primary_location?.pdf_url || w.open_access?.oa_url || ''),
        domain: inferDomain(keywords, ''),
        keywords,
        externalContactUrl: sanitizeHttpUrl(w.authorships?.find((a) => a.author?.orcid)?.author?.orcid ?? ''),
      };
    }
  }

  if (crRes.status === 'fulfilled' && crRes.value.ok) {
    const json = (await crRes.value.json()) as {
      message?: {
        DOI?: string;
        URL?: string;
        title?: string[];
        abstract?: string;
        type?: string;
        author?: Array<{ given?: string; family?: string; ORCID?: string }>;
        'container-title'?: string[];
        issued?: { 'date-parts'?: number[][] };
        subject?: string[];
      };
    };
    const m = json.message;
    const title = stripHtml(m?.title?.[0] ?? '');
    if (title) {
      const dp = m?.issued?.['date-parts']?.[0] ?? [];
      const pubDate = dp.length ? dp.map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, '0'))).join('-') : '';
      return {
        id: `crossref:${doi}`,
        source: fromOa ? fromOa.source : 'crossref',
        sourceLabel: fromOa ? 'Crossref & OpenAlex' : 'Crossref',
        title,
        authors: (m?.author ?? [])
          .map((a) => [a.given, a.family].filter(Boolean).join(' ').trim())
          .filter(Boolean)
          .slice(0, 12),
        abstract: stripHtml(m?.abstract ?? '') || fromOa?.abstract || '',
        publicationDate: pubDate || fromOa?.publicationDate || '',
        year: dp[0] ?? fromOa?.year ?? null,
        venue: m?.['container-title']?.[0] || fromOa?.venue || '',
        doi,
        workType: (m?.type ?? '').toLowerCase().includes('posted-content') ? 'preprint' : 'peer-reviewed',
        isOpenAccess: fromOa?.isOpenAccess ?? false,
        accessLabel: fromOa?.accessLabel ?? 'Unknown',
        sourceUrl: sanitizeHttpUrl(m?.URL || `https://doi.org/${doi}`),
        fullTextUrl: fromOa?.fullTextUrl ?? '',
        domain: fromOa?.domain || inferDomain(m?.subject ?? [], ''),
        keywords: (m?.subject?.length ? m.subject : fromOa?.keywords ?? []).slice(0, 6),
        externalContactUrl: sanitizeHttpUrl(m?.author?.find((a) => a.ORCID)?.ORCID ?? '') || fromOa?.externalContactUrl || '',
      };
    }
  }

  return fromOa;
}
