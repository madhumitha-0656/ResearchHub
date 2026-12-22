import { useState } from 'react';
import { Plus, Trash2, Camera } from 'lucide-react';
import type {
  PublicationItem,
  ResearcherProfile,
} from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { formatDate } from '../../utils/format.ts';
import {
  Avatar,
  ConfirmModal,
  PageHeader,
  SampleMarker,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

const ORCID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

export function ProfileView({
  profile,
  publications,
  projectCount,
  paperCount,
  datasetCount,
  collaborationCount,
  onRefresh,
  notify,
}: {
  profile: ResearcherProfile | null;
  publications: PublicationItem[];
  projectCount: number;
  paperCount: number;
  datasetCount: number;
  collaborationCount: number;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [deleteQualId, setDeleteQualId] = useState<number | null>(null);

  const [form, setForm] = useState({
    fullName: profile?.fullName ?? '',
    designation: profile?.designation ?? '',
    contactPhone: profile?.contactPhone ?? '',
    institution: profile?.institution ?? '',
    department: profile?.department ?? '',
    orcidId: profile?.orcidId ?? '',
    biography: profile?.biography ?? '',
    researchInterests: profile?.researchInterests ?? '',
    researchDomains: profile?.researchDomains ?? '',
    skills: profile?.skills ?? '',
    experience: profile?.experience ?? '',
  });

  const [addingQual, setAddingQual] = useState(false);
  const [qualForm, setQualForm] = useState({
    degree: '',
    field: '',
    institution: '',
    year: '',
    honors: '',
  });

  if (!profile) {
    return null;
  }

  const totalCitations = publications.reduce((sum, p) => sum + (p.citationCount || 0), 0);

  const startEditing = () => {
    setForm({
      fullName: profile.fullName,
      designation: profile.designation,
      contactPhone: profile.contactPhone,
      institution: profile.institution,
      department: profile.department,
      orcidId: profile.orcidId,
      biography: profile.biography,
      researchInterests: profile.researchInterests,
      researchDomains: profile.researchDomains,
      skills: profile.skills,
      experience: profile.experience,
    });
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.fullName.trim().length < 2) {
      notify('error', 'Full name must be at least 2 characters.');
      return;
    }
    if (form.orcidId.trim() && !ORCID_REGEX.test(form.orcidId.trim())) {
      notify('error', 'ORCID iD must match the format 0000-0000-0000-0000.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      setEditing(false);
      await onRefresh();
      notify('success', 'Researcher profile updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarChange = async (file: File | null) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      notify('error', 'Profile picture must be 2 MB or smaller.');
      return;
    }
    setPhotoBusy(true);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      await apiRequest('/api/profile/avatar', { method: 'POST', body: fd });
      await onRefresh();
      notify('success', 'Profile picture updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update profile picture.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setPhotoBusy(true);
    try {
      await apiRequest('/api/profile/avatar', { method: 'DELETE' });
      await onRefresh();
      notify('success', 'Profile picture removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to remove profile picture.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleAddQualification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(qualForm.year.trim())) {
      notify('error', 'Graduation year must be a 4-digit year (e.g., 2020).');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/profile/qualifications', {
        method: 'POST',
        body: JSON.stringify(qualForm),
      });
      setQualForm({ degree: '', field: '', institution: '', year: '', honors: '' });
      setAddingQual(false);
      await onRefresh();
      notify('success', 'Academic qualification added.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to add qualification.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteQualification = async () => {
    if (!deleteQualId) return;
    setBusy(true);
    try {
      await apiRequest(`/api/profile/qualifications/${deleteQualId}`, { method: 'DELETE' });
      setDeleteQualId(null);
      await onRefresh();
      notify('success', 'Qualification removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to remove qualification.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Researcher Profile"
        description="Maintain your academic affiliation, ORCID identity, profile photograph, qualifications, and publication history."
        actions={
          !editing ? (
            <button type="button" onClick={startEditing} className={primaryBtnClass}>
              Edit Profile
            </button>
          ) : undefined
        }
      />

      {/* Profile Header & Photo Upload */}
      <section className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex flex-col items-center gap-2 shrink-0">
              <Avatar src={profile.avatarUrl} name={profile.fullName} size="xl" />
              <div className="flex items-center gap-2 text-[11.5px]">
                <label className="inline-flex items-center gap-1 text-[#334E70] font-medium hover:underline cursor-pointer">
                  <Camera className="w-3 h-3" />
                  <span>{photoBusy ? 'Saving…' : 'Upload'}</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    disabled={photoBusy}
                    onChange={(e) => void handleAvatarChange(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
                {profile.avatarUrl ? (
                  <>
                    <span aria-hidden="true" className="text-[#D4D8DF]">·</span>
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => void handleRemoveAvatar()}
                      className="text-[#737B87] hover:text-[#993838] cursor-pointer"
                    >
                      Remove
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            <div>
              <h2 className="text-[20px] font-semibold text-[#202A36]">{profile.fullName}</h2>
              <p className="text-[13.5px] text-[#5B6472]">{profile.designation}</p>
              <p className="text-[13px] text-[#737B87]">
                {profile.institution}
                {profile.department ? ` · ${profile.department}` : ''}
              </p>
              <p className="mt-1 text-[12px] font-mono text-[#334E70]">
                {profile.email}
                {profile.contactPhone ? ` · ${profile.contactPhone}` : ''}
              </p>
              {profile.orcidId ? (
                <p className="text-[12px] font-mono text-[#5B6472] mt-0.5">
                  ORCID {profile.orcidId}
                </p>
              ) : null}
            </div>
          </div>

          <div className="w-full md:w-64 shrink-0 space-y-2">
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="text-[#5B6472]">Profile completion</span>
              <span className="font-mono tabular-nums font-semibold text-[#202A36]">
                {profile.completionPercent}%
              </span>
            </div>
            <div className="h-2 bg-[#ECEEF2] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#4B8B83] rounded-full transition-all"
                style={{ width: `${profile.completionPercent}%` }}
              />
            </div>
            <p className="text-[11.5px] text-[#737B87]">
              Complete all fields and add at least one qualification to reach 100%.
            </p>
          </div>
        </div>

        {/* Research Contribution Summary Strip */}
        <div className="pt-5 border-t border-[#E7E9ED] grid grid-cols-2 sm:grid-cols-5 gap-4">
          {[
            { label: 'Projects', value: projectCount },
            { label: 'Research Papers', value: paperCount },
            { label: 'Publications', value: publications.length },
            { label: 'Total Citations', value: totalCitations },
            { label: 'Collaborations', value: collaborationCount },
          ].map((stat) => (
            <div key={stat.label}>
              <p className="text-[12px] text-[#737B87]">{stat.label}</p>
              <p className="mt-0.5 text-[20px] font-semibold text-[#202A36] tabular-nums">{stat.value}</p>
            </div>
          ))}
        </div>
      </section>

      {editing ? (
        <form onSubmit={handleSave} className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Full name *</label>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Academic title / designation</label>
              <input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Institution or university</label>
              <input value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Department</label>
              <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Contact phone</label>
              <input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>ORCID iD (0000-0000-0000-0000)</label>
              <input value={form.orcidId} onChange={(e) => setForm({ ...form, orcidId: e.target.value })} className={inputClass} placeholder="0000-0002-8491-3048" />
            </div>
            <div className="md:col-span-2">
              <label className={labelClass}>Professional biography</label>
              <textarea rows={3} value={form.biography} onChange={(e) => setForm({ ...form, biography: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Research interests</label>
              <input value={form.researchInterests} onChange={(e) => setForm({ ...form, researchInterests: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Research domains</label>
              <input value={form.researchDomains} onChange={(e) => setForm({ ...form, researchDomains: e.target.value })} className={inputClass} />
            </div>
            <div className="md:col-span-2">
              <label className={labelClass}>Skills & expertise</label>
              <input value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} className={inputClass} />
            </div>
            <div className="md:col-span-2">
              <label className={labelClass}>Professional experience</label>
              <textarea rows={3} value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })} className={inputClass} />
            </div>
          </div>
          <div className="pt-4 border-t border-[#E7E9ED] flex justify-end gap-2.5">
            <button type="button" onClick={() => setEditing(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" disabled={busy} className={primaryBtnClass}>{busy ? 'Saving…' : 'Save Profile'}</button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
              <div>
                <h3 className="text-[14px] font-semibold text-[#202A36] mb-1.5">Biography</h3>
                <p className="text-[13.5px] text-[#5B6472] leading-relaxed">{profile.biography || '—'}</p>
              </div>
              <div className="pt-4 border-t border-[#E7E9ED]">
                <h3 className="text-[14px] font-semibold text-[#202A36] mb-1.5">Professional Experience</h3>
                <p className="text-[13px] text-[#5B6472] whitespace-pre-line leading-relaxed">{profile.experience || '—'}</p>
              </div>
              <div className="pt-4 border-t border-[#E7E9ED] grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
                <div>
                  <p className="font-semibold text-[#202A36] mb-1">Research Interests</p>
                  <p className="text-[#5B6472] leading-relaxed">{profile.researchInterests || '—'}</p>
                </div>
                <div>
                  <p className="font-semibold text-[#202A36] mb-1">Domains & Skills</p>
                  <p className="text-[#5B6472] leading-relaxed">{profile.researchDomains || '—'}</p>
                  {profile.skills ? <p className="text-[#737B87] mt-1">{profile.skills}</p> : null}
                </div>
              </div>
              <div className="pt-4 border-t border-[#E7E9ED] text-[12.5px] text-[#737B87] tabular-nums">
                Datasets archived: {datasetCount}
              </div>
            </section>

            {/* Publication History */}
            <section className="bg-white border border-[#E7E9ED] rounded-md p-6">
              <h3 className="text-[14.5px] font-semibold text-[#202A36] mb-3">Publication History</h3>
              <ul className="divide-y divide-[#E7E9ED]">
                {publications.map((pub) => (
                  <li key={pub.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-[13.5px] font-medium text-[#202A36]">{pub.title}</p>
                    <p className="text-[12px] text-[#5B6472] mt-0.5">
                      {pub.venue} · <span className="font-mono tabular-nums">{formatDate(pub.publishedDate)}</span>
                      {pub.doi ? ` · ${pub.doi}` : ''}
                    </p>
                  </li>
                ))}
                {publications.length === 0 ? (
                  <li className="py-3 text-[13px] text-[#737B87]">No publications recorded yet.</li>
                ) : null}
              </ul>
            </section>
          </div>

          {/* Academic Qualifications */}
          <div className="lg:col-span-5">
            <section className="bg-white border border-[#E7E9ED] rounded-md p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-[14.5px] font-semibold text-[#202A36]">Academic Qualifications</h3>
                <button
                  type="button"
                  onClick={() => setAddingQual((v) => !v)}
                  className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#334E70] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{addingQual ? 'Close' : 'Add'}</span>
                </button>
              </div>

              {addingQual ? (
                <form onSubmit={handleAddQualification} className="mb-5 p-4 bg-[#F8F9FA] border border-[#E7E9ED] rounded-md space-y-3">
                  <input required placeholder="Degree (e.g., Ph.D. in CS)" value={qualForm.degree} onChange={(e) => setQualForm({ ...qualForm, degree: e.target.value })} className={inputClass} />
                  <input required placeholder="Field of study" value={qualForm.field} onChange={(e) => setQualForm({ ...qualForm, field: e.target.value })} className={inputClass} />
                  <input required placeholder="Institution" value={qualForm.institution} onChange={(e) => setQualForm({ ...qualForm, institution: e.target.value })} className={inputClass} />
                  <div className="grid grid-cols-2 gap-2">
                    <input required placeholder="Year (e.g., 2020)" maxLength={4} value={qualForm.year} onChange={(e) => setQualForm({ ...qualForm, year: e.target.value })} className={inputClass} />
                    <input placeholder="Honors (optional)" value={qualForm.honors} onChange={(e) => setQualForm({ ...qualForm, honors: e.target.value })} className={inputClass} />
                  </div>
                  <button type="submit" disabled={busy} className={`${primaryBtnClass} w-full`}>Save Qualification</button>
                </form>
              ) : null}

              <ul className="divide-y divide-[#E7E9ED]">
                {profile.qualifications.map((q) => (
                  <li key={q.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[13.5px] font-semibold text-[#202A36]">{q.degree}</p>
                      <p className="text-[12.5px] text-[#5B6472]">{q.field}</p>
                      <p className="text-[12px] text-[#737B87]">
                        {q.institution} · <span className="font-mono tabular-nums">{q.year}</span>
                      </p>
                      {q.honors ? <p className="text-[12px] text-[#4B8B83] mt-0.5">{q.honors}</p> : null}
                      {q.isSample ? <SampleMarker /> : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteQualId(q.id)}
                      className="p-1.5 text-[#8E96A2] hover:text-[#993838] cursor-pointer"
                      aria-label={`Remove ${q.degree}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      <ConfirmModal
        open={deleteQualId !== null}
        title="Remove qualification?"
        message="This academic qualification will be permanently removed from your researcher profile."
        confirmLabel="Remove"
        destructive
        busy={busy}
        onCancel={() => setDeleteQualId(null)}
        onConfirm={() => void confirmDeleteQualification()}
      />
    </div>
  );
}
