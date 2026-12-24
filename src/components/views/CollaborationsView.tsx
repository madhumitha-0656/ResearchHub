import { useMemo, useState } from 'react';
import { Search, Plus, Send, Check, X, Pencil, Trash2, User, Mail, Copy, MessageSquare } from 'lucide-react';
import {
  RESEARCH_DOMAINS,
  type Collaboration,
  type CollaborationInvitation,
  type DirectoryResearcher,
  type PublicResearcherProfile,
  type ResearcherProfile,
  type ResearchProject,
} from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { formatDate } from '../../utils/format.ts';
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

export function CollaborationsView({
  teams,
  invitations,
  directory,
  projects,
  profile,
  onRefresh,
  notify,
}: {
  teams: Collaboration[];
  invitations: CollaborationInvitation[];
  directory: DirectoryResearcher[];
  projects: ResearchProject[];
  profile: ResearcherProfile | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [tab, setTab] = useState<'teams' | 'directory' | 'invitations'>('teams');
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('All');
  const [showNewTeam, setShowNewTeam] = useState(false);
  const [inviteTarget, setInviteTarget] = useState<DirectoryResearcher | null>(null);
  const [profileTarget, setProfileTarget] = useState<PublicResearcherProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [askTarget, setAskTarget] = useState<{ userId: number; fullName: string; institution: string } | null>(null);
  const [askType, setAskType] = useState<'Research Question' | 'Clarification' | 'Collaboration Proposal' | 'Method / Dataset Discussion'>('Research Question');
  const [askSubject, setAskSubject] = useState('');
  const [askBody, setAskBody] = useState('');

  // Email-based teammate invitation form (e.g., for teammates not yet registered)
  const [showEmailInvite, setShowEmailInvite] = useState(false);
  const [emailInvName, setEmailInvName] = useState('');
  const [emailInvAddress, setEmailInvAddress] = useState('');
  const [emailInvInstitution, setEmailInvInstitution] = useState('');
  const [emailInvProjectChoice, setEmailInvProjectChoice] = useState('__custom__');
  const [emailInvProjectTitle, setEmailInvProjectTitle] = useState('');
  const [emailInvDomain, setEmailInvDomain] = useState<string>(RESEARCH_DOMAINS[0]);
  const [emailInvRole, setEmailInvRole] = useState('Collaborator');
  const [emailInvMessage, setEmailInvMessage] = useState('');
  const [lastInviteUrl, setLastInviteUrl] = useState('');
  const [lastInviteWarning, setLastInviteWarning] = useState('');

  // Create team form state
  const [teamName, setTeamName] = useState('');
  const [teamDomain, setTeamDomain] = useState<string>(RESEARCH_DOMAINS[0]);
  const [teamProjectId, setTeamProjectId] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [teamMembers, setTeamMembers] = useState('');
  const [teamDocs, setTeamDocs] = useState('');

  // Edit team state
  const [editingTeamId, setEditingTeamId] = useState<number | null>(null);
  const [editTeamForm, setEditTeamForm] = useState({
    teamName: '',
    projectId: '',
    description: '',
    membersSummary: '',
    sharedDocuments: '',
    recentActivity: '',
    status: 'Active' as 'Active' | 'Completed',
  });

  // Delete / withdraw confirmations
  const [deleteTeamTarget, setDeleteTeamTarget] = useState<Collaboration | null>(null);
  const [withdrawInvTarget, setWithdrawInvTarget] = useState<CollaborationInvitation | null>(null);

  // Invite form state (for existing registered directory user)
  const [invProjectChoice, setInvProjectChoice] = useState('__custom__');
  const [invProject, setInvProject] = useState('');
  const [invRole, setInvRole] = useState('Co-Investigator');
  const [invMessage, setInvMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const activeProjects = useMemo(() => projects.filter((p) => !p.archived), [projects]);
  const ownedActiveProjects = useMemo(
    () => projects.filter((p) => !p.archived && p.accessRole !== 'member'),
    [projects]
  );

  const filteredDirectory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return directory
      .filter((r) => domainFilter === 'All' || r.domain === domainFilter)
      .filter(
        (r) =>
          !q ||
          r.fullName.toLowerCase().includes(q) ||
          r.institution.toLowerCase().includes(q) ||
          r.interests.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q)
      );
  }, [directory, search, domainFilter]);

  const startEditTeam = (team: Collaboration) => {
    setEditingTeamId(team.id);
    setEditTeamForm({
      teamName: team.teamName,
      projectId: team.projectId ? String(team.projectId) : '',
      description: team.description,
      membersSummary: team.membersSummary,
      sharedDocuments: team.sharedDocuments,
      recentActivity: team.recentActivity,
      status: team.status === 'Completed' ? 'Completed' : 'Active',
    });
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/collaborations', {
        method: 'POST',
        body: JSON.stringify({
          teamName,
          domain: teamDomain,
          projectId: teamProjectId ? Number(teamProjectId) : null,
          description: teamDesc,
          leadName: profile?.fullName || 'Researcher',
          membersSummary: teamMembers || profile?.fullName || 'Researcher',
          sharedDocuments: teamDocs,
        }),
      });
      setShowNewTeam(false);
      setTeamName('');
      setTeamProjectId('');
      setTeamDesc('');
      setTeamMembers('');
      setTeamDocs('');
      await onRefresh();
      notify('success', 'Research team created.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to create team.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeamId) return;
    setBusy(true);
    try {
      await apiRequest(`/api/collaborations/${editingTeamId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          teamName: editTeamForm.teamName.trim(),
          projectId: editTeamForm.projectId ? Number(editTeamForm.projectId) : null,
          description: editTeamForm.description.trim(),
          membersSummary: editTeamForm.membersSummary.trim(),
          sharedDocuments: editTeamForm.sharedDocuments.trim(),
          recentActivity: editTeamForm.recentActivity.trim() || undefined,
          status: editTeamForm.status,
        }),
      });
      setEditingTeamId(null);
      await onRefresh();
      notify('success', 'Collaboration team updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update team.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTeamStatus = async (team: Collaboration) => {
    const nextStatus = team.status === 'Completed' ? 'Active' : 'Completed';
    setBusy(true);
    try {
      await apiRequest(`/api/collaborations/${team.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          recentActivity: `Marked as ${nextStatus.toLowerCase()} on ${new Date().toISOString().slice(0, 10)}.`,
        }),
      });
      await onRefresh();
      notify('success', `Team marked as ${nextStatus}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update team status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTeam = async () => {
    if (!deleteTeamTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/collaborations/${deleteTeamTarget.id}`, { method: 'DELETE' });
      if (editingTeamId === deleteTeamTarget.id) setEditingTeamId(null);
      setDeleteTeamTarget(null);
      await onRefresh();
      notify('success', 'Collaboration team deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete team.');
    } finally {
      setBusy(false);
    }
  };

  const openResearcherProfile = async (person: DirectoryResearcher) => {
    setProfileLoading(true);
    setProfileTarget(null);
    try {
      const data = await apiRequest<PublicResearcherProfile>(
        `/api/researchers/${person.userId ?? person.id}/profile`
      );
      setProfileTarget(data);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load researcher profile.');
    } finally {
      setProfileLoading(false);
    }
  };

  const openInviteForm = (person: DirectoryResearcher) => {
    setInviteTarget(person);
    if (ownedActiveProjects.length > 0) {
      setInvProjectChoice(String(ownedActiveProjects[0].id));
      setInvProject(ownedActiveProjects[0].title);
    } else {
      setInvProjectChoice('__custom__');
      setInvProject('');
    }
    setInvRole('Co-Investigator');
    setInvMessage('');
  };

  const openEmailInvitePanel = () => {
    setTab('invitations');
    setShowEmailInvite(true);
    setLastInviteUrl('');
    if (ownedActiveProjects.length > 0) {
      setEmailInvProjectChoice(String(ownedActiveProjects[0].id));
      setEmailInvProjectTitle(ownedActiveProjects[0].title);
      setEmailInvDomain(ownedActiveProjects[0].domain);
    } else {
      setEmailInvProjectChoice('__custom__');
      setEmailInvProjectTitle('');
      setEmailInvDomain(RESEARCH_DOMAINS[0]);
    }
  };

  const handleCopyInviteLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      notify('success', 'Invitation link copied to clipboard.');
    } catch {
      notify('error', 'Unable to copy automatically. Select and copy the link manually.');
    }
  };

  const handleSendInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteTarget) return;
    const isCustom = invProjectChoice === '__custom__';
    const selectedProj = isCustom
      ? null
      : ownedActiveProjects.find((p) => String(p.id) === invProjectChoice) ?? null;
    const resolvedTitle = isCustom ? invProject.trim() : selectedProj?.title ?? invProject.trim();
    if (resolvedTitle.length < 2) {
      notify('error', 'Please choose an owned project or enter a custom project title.');
      return;
    }
    setBusy(true);
    try {
      const created = await apiRequest<CollaborationInvitation>('/api/collaborations/invitations', {
        method: 'POST',
        body: JSON.stringify({
          recipientUserId: inviteTarget.userId ?? inviteTarget.id,
          counterpartName: inviteTarget.fullName,
          counterpartInstitution: inviteTarget.institution,
          projectId: selectedProj ? selectedProj.id : null,
          projectTitle: resolvedTitle,
          domain: selectedProj ? selectedProj.domain : inviteTarget.domain,
          proposedRole: invRole.trim(),
          message: invMessage.trim(),
        }),
      });
      setInviteTarget(null);
      setInvProject('');
      setInvMessage('');
      setLastInviteUrl(created.inviteUrl ?? '');
      setLastInviteWarning(created.inviteUrlWarning ?? '');
      setTab('invitations');
      await onRefresh();
      notify('success', `Invitation sent to ${inviteTarget.fullName}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendEmailInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    const isCustom = emailInvProjectChoice === '__custom__';
    const selectedProj = isCustom
      ? null
      : ownedActiveProjects.find((p) => String(p.id) === emailInvProjectChoice) ?? null;
    const resolvedTitle = isCustom ? emailInvProjectTitle.trim() : selectedProj?.title ?? '';
    const resolvedDomain = isCustom ? emailInvDomain : selectedProj?.domain ?? emailInvDomain;
    if (!emailInvAddress.trim()) {
      notify('error', 'Please enter the teammate email address.');
      return;
    }
    if (resolvedTitle.length < 2) {
      notify('error', 'Please select a project or enter a project title.');
      return;
    }
    setBusy(true);
    try {
      const created = await apiRequest<CollaborationInvitation>('/api/collaborations/invitations', {
        method: 'POST',
        body: JSON.stringify({
          counterpartName: emailInvName.trim() || undefined,
          counterpartEmail: emailInvAddress.trim(),
          counterpartInstitution: emailInvInstitution.trim(),
          projectId: selectedProj ? selectedProj.id : null,
          projectTitle: resolvedTitle,
          domain: resolvedDomain,
          proposedRole: emailInvRole.trim(),
          message: emailInvMessage.trim(),
        }),
      });
      setEmailInvName('');
      setEmailInvAddress('');
      setEmailInvInstitution('');
      setEmailInvMessage('');
      setLastInviteUrl(created.inviteUrl ?? '');
      setLastInviteWarning(created.inviteUrlWarning ?? '');
      await onRefresh();
      notify('success', 'Invitation created. Share the invitation link below with your teammate.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to create invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (id: number, status: 'Accepted' | 'Declined') => {
    setBusy(true);
    try {
      await apiRequest(`/api/collaborations/invitations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
      notify('success', status === 'Accepted' ? 'Invitation accepted and team added.' : 'Invitation declined.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to process invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawInvitation = async () => {
    if (!withdrawInvTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/collaborations/invitations/${withdrawInvTarget.id}`, {
        method: 'DELETE',
      });
      setWithdrawInvTarget(null);
      await onRefresh();
      notify('success', 'Outgoing invitation withdrawn.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to withdraw invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!askTarget) return;
    setBusy(true);
    try {
      await apiRequest('/api/inquiries', {
        method: 'POST',
        body: JSON.stringify({
          recipientUserId: askTarget.userId,
          inquiryType: askType,
          subject: askSubject.trim(),
          body: askBody.trim(),
        }),
      });
      setAskTarget(null);
      setAskSubject('');
      setAskBody('');
      notify('success', `Inquiry sent to ${askTarget.fullName}. Check the Inquiries view for replies.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send inquiry.');
    } finally {
      setBusy(false);
    }
  };

  const pendingIncoming = invitations.filter((i) => i.direction === 'incoming' && i.status === 'Pending').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collaborations"
        description="Coordinate multi-institution research teams, discover fellow scholars, and manage project invitations."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openEmailInvitePanel}
              className={secondaryBtnClass}
            >
              <Mail className="w-4 h-4" />
              <span>Invite by Email</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('teams');
                setShowNewTeam((v) => !v);
              }}
              className={primaryBtnClass}
            >
              <Plus className="w-4 h-4" />
              <span>Create Team</span>
            </button>
          </div>
        }
      />

      {/* Interactive Segmented Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#ECEEF2] rounded-md">
        <button
          type="button"
          onClick={() => setTab('teams')}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'teams' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          My Collaborations ({teams.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('directory')}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'directory' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          Find Researchers
        </button>
        <button
          type="button"
          onClick={() => setTab('invitations')}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'invitations' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          Invitations{pendingIncoming > 0 ? ` (${pendingIncoming})` : ''}
        </button>
      </div>

      {tab === 'teams' ? (
        <div className="space-y-5">
          {showNewTeam ? (
            <form onSubmit={handleCreateTeam} className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
              <h2 className="text-[15.5px] font-semibold text-[#202A36]">Create Research Team</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Team name *</label>
                  <input required value={teamName} onChange={(e) => setTeamName(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Research domain *</label>
                  <select value={teamDomain} onChange={(e) => setTeamDomain(e.target.value)} className={inputClass}>
                    {RESEARCH_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Associated project</label>
                  <select value={teamProjectId} onChange={(e) => setTeamProjectId(e.target.value)} className={inputClass}>
                    <option value="">None</option>
                    {activeProjects.map((p) => <option key={p.id} value={String(p.id)}>{p.title}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Shared documents</label>
                  <input value={teamDocs} onChange={(e) => setTeamDocs(e.target.value)} className={inputClass} placeholder="Protocol-v1.pdf, Dataset-Guide.md" />
                </div>
                <div className="md:col-span-2">
                  <label className={labelClass}>Team members & responsibilities</label>
                  <input value={teamMembers} onChange={(e) => setTeamMembers(e.target.value)} className={inputClass} placeholder="Dr. Name (Lead), Dr. Colleague (Analysis)" />
                </div>
                <div className="md:col-span-2">
                  <label className={labelClass}>Description</label>
                  <textarea rows={2} value={teamDesc} onChange={(e) => setTeamDesc(e.target.value)} className={inputClass} />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewTeam(false)} className={secondaryBtnClass}>Cancel</button>
                <button type="submit" disabled={busy} className={primaryBtnClass}>{busy ? 'Saving…' : 'Create Team'}</button>
              </div>
            </form>
          ) : null}

          {teams.length === 0 ? (
            <EmptyState
              title="No active collaborations"
              description="Create a research team or accept an incoming invitation to start collaborating."
            />
          ) : (
            <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
              {teams.map((team) =>
                editingTeamId === team.id ? (
                  <form key={team.id} onSubmit={handleSaveTeam} className="p-5 bg-[#FAFBFD] space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-[15px] font-semibold text-[#202A36]">Edit Collaboration Team</h3>
                      <button
                        type="button"
                        onClick={() => setEditingTeamId(null)}
                        className="text-[#5B6472] hover:text-[#202A36] cursor-pointer"
                        aria-label="Cancel editing team"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className={labelClass}>Team name *</label>
                        <input
                          required
                          minLength={3}
                          value={editTeamForm.teamName}
                          onChange={(e) => setEditTeamForm((f) => ({ ...f, teamName: e.target.value }))}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Status</label>
                        <select
                          value={editTeamForm.status}
                          onChange={(e) =>
                            setEditTeamForm((f) => ({
                              ...f,
                              status: e.target.value === 'Completed' ? 'Completed' : 'Active',
                            }))
                          }
                          className={inputClass}
                        >
                          <option value="Active">Active</option>
                          <option value="Completed">Completed</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Associated project</label>
                        <select
                          value={editTeamForm.projectId}
                          onChange={(e) => setEditTeamForm((f) => ({ ...f, projectId: e.target.value }))}
                          className={inputClass}
                        >
                          <option value="">Cross-project group</option>
                          {activeProjects.map((p) => (
                            <option key={p.id} value={String(p.id)}>{p.title}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Shared documents</label>
                        <input
                          value={editTeamForm.sharedDocuments}
                          onChange={(e) => setEditTeamForm((f) => ({ ...f, sharedDocuments: e.target.value }))}
                          className={inputClass}
                          placeholder="Protocol-v2.pdf, Data-Dictionary.csv"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className={labelClass}>Members & responsibilities</label>
                        <input
                          value={editTeamForm.membersSummary}
                          onChange={(e) => setEditTeamForm((f) => ({ ...f, membersSummary: e.target.value }))}
                          className={inputClass}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className={labelClass}>Description</label>
                        <textarea
                          rows={2}
                          value={editTeamForm.description}
                          onChange={(e) => setEditTeamForm((f) => ({ ...f, description: e.target.value }))}
                          className={inputClass}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className={labelClass}>Recent activity note</label>
                        <input
                          value={editTeamForm.recentActivity}
                          onChange={(e) => setEditTeamForm((f) => ({ ...f, recentActivity: e.target.value }))}
                          className={inputClass}
                          placeholder="Log the latest milestone or team update..."
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setEditingTeamId(null)} className={secondaryBtnClass}>
                        Cancel
                      </button>
                      <button type="submit" disabled={busy} className={primaryBtnClass}>
                        {busy ? 'Saving…' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <article key={team.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                          <span>{team.domain}</span>
                          <span aria-hidden="true">·</span>
                          <StatusText status={team.status} />
                          <span aria-hidden="true">·</span>
                          <span>Lead: {team.leadName}</span>
                          {team.isSample ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <SampleMarker />
                            </>
                          ) : null}
                        </div>
                        <h3 className="mt-0.5 text-[16px] font-semibold text-[#202A36]">{team.teamName}</h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleTeamStatus(team)}
                          className={secondaryBtnClass}
                        >
                          {team.status === 'Completed' ? 'Reopen Team' : 'Mark Completed'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditTeam(team)}
                          className={secondaryBtnClass}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteTeamTarget(team)}
                          className="p-2 text-[#737B87] hover:text-[#993838] hover:bg-[#FAF0F0] rounded-md border border-[#E7E9ED] transition-colors cursor-pointer"
                          aria-label={`Delete ${team.teamName}`}
                          title="Delete team"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {team.description ? (
                      <p className="text-[13.5px] text-[#5B6472] max-w-3xl leading-relaxed">{team.description}</p>
                    ) : null}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-[12.5px]">
                      <div>
                        <p className="text-[#737B87]">Members & Roles</p>
                        <p className="text-[#202A36] mt-0.5">{team.membersSummary || '—'}</p>
                      </div>
                      <div>
                        <p className="text-[#737B87]">Project & Shared Files</p>
                        <p className="text-[#202A36] mt-0.5">
                          {team.projectTitle || 'Cross-project group'}
                          {team.sharedDocuments ? ` · ${team.sharedDocuments}` : ''}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#737B87]">Recent Activity</p>
                        <p className="text-[#202A36] mt-0.5">{team.recentActivity || '—'}</p>
                      </div>
                    </div>
                  </article>
                )
              )}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'directory' ? (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#737B87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search researchers by name, institution, department, or interest..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filter directory by domain"
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className={`${inputClass} sm:w-56`}
            >
              <option value="All">All domains</option>
              {RESEARCH_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>

          {inviteTarget ? (
            <form onSubmit={handleSendInvitation} className="bg-[#EEF2F7] border border-[#D4D8DF] rounded-md p-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#202A36]">
                    Send Collaboration Invitation to {inviteTarget.fullName}
                  </h3>
                  <p className="text-[12.5px] text-[#5B6472]">
                    {inviteTarget.institution || 'Independent / Unspecified'}
                    {inviteTarget.email ? ` · ${inviteTarget.email}` : ''}
                  </p>
                </div>
                <button type="button" onClick={() => setInviteTarget(null)} className="text-[#5B6472] hover:text-[#202A36] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Project *</label>
                  <select
                    value={invProjectChoice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setInvProjectChoice(val);
                      if (val !== '__custom__') {
                        const match = ownedActiveProjects.find((p) => String(p.id) === val);
                        if (match) setInvProject(match.title);
                      } else {
                        setInvProject('');
                      }
                    }}
                    className={inputClass}
                  >
                    {ownedActiveProjects.map((p) => (
                      <option key={p.id} value={String(p.id)}>{p.title}</option>
                    ))}
                    <option value="__custom__">Enter a custom project title…</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Proposed role *</label>
                  <input required value={invRole} onChange={(e) => setInvRole(e.target.value)} className={inputClass} />
                </div>
                {invProjectChoice === '__custom__' ? (
                  <div className="md:col-span-2">
                    <label className={labelClass}>Custom project title *</label>
                    <input
                      required
                      value={invProject}
                      onChange={(e) => setInvProject(e.target.value)}
                      className={inputClass}
                      placeholder="e.g., Privacy-Preserving Data Analysis"
                    />
                  </div>
                ) : null}
                <div className="md:col-span-2">
                  <label className={labelClass}>Invitation message</label>
                  <textarea rows={2} value={invMessage} onChange={(e) => setInvMessage(e.target.value)} className={inputClass} placeholder="Outline the scope of collaboration..." />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setInviteTarget(null)} className={secondaryBtnClass}>Cancel</button>
                <button type="submit" disabled={busy} className={primaryBtnClass}>
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Invitation</span>
                </button>
              </div>
            </form>
          ) : null}

          {filteredDirectory.length === 0 ? (
            <EmptyState
              title={directory.length === 0 ? 'No researcher profiles in directory yet' : 'No matching researchers found'}
              description={
                directory.length === 0
                  ? 'Fake researcher profiles are intentionally not prepopulated. Registered researchers who opt in to directory visibility will appear here, or you can create a collaboration team directly.'
                  : 'Try broadening your search keywords or selecting All domains.'
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredDirectory.map((person) => (
                <article key={person.id} className="bg-white border border-[#E7E9ED] rounded-md p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <Avatar src={person.avatarUrl} name={person.fullName} size="lg" />
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold text-[#202A36]">{person.fullName}</h3>
                      {person.designation ? <p className="text-[12.5px] text-[#5B6472]">{person.designation}</p> : null}
                      <p className="text-[12px] text-[#737B87]">
                        {[person.institution, person.department].filter(Boolean).join(' · ') || 'Registered researcher'}
                      </p>
                      {person.biography ? (
                        <p className="mt-2 text-[12.5px] text-[#202A36] leading-relaxed line-clamp-3">{person.biography}</p>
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
                  <div className="pt-3 border-t border-[#E7E9ED] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] text-[#4B8B83] font-medium">{person.domain}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openResearcherProfile(person)}
                        className={secondaryBtnClass}
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>View Profile</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAskTarget({
                            userId: person.userId ?? person.id,
                            fullName: person.fullName,
                            institution: person.institution,
                          });
                          setAskSubject('');
                          setAskBody('');
                        }}
                        className={secondaryBtnClass}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Ask</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openInviteForm(person)}
                        className={primaryBtnClass}
                      >
                        Invite
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'invitations' ? (
        <div className="space-y-5">
          {showEmailInvite ? (
            <form onSubmit={handleSendEmailInvitation} className="bg-white border border-[#E7E9ED] rounded-md p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15.5px] font-semibold text-[#202A36]">Invite Teammate by Email</h2>
                  <p className="text-[12.5px] text-[#5B6472] mt-0.5">
                    Creates a real invitation link in PostgreSQL. Automated email delivery is not configured yet, so share the generated link with your teammate to register or sign in.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEmailInvite(false)}
                  className="text-[#5B6472] hover:text-[#202A36] cursor-pointer"
                  aria-label="Close email invite form"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Teammate name</label>
                  <input
                    value={emailInvName}
                    onChange={(e) => setEmailInvName(e.target.value)}
                    placeholder="e.g., Gunavalli"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Teammate email address *</label>
                  <input
                    type="email"
                    required
                    value={emailInvAddress}
                    onChange={(e) => setEmailInvAddress(e.target.value)}
                    placeholder="teammate@university.edu"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Institution (optional)</label>
                  <input
                    value={emailInvInstitution}
                    onChange={(e) => setEmailInvInstitution(e.target.value)}
                    placeholder="University or lab"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Proposed role *</label>
                  <input
                    required
                    value={emailInvRole}
                    onChange={(e) => setEmailInvRole(e.target.value)}
                    placeholder="Co-Investigator, Data Analyst..."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Project *</label>
                  <select
                    value={emailInvProjectChoice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEmailInvProjectChoice(val);
                      if (val !== '__custom__') {
                        const match = ownedActiveProjects.find((p) => String(p.id) === val);
                        if (match) {
                          setEmailInvProjectTitle(match.title);
                          setEmailInvDomain(match.domain);
                        }
                      } else {
                        setEmailInvProjectTitle('');
                      }
                    }}
                    className={inputClass}
                  >
                    {ownedActiveProjects.map((p) => (
                      <option key={p.id} value={String(p.id)}>{p.title}</option>
                    ))}
                    <option value="__custom__">Custom project title…</option>
                  </select>
                </div>
                {emailInvProjectChoice === '__custom__' ? (
                  <>
                    <div>
                      <label className={labelClass}>Research domain *</label>
                      <select
                        value={emailInvDomain}
                        onChange={(e) => setEmailInvDomain(e.target.value)}
                        className={inputClass}
                      >
                        {RESEARCH_DOMAINS.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className={labelClass}>Custom project title *</label>
                      <input
                        required
                        value={emailInvProjectTitle}
                        onChange={(e) => setEmailInvProjectTitle(e.target.value)}
                        className={inputClass}
                        placeholder="Project name"
                      />
                    </div>
                  </>
                ) : null}
                <div className="md:col-span-2">
                  <label className={labelClass}>Message (optional)</label>
                  <textarea
                    rows={2}
                    value={emailInvMessage}
                    onChange={(e) => setEmailInvMessage(e.target.value)}
                    placeholder="Briefly describe the collaboration scope..."
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowEmailInvite(false)} className={secondaryBtnClass}>
                  Cancel
                </button>
                <button type="submit" disabled={busy} className={primaryBtnClass}>
                  <Send className="w-3.5 h-3.5" />
                  <span>{busy ? 'Creating…' : 'Generate Invitation Link'}</span>
                </button>
              </div>
            </form>
          ) : null}

          {lastInviteUrl ? (
            <div className="bg-[#EEF2F7] border border-[#CBD5E1] rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-[#202A36]">Shareable invitation link ready</p>
                <p className="text-[12px] font-mono text-[#334E70] truncate mt-0.5">{lastInviteUrl}</p>
                <p className="text-[11.5px] text-[#5B6472] mt-0.5">
                  Outbound email delivery is not configured yet — send this link directly to your teammate.
                </p>
                {lastInviteWarning ? (
                  <p className="text-[11.5px] text-[#8A5A1A] mt-1">{lastInviteWarning}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyInviteLink(lastInviteUrl)}
                className={`${secondaryBtnClass} shrink-0`}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Link</span>
              </button>
            </div>
          ) : null}

          <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
            {invitations.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#737B87]">
                No invitations yet. Use <span className="font-medium text-[#202A36]">Invite by Email</span> to share a project with a teammate.
              </div>
            ) : (
              invitations.map((inv) => (
                <div key={inv.id} className="p-5 flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                      <span>{inv.direction === 'incoming' ? 'Incoming invitation' : 'Sent invitation'}</span>
                      <span aria-hidden="true">·</span>
                      <StatusText status={inv.status} />
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatDate(inv.createdAt)}</span>
                      {inv.isSample ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <SampleMarker />
                        </>
                      ) : null}
                    </div>
                    <h3 className="text-[15px] font-semibold text-[#202A36]">{inv.projectTitle}</h3>
                    <p className="text-[13px] text-[#5B6472]">
                      {inv.direction === 'incoming' ? 'From' : 'To'}:{' '}
                      <span className="font-medium text-[#202A36]">{inv.counterpartName}</span>
                      {inv.counterpartInstitution ? ` (${inv.counterpartInstitution})` : ''} · Role: {inv.proposedRole}
                    </p>
                    {inv.message ? <p className="text-[13px] text-[#5B6472] pt-1 leading-relaxed">{inv.message}</p> : null}
                    {inv.direction === 'outgoing' && inv.status === 'Pending' && inv.inviteUrlWarning ? (
                      <p className="text-[11.5px] text-[#8A5A1A] pt-0.5">{inv.inviteUrlWarning}</p>
                    ) : null}
                  </div>

                  {inv.direction === 'incoming' && inv.status === 'Pending' ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecision(inv.id, 'Accepted')}
                        className={primaryBtnClass}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecision(inv.id, 'Declined')}
                        className={secondaryBtnClass}
                      >
                        Decline
                      </button>
                    </div>
                  ) : null}

                  {inv.direction === 'outgoing' && inv.status === 'Pending' ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {inv.inviteUrl ? (
                        <button
                          type="button"
                          onClick={() => void handleCopyInviteLink(inv.inviteUrl!)}
                          className={secondaryBtnClass}
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Link</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setWithdrawInvTarget(inv)}
                        className={secondaryBtnClass}
                      >
                        Withdraw
                      </button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {/* Researcher Profile Modal */}
      {profileLoading || profileTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#202A36]/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="researcher-profile-title"
        >
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-white border border-[#E7E9ED] rounded-md shadow-lg">
            <div className="px-6 py-4 border-b border-[#E7E9ED] flex items-start justify-between gap-4">
              {profileTarget ? (
                <div className="flex items-center gap-3.5">
                  <Avatar src={profileTarget.avatarUrl} name={profileTarget.fullName} size="lg" />
                  <div>
                    <h2 id="researcher-profile-title" className="text-[17px] font-semibold text-[#202A36]">
                      {profileTarget.fullName}
                    </h2>
                    <p className="text-[13px] text-[#5B6472]">{profileTarget.designation || 'Registered Researcher'}</p>
                  </div>
                </div>
              ) : (
                <span id="researcher-profile-title" className="text-[14px] text-[#5B6472]">Loading researcher profile…</span>
              )}
              <button
                type="button"
                onClick={() => {
                  setProfileTarget(null);
                  setProfileLoading(false);
                }}
                className="p-1 text-[#737B87] hover:text-[#202A36] cursor-pointer"
                aria-label="Close profile dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {profileTarget ? (
              <div className="p-6 space-y-4 text-[13.5px]">
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
                  <div>
                    <dt className="text-[#737B87]">Institution</dt>
                    <dd className="text-[#202A36] font-medium mt-0.5">{profileTarget.institution || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[#737B87]">Department</dt>
                    <dd className="text-[#202A36] font-medium mt-0.5">{profileTarget.department || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[#737B87]">Primary Domain</dt>
                    <dd className="text-[#4B8B83] font-medium mt-0.5">{profileTarget.domain}</dd>
                  </div>
                  <div>
                    <dt className="text-[#737B87]">Publications</dt>
                    <dd className="text-[#202A36] font-mono tabular-nums mt-0.5">{profileTarget.publicationsCount}</dd>
                  </div>
                  {profileTarget.orcidId ? (
                    <div>
                      <dt className="text-[#737B87]">ORCID iD</dt>
                      <dd className="text-[#202A36] font-mono mt-0.5">{profileTarget.orcidId}</dd>
                    </div>
                  ) : null}
                  {profileTarget.email ? (
                    <div>
                      <dt className="text-[#737B87]">Email</dt>
                      <dd className="text-[#202A36] font-mono text-[12.5px] mt-0.5">{profileTarget.email}</dd>
                    </div>
                  ) : null}
                </dl>
                {profileTarget.biography ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-1">Academic Biography</h3>
                    <p className="text-[#5B6472] leading-relaxed">{profileTarget.biography}</p>
                  </div>
                ) : null}
                {profileTarget.interests ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-1">Research Interests</h3>
                    <p className="text-[#5B6472]">{profileTarget.interests}</p>
                  </div>
                ) : null}
                {profileTarget.qualifications.length > 0 ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-2">Academic Qualifications</h3>
                    <ul className="divide-y divide-[#E7E9ED] border border-[#E7E9ED] rounded-md">
                      {profileTarget.qualifications.map((q) => (
                        <li key={q.id} className="px-3.5 py-2.5 text-[12.5px]">
                          <p className="font-medium text-[#202A36]">{q.degree} in {q.field}</p>
                          <p className="text-[#737B87]">{q.institution} · {q.year}{q.honors ? ` · ${q.honors}` : ''}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {profileTarget.publications.length > 0 ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-2">Publications</h3>
                    <ul className="divide-y divide-[#E7E9ED] border border-[#E7E9ED] rounded-md">
                      {profileTarget.publications.map((pub) => (
                        <li key={pub.id} className="px-3.5 py-2.5 text-[12.5px]">
                          <p className="font-medium text-[#202A36]">{pub.title}</p>
                          <p className="text-[#737B87]">{pub.venue} · {pub.publishedDate}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {profileTarget.contributions.length > 0 ? (
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[#202A36] mb-2">Shared Project Contributions</h3>
                    <ul className="divide-y divide-[#E7E9ED] border border-[#E7E9ED] rounded-md">
                      {profileTarget.contributions.map((c) => (
                        <li key={c.projectId} className="px-3.5 py-2.5 text-[12.5px]">
                          <p className="font-medium text-[#202A36]">{c.projectTitle} · {c.role}</p>
                          {c.contributionNote ? <p className="text-[#737B87]">{c.contributionNote}</p> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="pt-3 border-t border-[#E7E9ED] flex flex-wrap items-center justify-end gap-2">
                  <button type="button" onClick={() => setProfileTarget(null)} className={secondaryBtnClass}>
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = profileTarget;
                      setProfileTarget(null);
                      setAskTarget({
                        userId: target.userId ?? target.id,
                        fullName: target.fullName,
                        institution: target.institution,
                      });
                      setAskSubject('');
                      setAskBody('');
                    }}
                    className={secondaryBtnClass}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Ask Researcher</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = profileTarget;
                      setProfileTarget(null);
                      openInviteForm(target);
                    }}
                    className={primaryBtnClass}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Invite to Collaborate</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={deleteTeamTarget !== null}
        title="Delete collaboration team"
        message={`Are you sure you want to remove "${deleteTeamTarget?.teamName ?? ''}"? Associated research projects and papers will not be deleted.`}
        confirmLabel="Delete Team"
        destructive
        busy={busy}
        onCancel={() => setDeleteTeamTarget(null)}
        onConfirm={() => void handleDeleteTeam()}
      />

      <ConfirmModal
        open={withdrawInvTarget !== null}
        title="Withdraw outgoing invitation"
        message={`Withdraw your pending invitation to ${withdrawInvTarget?.counterpartName ?? ''} for "${withdrawInvTarget?.projectTitle ?? ''}"?`}
        confirmLabel="Withdraw Invitation"
        destructive
        busy={busy}
        onCancel={() => setWithdrawInvTarget(null)}
        onConfirm={() => void handleWithdrawInvitation()}
      />

      {askTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#202A36]/40"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSendInquiry}
            className="w-full max-w-md bg-white border border-[#E7E9ED] rounded-md shadow-lg p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-[#202A36]">Ask {askTarget.fullName}</h2>
                <p className="text-[12.5px] text-[#5B6472]">{askTarget.institution || 'Registered researcher'}</p>
              </div>
              <button type="button" onClick={() => setAskTarget(null)} className="text-[#737B87] hover:text-[#202A36] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className={labelClass}>Inquiry type *</label>
              <select
                value={askType}
                onChange={(e) => setAskType(e.target.value as typeof askType)}
                className={inputClass}
              >
                <option value="Research Question">Research Question</option>
                <option value="Clarification">Clarification</option>
                <option value="Collaboration Proposal">Collaboration Proposal</option>
                <option value="Method / Dataset Discussion">Method / Dataset Discussion</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Subject *</label>
              <input
                required
                minLength={3}
                value={askSubject}
                onChange={(e) => setAskSubject(e.target.value)}
                placeholder="Brief subject line"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Message *</label>
              <textarea
                required
                minLength={10}
                rows={4}
                value={askBody}
                onChange={(e) => setAskBody(e.target.value)}
                placeholder="Write a concise academic question or collaboration proposal..."
                className={inputClass}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAskTarget(null)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button type="submit" disabled={busy} className={primaryBtnClass}>
                <Send className="w-3.5 h-3.5" />
                <span>Send Inquiry</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
