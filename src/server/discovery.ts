export interface ExternalDatasetResult {
  id: string;
  source: 'openaire' | 'zenodo';
  sourceLabel: string;
  title: string;
  description: string;
  creators: string[];
  institution: string;
  domain: string;
  keywords: string[];
  publicationDate: string;
  license: string;
  accessType: 'Open' | 'Restricted' | 'Embargoed' | 'Closed' | 'Unknown';
  doi: string;
  sourceUrl: string;
}

export interface DiscoverySourceStatus {
  id: 'openaire' | 'zenodo';
  label: string;
  status: 'live' | 'unavailable';
  count: number;
  note?: string;
}

export interface DatasetDiscoveryResponse {
  query: string;
  domain: string;
  page: number;
  pageSize: number;
  totalEstimate: number;
  items: ExternalDatasetResult[];
  sources: DiscoverySourceStatus[];
}

const REQUEST_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'ResearchHub-Academic-Portal/1.0',
};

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

function sanitizeExternalUrl(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function normalizeAccessType(raw: string | undefined | null): ExternalDatasetResult['accessType'] {
  const val = (raw ?? '').toLowerCase();
  if (val.includes('open')) return 'Open';
  if (val.includes('embargo')) return 'Embargoed';
  if (val.includes('restricted')) return 'Restricted';
  if (val.includes('closed')) return 'Closed';
  return 'Unknown';
}

function inferDomain(keywords: string[], fallbackDomain: string, subjects: string[] = []): string {
  if (fallbackDomain && fallbackDomain !== 'All') return fallbackDomain;
  const hay = [...subjects, ...keywords].join(' ').toLowerCase();
  if (/health|clinic|medic|biomed|patient|epidemi|cancer|sepsis/.test(hay)) return 'Healthcare Technology';
  if (/cyber|security|privacy|encrypt|intrusion|malware|crypto/.test(hay)) return 'Cybersecurity';
  if (/nlp|language|text|corpus|linguist|translation|bert/.test(hay)) return 'Natural Language Processing';
  if (/vision|image|microscop|imaging|segment|object detect/.test(hay)) return 'Computer Vision';
  if (/climate|air|water|soil|enviro|ecology|sensor|biodiv|ocean/.test(hay)) return 'Environmental Science';
  if (/machine learning|neural|deep learn|artificial intelligence|ai\b/.test(hay)) return 'Artificial Intelligence';
  return subjects[0] || 'Data Science';
}

interface OpenAIREProduct {
  id?: string;
  mainTitle?: string;
  descriptions?: string[];
  publicationDate?: string;
  publisher?: string;
  authors?: Array<{ fullName?: string; name?: string; surname?: string }>;
  organizations?: Array<{ legalName?: string; legalShortName?: string }>;
  subjects?: Array<{ subject?: { scheme?: string; value?: string } }>;
  bestAccessRight?: { label?: string };
  pids?: Array<{ scheme?: string; value?: string }>;
  instances?: Array<{
    urls?: string[];
    license?: string;
    accessRight?: { label?: string };
    hostedBy?: { value?: string };
  }>;
}

interface ZenodoRecord {
  id?: number | string;
  doi?: string;
  doi_url?: string;
  links?: { self_html?: string; html?: string };
  metadata?: {
    title?: string;
    description?: string;
    publication_date?: string;
    creators?: Array<{ name?: string; affiliation?: string }>;
    keywords?: string[];
    subjects?: Array<{ term?: string }>;
    license?: { id?: string };
    access_right?: string;
  };
}

async function fetchOpenAIRE(
  searchTerm: string,
  domain: string,
  page: number,
  pageSize: number
): Promise<{ items: ExternalDatasetResult[]; total: number; status: DiscoverySourceStatus }> {
  const url = new URL('https://api.openaire.eu/graph/v2/researchProducts');
  url.searchParams.set('type', 'dataset');
  url.searchParams.set('search', searchTerm);
  url.searchParams.set('page', String(page));
  url.searchParams.set('pageSize', String(pageSize));

  try {
    const res = await fetch(url.toString(), {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      return {
        items: [],
        total: 0,
        status: {
          id: 'openaire',
          label: 'OpenAIRE Graph',
          status: 'unavailable',
          count: 0,
          note: `Repository returned HTTP ${res.status}.`,
        },
      };
    }

    const data = (await res.json()) as {
      header?: { numFound?: number };
      results?: OpenAIREProduct[];
    };
    const results = Array.isArray(data.results) ? data.results : [];

    const items: ExternalDatasetResult[] = results.map((rec, idx) => {
      const doiObj = (rec.pids ?? []).find((p) => (p.scheme ?? '').toLowerCase() === 'doi');
      const doi = doiObj?.value ?? '';
      const rawUrl =
        rec.instances?.find((i) => Array.isArray(i.urls) && i.urls.length > 0)?.urls?.[0] ??
        (doi ? `https://doi.org/${doi}` : `https://explore.openaire.eu/search/dataset?pid=${encodeURIComponent(rec.id ?? '')}`);

      const fosSubjects = (rec.subjects ?? [])
        .filter((s) => (s.subject?.scheme ?? '').toUpperCase() === 'FOS' && s.subject?.value)
        .map((s) => String(s.subject!.value));

      const keywords = (rec.subjects ?? [])
        .filter((s) => (s.subject?.scheme ?? '').toLowerCase() === 'keyword' && s.subject?.value)
        .map((s) => String(s.subject!.value))
        .filter((k) => k.length > 1 && !/^\d+$/.test(k))
        .slice(0, 8);

      const creators = (rec.authors ?? [])
        .map((a) => a.fullName || [a.name, a.surname].filter(Boolean).join(' '))
        .filter(Boolean)
        .slice(0, 5) as string[];

      const orgName =
        rec.organizations?.find((o) => o.legalName)?.legalName ||
        rec.publisher ||
        rec.instances?.find((i) => i.hostedBy?.value && i.hostedBy.value !== 'Unknown Repository')?.hostedBy?.value ||
        'Not specified by source';

      const license =
        rec.instances?.find((i) => i.license)?.license || 'See original record';

      const description = stripHtml(rec.descriptions?.[0] ?? '').slice(0, 420);

      return {
        id: `openaire:${rec.id ?? idx}`,
        source: 'openaire',
        sourceLabel: 'OpenAIRE Graph',
        title: stripHtml(rec.mainTitle ?? 'Untitled dataset'),
        description: description || 'No abstract description provided by source repository.',
        creators: creators.length ? creators : ['Creator not listed'],
        institution: orgName,
        domain: inferDomain(keywords, domain, fosSubjects),
        keywords,
        publicationDate: rec.publicationDate ?? '',
        license,
        accessType: normalizeAccessType(rec.bestAccessRight?.label ?? rec.instances?.[0]?.accessRight?.label),
        doi,
        sourceUrl: sanitizeExternalUrl(rawUrl),
      };
    });

    return {
      items: items.filter((item) => Boolean(item.sourceUrl)),
      total: Number(data.header?.numFound ?? items.length),
      status: {
        id: 'openaire',
        label: 'OpenAIRE Graph',
        status: 'live',
        count: items.length,
      },
    };
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Timed out while contacting OpenAIRE Graph API.'
        : 'Unable to reach OpenAIRE Graph API right now.';
    return {
      items: [],
      total: 0,
      status: {
        id: 'openaire',
        label: 'OpenAIRE Graph',
        status: 'unavailable',
        count: 0,
        note: reason,
      },
    };
  }
}

async function fetchZenodo(
  searchTerm: string,
  domain: string,
  page: number,
  pageSize: number
): Promise<{ items: ExternalDatasetResult[]; total: number; status: DiscoverySourceStatus }> {
  const url = new URL('https://zenodo.org/api/records');
  url.searchParams.set('type', 'dataset');
  url.searchParams.set('q', searchTerm);
  url.searchParams.set('page', String(page));
  url.searchParams.set('size', String(pageSize));

  const headers: Record<string, string> = { ...REQUEST_HEADERS };
  const zenodoToken = process.env['ZENODO_ACCESS_TOKEN'];
  if (zenodoToken && zenodoToken.trim().length > 0) {
    headers['Authorization'] = `Bearer ${zenodoToken.trim()}`;
  }

  try {
    const res = await fetch(url.toString(), {
      headers,
      signal: AbortSignal.timeout(7000),
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok || !contentType.includes('json')) {
      return {
        items: [],
        total: 0,
        status: {
          id: 'zenodo',
          label: 'Zenodo',
          status: 'unavailable',
          count: 0,
          note: res.status === 429 ? 'Zenodo rate limit reached; try again shortly.' : `Zenodo returned HTTP ${res.status}.`,
        },
      };
    }

    const data = (await res.json()) as {
      hits?: { total?: number; hits?: ZenodoRecord[] };
    };
    const hits = Array.isArray(data.hits?.hits) ? data.hits!.hits! : [];

    const items: ExternalDatasetResult[] = hits.map((rec, idx) => {
      const meta = rec.metadata ?? {};
      const creators = (meta.creators ?? []).map((c) => c.name ?? '').filter(Boolean).slice(0, 5);
      const institution =
        (meta.creators ?? []).find((c) => c.affiliation)?.affiliation || 'Not specified by source';
      const keywords = (meta.keywords ?? []).map((k) => k.trim()).filter(Boolean).slice(0, 8);
      const subjects = (meta.subjects ?? []).map((s) => s.term ?? '').filter(Boolean);
      const rawUrl = rec.doi_url || rec.links?.self_html || rec.links?.html || '';

      return {
        id: `zenodo:${rec.id ?? idx}`,
        source: 'zenodo',
        sourceLabel: 'Zenodo',
        title: stripHtml(meta.title ?? 'Untitled dataset'),
        description:
          stripHtml(meta.description ?? '').slice(0, 420) ||
          'No abstract description provided by source repository.',
        creators: creators.length ? creators : ['Creator not listed'],
        institution,
        domain: inferDomain(keywords, domain, subjects),
        keywords,
        publicationDate: meta.publication_date ?? '',
        license: meta.license?.id ? meta.license.id.toUpperCase() : 'See original record',
        accessType: normalizeAccessType(meta.access_right),
        doi: rec.doi ?? '',
        sourceUrl: sanitizeExternalUrl(rawUrl),
      };
    });

    return {
      items: items.filter((item) => Boolean(item.sourceUrl)),
      total: Number(data.hits?.total ?? items.length),
      status: {
        id: 'zenodo',
        label: 'Zenodo',
        status: 'live',
        count: items.length,
      },
    };
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Timed out while contacting Zenodo public API.'
        : 'Unable to reach Zenodo public API right now.';
    return {
      items: [],
      total: 0,
      status: {
        id: 'zenodo',
        label: 'Zenodo',
        status: 'unavailable',
        count: 0,
        note: reason,
      },
    };
  }
}

export async function searchExternalDatasets(params: {
  query: string;
  domain: string;
  source: 'all' | 'openaire' | 'zenodo';
  access: 'all' | 'open' | 'restricted' | 'closed';
  page: number;
  pageSize: number;
}): Promise<DatasetDiscoveryResponse> {
  const effectiveSearch = [
    params.query.trim(),
    params.domain && params.domain !== 'All' ? params.domain : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim() || 'open science';

  const perSourceSize = params.source === 'all' ? Math.max(4, Math.ceil(params.pageSize / 2)) : params.pageSize;

  const jobs: Array<Promise<{ items: ExternalDatasetResult[]; total: number; status: DiscoverySourceStatus }>> = [];
  if (params.source === 'all' || params.source === 'openaire') {
    jobs.push(fetchOpenAIRE(effectiveSearch, params.domain, params.page, perSourceSize));
  }
  if (params.source === 'all' || params.source === 'zenodo') {
    jobs.push(fetchZenodo(effectiveSearch, params.domain, params.page, perSourceSize));
  }

  const settled = await Promise.all(jobs);
  let combined = settled.flatMap((s) => s.items);

  if (params.access !== 'all') {
    combined = combined.filter((item) => item.accessType.toLowerCase() === params.access);
  }

  const totalEstimate = settled.reduce((acc, s) => acc + s.total, 0);

  return {
    query: params.query.trim(),
    domain: params.domain,
    page: params.page,
    pageSize: params.pageSize,
    totalEstimate,
    items: combined,
    sources: settled.map((s) => s.status),
  };
}
