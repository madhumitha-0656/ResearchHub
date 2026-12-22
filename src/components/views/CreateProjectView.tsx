import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { RESEARCH_DOMAINS, type ResearcherProfile } from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import {
  PageHeader,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

export function CreateProjectView({
  profile,
  onCreated,
  onCancel,
  notify,
}: {
  profile: ResearcherProfile | null;
  onCreated: () => Promise<void>;
  onCancel: () => void;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [objectives, setObjectives] = useState('');
  const [domain, setDomain] = useState<string>(RESEARCH_DOMAINS[0]);
  const [methodology, setMethodology] = useState('');
  const [leaderName, setLeaderName] = useState(profile?.fullName || '');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedEndDate, setExpectedEndDate] = useState('2027-06-30');
  const [teamMembers, setTeamMembers] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitProject = async (status: 'Draft' | 'Active') => {
    if (title.trim().length < 3) {
      notify('error', 'Please enter a descriptive project title.');
      return;
    }
    if (description.trim().length < 10) {
      notify('error', 'Please enter a project description of at least 10 characters.');
      return;
    }
    if (!leaderName.trim()) {
      notify('error', 'Please specify a project leader.');
      return;
    }
    if (expectedEndDate < startDate) {
      notify('error', 'Expected completion date must be after the start date.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('description', description.trim());
      formData.append('objectives', objectives.trim());
      formData.append('domain', domain);
      formData.append('methodology', methodology.trim());
      formData.append('leaderName', leaderName.trim());
      formData.append('startDate', startDate);
      formData.append('expectedEndDate', expectedEndDate);
      formData.append('teamMembers', teamMembers.trim());
      formData.append('status', status);
      formData.append('progress', status === 'Active' ? '10' : '0');
      if (file) {
        formData.append('supportingDoc', file);
      }

      await apiRequest('/api/projects', {
        method: 'POST',
        body: formData,
      });

      notify('success', status === 'Draft' ? 'Project saved as draft.' : 'Active research project created.');
      await onCreated();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Create New Research"
        description="Register a new research initiative with objectives, methodology, timeline, team, and supporting documentation."
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitProject('Active');
        }}
        className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]"
      >
        <div className="p-6 space-y-5">
          <div>
            <label htmlFor="proj-title" className={labelClass}>
              Project title *
            </label>
            <input
              id="proj-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Privacy-Preserving Data Analysis for Healthcare Systems"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="proj-desc" className={labelClass}>
              Project description *
            </label>
            <textarea
              id="proj-desc"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summarize the research problem, institutional scope, and expected contribution."
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="proj-domain" className={labelClass}>
                Research domain *
              </label>
              <select
                id="proj-domain"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className={inputClass}
              >
                {RESEARCH_DOMAINS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="proj-leader" className={labelClass}>
                Project leader *
              </label>
              <input
                id="proj-leader"
                type="text"
                required
                value={leaderName}
                onChange={(e) => setLeaderName(e.target.value)}
                placeholder="Dr. Full Name"
                className={inputClass}
              />
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <label htmlFor="proj-obj" className={labelClass}>
              Research objectives
            </label>
            <textarea
              id="proj-obj"
              rows={4}
              value={objectives}
              onChange={(e) => setObjectives(e.target.value)}
              placeholder="List numbered objectives or measurable milestones."
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="proj-meth" className={labelClass}>
              Research methodology
            </label>
            <textarea
              id="proj-meth"
              rows={3}
              value={methodology}
              onChange={(e) => setMethodology(e.target.value)}
              placeholder="Describe experimental design, datasets, evaluation protocols, or analytical methods."
              className={inputClass}
            />
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="proj-start" className={labelClass}>
                Start date *
              </label>
              <input
                id="proj-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="proj-end" className={labelClass}>
                Expected completion date *
              </label>
              <input
                id="proj-end"
                type="date"
                required
                value={expectedEndDate}
                onChange={(e) => setExpectedEndDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="proj-team" className={labelClass}>
              Additional research team members
            </label>
            <input
              id="proj-team"
              type="text"
              value={teamMembers}
              onChange={(e) => setTeamMembers(e.target.value)}
              placeholder="Comma-separated names (e.g., Dr. Mei-Ling Chen, Dr. David Okafor)"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="proj-file" className={labelClass}>
              Supporting document (optional)
            </label>
            <label className="flex items-center justify-between gap-4 px-4 py-3 border border-dashed border-[#D4D8DF] rounded-md bg-[#F8F9FA] hover:bg-[#F2F4F7] cursor-pointer transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <Upload className="w-4 h-4 text-[#5B6472] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#202A36] truncate">
                    {file ? file.name : 'Choose a proposal, ethics summary, or data sheet'}
                  </p>
                  <p className="text-[11.5px] text-[#737B87]">
                    PDF, CSV, JSON, TXT, or DOCX · Maximum 8 MB
                  </p>
                </div>
              </div>
              <input
                id="proj-file"
                type="file"
                accept=".pdf,.csv,.json,.txt,.docx"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div className="px-6 py-4 bg-[#F8F9FA] flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={onCancel} className={secondaryBtnClass}>
            Cancel
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitProject('Draft')}
              className={secondaryBtnClass}
            >
              Save as Draft
            </button>
            <button type="submit" disabled={submitting} className={primaryBtnClass}>
              {submitting ? 'Creating…' : 'Create Active Project'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
