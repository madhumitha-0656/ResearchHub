import { useMemo, useState } from 'react';
import { Plus, Search, Trash2, Edit3 } from 'lucide-react';
import { RESEARCH_DOMAINS, type PublicationItem } from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { formatDate } from '../../utils/format.ts';
import {
  ConfirmModal,
  EmptyState,
  PageHeader,
  SampleMarker,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

export function PublicationsView({
  publications,
  onRefresh,
  notify,
}: {
  publications: PublicationItem[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PublicationItem | null>(null);

  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [venueType, setVenueType] = useState('Journal Article');
  const [publishedDate, setPublishedDate] = useState(new Date().toISOString().slice(0, 10));
  const [doi, setDoi] = useState('');
  const [authorsText, setAuthorsText] = useState('');
  const [domain, setDomain] = useState<string>(RESEARCH_DOMAINS[0]);
  const [citationCount, setCitationCount] = useState('0');
  const [abstract, setAbstract] = useState('');
  const [busy, setBusy] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setVenue('');
    setVenueType('Journal Article');
    setPublishedDate(new Date().toISOString().slice(0, 10));
    setDoi('');
    setAuthorsText('');
    setDomain(RESEARCH_DOMAINS[0]);
    setCitationCount('0');
    setAbstract('');
    setShowForm(false);
  };

  const startEdit = (pub: PublicationItem) => {
    setEditingId(pub.id);
    setTitle(pub.title);
    setVenue(pub.venue);
    setVenueType(pub.venueType);
    setPublishedDate(pub.publishedDate);
    setDoi(pub.doi);
    setAuthorsText(pub.authorsText);
    setDomain(pub.domain);
    setCitationCount(String(pub.citationCount ?? 0));
    setAbstract(pub.abstract);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return publications
      .filter((p) => domainFilter === 'All' || p.domain === domainFilter)
      .filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.venue.toLowerCase().includes(q) ||
          p.doi.toLowerCase().includes(q) ||
          p.authorsText.toLowerCase().includes(q)
      );
  }, [publications, search, domainFilter]);

  const totalCitations = publications.reduce((sum, p) => sum + (p.citationCount || 0), 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        title,
        venue,
        venueType,
        publishedDate,
        doi,
        authorsText,
        domain,
        citationCount: Number(citationCount) || 0,
        abstract,
      };
      if (editingId) {
        await apiRequest(`/api/publications/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        notify('success', 'Publication record updated.');
      } else {
        await apiRequest('/api/publications', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('success', 'Publication added to your scholarly record.');
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save publication.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/publications/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await onRefresh();
      notify('success', 'Publication record deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete publication.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Publications"
        description={`${publications.length} published works · ${totalCitations} recorded citations across peer-reviewed journals and conferences.`}
        actions={
          <button
            type="button"
            onClick={() => {
              if (showForm) resetForm();
              else setShowForm(true);
            }}
            className={primaryBtnClass}
          >
            <Plus className="w-4 h-4" />
            <span>{showForm ? 'Close Form' : 'Record Publication'}</span>
          </button>
        }
      />

      {showForm ? (
        <form onSubmit={handleSave} className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
          <h2 className="text-[15.5px] font-semibold text-[#202A36]">
            {editingId ? 'Edit Publication Record' : 'Add Publication Record'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className={labelClass}>Title *</label>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Venue / Journal *</label>
              <input required value={venue} onChange={(e) => setVenue(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Venue Type *</label>
              <select value={venueType} onChange={(e) => setVenueType(e.target.value)} className={inputClass}>
                <option value="Journal Article">Journal Article</option>
                <option value="Conference Paper">Conference Paper</option>
                <option value="Symposium Paper">Symposium Paper</option>
                <option value="Book Chapter">Book Chapter</option>
                <option value="Technical Report">Technical Report</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Authors *</label>
              <input required value={authorsText} onChange={(e) => setAuthorsText(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Domain *</label>
              <select value={domain} onChange={(e) => setDomain(e.target.value)} className={inputClass}>
                {RESEARCH_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass}>Published Date *</label>
              <input required type="date" value={publishedDate} onChange={(e) => setPublishedDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>DOI (optional)</label>
              <input value={doi} onChange={(e) => setDoi(e.target.value)} className={inputClass} placeholder="10.1145/..." />
            </div>
            <div>
              <label className={labelClass}>Citation count</label>
              <input type="number" min={0} value={citationCount} onChange={(e) => setCitationCount(e.target.value)} className={inputClass} />
            </div>
            <div className="md:col-span-2">
              <label className={labelClass}>Abstract</label>
              <textarea rows={3} value={abstract} onChange={(e) => setAbstract(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={resetForm} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" disabled={busy} className={primaryBtnClass}>
              {busy ? 'Saving…' : editingId ? 'Update Publication' : 'Save Publication'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, venue, author, or DOI..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          aria-label="Filter publications by domain"
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          className={`${inputClass} sm:w-56`}
        >
          <option value="All">All domains</option>
          {RESEARCH_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No publications match your search"
          description="Record your published journal articles and conference papers to build your scholarly bibliography."
        />
      ) : (
        <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
          {filtered.map((pub) => (
            <article key={pub.id} className="p-5 hover:bg-[#FAFBFD] transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                    <span>{pub.venueType}</span>
                    <span aria-hidden="true">·</span>
                    <span>{pub.domain}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatDate(pub.publishedDate)}</span>
                    {pub.isSample ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <SampleMarker />
                      </>
                    ) : null}
                  </div>
                  <h2 className="mt-1 text-[16px] font-semibold text-[#202A36] leading-snug">
                    {pub.title}
                  </h2>
                  <p className="mt-1 text-[13px] text-[#5B6472]">
                    {pub.authorsText} — <span className="italic">{pub.venue}</span>
                  </p>
                  {pub.abstract ? (
                    <p className="mt-2 text-[13px] text-[#5B6472] leading-relaxed max-w-3xl">
                      {pub.abstract}
                    </p>
                  ) : null}
                  {pub.doi ? (
                    <p className="mt-2 text-[12px] font-mono text-[#334E70]">DOI: {pub.doi}</p>
                  ) : null}
                </div>

                <div className="shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-3">
                  <div className="sm:text-right">
                    <p className="text-[20px] font-semibold text-[#202A36] tabular-nums leading-none">
                      {pub.citationCount}
                    </p>
                    <p className="text-[11.5px] text-[#737B87] mt-1">Citations</p>
                  </div>
                  <div className="flex items-center gap-2 text-[12px]">
                    <button
                      type="button"
                      onClick={() => startEdit(pub)}
                      className="inline-flex items-center gap-1 text-[#334E70] hover:underline cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(pub)}
                      className="inline-flex items-center gap-1 text-[#737B87] hover:text-[#993838] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Delete publication?"
        message={`Remove "${deleteTarget?.title ?? ''}" from your publications bibliography?`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
