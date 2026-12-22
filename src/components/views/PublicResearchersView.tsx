import { useEffect, useState } from 'react';
import { ArrowLeft, Search, User, X } from 'lucide-react';
import {
  RESEARCH_DOMAINS,
  type DirectoryResearcher,
  type PublicResearcherProfile,
} from '../../types/research.ts';
import { Avatar, EmptyState, PageHeader, inputClass, secondaryBtnClass } from '../ui/Primitives.tsx';

export function PublicResearchersView({ onBackToAuth }: { onBackToAuth: () => void }) {
  const [researchers, setResearchers] = useState<DirectoryResearcher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState('All');

  const [selectedProfile, setSelectedProfile] = useState<PublicResearcherProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const loadPublic = async (searchText: string, selectedDomain: string) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (searchText.trim()) params.set('q', searchText.trim());
      if (selectedDomain && selectedDomain !== 'All') params.set('domain', selectedDomain);
      const res = await fetch(`/api/public/researchers?${params.toString()}`);
      if (!res.ok) throw new Error('Unable to load public researcher directory.');
      const data = (await res.json()) as DirectoryResearcher[];
      setResearchers(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPublic('', 'All');
  }, []);

  const openProfile = async (userId: number) => {
    setProfileLoading(true);
    setSelectedProfile(null);
    try {
      const res = await fetch(`/api/public/researchers/${userId}`);
      if (!res.ok) throw new Error('This profile is not publicly accessible.');
      const data = (await res.json()) as PublicResearcherProfile;
      setSelectedProfile(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open profile.');
    } finally {
      setProfileLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <header className="bg-white border-b border-[#E7E9ED]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onBackToAuth} className={secondaryBtnClass}>
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Sign In</span>
            </button>
          </div>
          <span className="text-[12.5px] text-[#737B87]">Public Directory · Opted-in Profiles Only</span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <PageHeader
          title="Public Researcher Directory"
          description="Browse registered researchers who have explicitly set their profile visibility to Public. Private accounts, phone numbers, and unpublished work are never shown."
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadPublic(query, domain);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by researcher name, institution, or research interest..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            aria-label="Filter by domain"
            value={domain}
            onChange={(e) => {
              const next = e.target.value;
              setDomain(next);
              void loadPublic(query, next);
            }}
            className={`${inputClass} sm:w-56`}
          >
            <option value="All">All domains</option>
            {RESEARCH_DOMAINS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <button type="submit" className={secondaryBtnClass}>Search</button>
        </form>

        {error ? (
          <div className="px-4 py-3 rounded-md border border-[#E6C7C7] bg-[#FAF0F0] text-[13px] text-[#993838]">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="bg-white border border-[#E7E9ED] rounded-md p-10 text-center text-[13.5px] text-[#737B87]">
            Loading public researcher profiles…
          </div>
        ) : researchers.length === 0 ? (
          <EmptyState
            title="No public researcher profiles yet"
            description="Only registered researchers who change their profile visibility to Public in Settings appear here. No fake accounts are prepopulated."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {researchers.map((person) => (
              <article
                key={person.id}
                className="bg-white border border-[#E7E9ED] rounded-md p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <Avatar src={person.avatarUrl} name={person.fullName} size="lg" />
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-[#202A36]">{person.fullName}</h3>
                    {person.designation ? (
                      <p className="text-[12.5px] text-[#5B6472]">{person.designation}</p>
                    ) : null}
                    <p className="text-[12px] text-[#737B87]">
                      {[person.institution, person.department].filter(Boolean).join(' · ') || 'Affiliation not specified'}
                    </p>
                    {person.biography ? (
                      <p className="mt-2 text-[12.5px] text-[#202A36] leading-relaxed line-clamp-3">
                        {person.biography}
                      </p>
                    ) : null}
                    {person.interests ? (
                      <p className="mt-2 text-[12px] text-[#5B6472]">
                        <span className="font-medium text-[#202A36]">Interests:</span> {person.interests}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[11.5px] font-mono text-[#737B87] tabular-nums">
                      {person.orcidId ? `ORCID ${person.orcidId} · ` : ''}
                      {person.publicationsCount} publications
                    </p>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#E7E9ED] flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[#4B8B83] font-medium">{person.domain}</span>
                  <button
                    type="button"
                    onClick={() => void openProfile(person.userId ?? person.id)}
                    className={secondaryBtnClass}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>View Public Profile</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {(profileLoading || selectedProfile) ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#202A36]/40"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-white border border-[#E7E9ED] rounded-md shadow-lg">
            <div className="px-6 py-4 border-b border-[#E7E9ED] flex items-start justify-between gap-4">
              {selectedProfile ? (
                <div className="flex items-center gap-3.5">
                  <Avatar src={selectedProfile.avatarUrl} name={selectedProfile.fullName} size="lg" />
                  <div>
                    <h2 className="text-[17px] font-semibold text-[#202A36]">{selectedProfile.fullName}</h2>
                    <p className="text-[13px] text-[#5B6472]">{selectedProfile.designation || 'Researcher'}</p>
                  </div>
                </div>
              ) : (
                <span className="text-[14px] text-[#5B6472]">Loading profile…</span>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedProfile(null);
                  setProfileLoading(false);
                }}
                className="p-1 text-[#737B87] hover:text-[#202A36] cursor-pointer"
                aria-label="Close profile dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {selectedProfile ? (
              <div className="p-6 space-y-5 text-[13.5px]">
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
                  <div>
                    <dt className="text-[#737B87]">Institution</dt>
                    <dd className="text-[#202A36] font-medium mt-0.5">{selectedProfile.institution || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[#737B87]">Department</dt>
                    <dd className="text-[#202A36] font-medium mt-0.5">{selectedProfile.department || '—'}</dd>
                  </div>
                  {selectedProfile.email ? (
                    <div>
                      <dt className="text-[#737B87]">Public Email</dt>
                      <dd className="text-[#202A36] font-mono text-[12.5px] mt-0.5">{selectedProfile.email}</dd>
                    </div>
                  ) : null}
                  {selectedProfile.orcidId ? (
                    <div>
                      <dt className="text-[#737B87]">ORCID iD</dt>
                      <dd className="text-[#202A36] font-mono text-[12.5px] mt-0.5">{selectedProfile.orcidId}</dd>
                    </div>
                  ) : null}
                </dl>

                {selectedProfile.biography ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-1">Academic Biography</h3>
                    <p className="text-[#5B6472] leading-relaxed">{selectedProfile.biography}</p>
                  </div>
                ) : null}

                {selectedProfile.interests ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-1">Research Interests</h3>
                    <p className="text-[#5B6472]">{selectedProfile.interests}</p>
                  </div>
                ) : null}

                {selectedProfile.qualifications.length > 0 ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-2">Academic Qualifications</h3>
                    <ul className="divide-y divide-[#E7E9ED] border border-[#E7E9ED] rounded-md">
                      {selectedProfile.qualifications.map((q) => (
                        <li key={q.id} className="px-3.5 py-2.5 text-[12.5px]">
                          <p className="font-medium text-[#202A36]">{q.degree} in {q.field}</p>
                          <p className="text-[#737B87]">{q.institution} · {q.year}{q.honors ? ` · ${q.honors}` : ''}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {selectedProfile.publications.length > 0 ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-2">
                      Publications ({selectedProfile.publications.length})
                    </h3>
                    <ul className="divide-y divide-[#E7E9ED] border border-[#E7E9ED] rounded-md">
                      {selectedProfile.publications.map((pub) => (
                        <li key={pub.id} className="px-3.5 py-2.5 text-[12.5px]">
                          <p className="font-medium text-[#202A36]">{pub.title}</p>
                          <p className="text-[#737B87]">
                            {pub.venue} · {pub.publishedDate}{pub.doi ? ` · DOI ${pub.doi}` : ''}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="pt-3 border-t border-[#E7E9ED] flex items-center justify-end gap-2">
                  <button type="button" onClick={onBackToAuth} className={secondaryBtnClass}>
                    Sign in to Collaborate
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
