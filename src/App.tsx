import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertCircle, RefreshCw, Mail, Check } from 'lucide-react';
import { auth, logOut } from './lib/firebase.ts';
import { apiRequest } from './lib/api.ts';
import type {
  AnalyticsData,
  Collaboration,
  CollaborationInvitation,
  DashboardData,
  DatasetItem,
  DirectoryResearcher,
  InvitationPreview,
  Mentor,
  MentorMessage,
  NavRoute,
  NotificationItem,
  PublicationItem,
  ResearcherProfile,
  ResearchPaper,
  ResearchProject,
  ResearchSubmission,
  ReviewerFeedbackItem,
  UserSettings,
} from './types/research.ts';
import { AuthScreen } from './components/auth/AuthScreen.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { ToastNotice, primaryBtnClass, secondaryBtnClass } from './components/ui/Primitives.tsx';
import { DashboardView } from './components/views/DashboardView.tsx';
import { AnalyticsView } from './components/views/AnalyticsView.tsx';
import { ProjectsView } from './components/views/ProjectsView.tsx';
import { CreateProjectView } from './components/views/CreateProjectView.tsx';
import { CollaborationsView } from './components/views/CollaborationsView.tsx';
import { PapersView } from './components/views/PapersView.tsx';
import { SubmissionsView } from './components/views/SubmissionsView.tsx';
import { DatasetsView } from './components/views/DatasetsView.tsx';
import { DatasetDiscoveryView } from './components/views/DatasetDiscoveryView.tsx';
import { ResearchLibraryView } from './components/views/ResearchLibraryView.tsx';
import { InquiriesView } from './components/views/InquiriesView.tsx';
import { ReviewerWorkspaceView } from './components/views/ReviewerWorkspaceView.tsx';
import { AdminDashboardView } from './components/views/AdminDashboardView.tsx';
import { PublicResearchersView } from './components/views/PublicResearchersView.tsx';
import { PublicationsView } from './components/views/PublicationsView.tsx';
import { FeedbackView } from './components/views/FeedbackView.tsx';
import { MentorsView } from './components/views/MentorsView.tsx';
import { NotificationsView } from './components/views/NotificationsView.tsx';
import { ProfileView } from './components/views/ProfileView.tsx';
import { SettingsView } from './components/views/SettingsView.tsx';

const DEFAULT_SETTINGS: UserSettings = {
  emailNotifications: true,
  deadlineReminders: true,
  reviewerAlerts: true,
  collaborationAlerts: true,
  digestFrequency: 'Weekly',
  profileVisibility: 'Academic Network',
  datasetDefaultAccess: 'Restricted',
  orcidPublicSync: true,
  showEmailInDirectory: false,
};

function normalizeAccessLevel(val: string): 'Public' | 'Restricted' | 'Private' {
  if (val === 'Public' || val === 'Private') return val;
  return 'Restricted';
}

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showPublicDiscovery, setShowPublicDiscovery] = useState(false);
  const [showPublicLibrary, setShowPublicLibrary] = useState(false);
  const [showPublicResearchers, setShowPublicResearchers] = useState(false);
  const [invitePreview, setInvitePreview] = useState<InvitationPreview | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);

  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [selectedPaperId, setSelectedPaperId] = useState<number | null>(null);
  const [openCreatePaper, setOpenCreatePaper] = useState(false);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | null>(null);
  const [openCreateDataset, setOpenCreateDataset] = useState(false);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<number | null>(null);
  const [focusFeedbackSubmissionId, setFocusFeedbackSubmissionId] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [profile, setProfile] = useState<ResearcherProfile | null>(null);
  const [projects, setProjects] = useState<ResearchProject[]>([]);
  const [teams, setTeams] = useState<Collaboration[]>([]);
  const [invitations, setInvitations] = useState<CollaborationInvitation[]>([]);
  const [directory, setDirectory] = useState<DirectoryResearcher[]>([]);
  const [papers, setPapers] = useState<ResearchPaper[]>([]);
  const [submissions, setSubmissions] = useState<ResearchSubmission[]>([]);
  const [feedback, setFeedback] = useState<ReviewerFeedbackItem[]>([]);
  const [datasets, setDatasets] = useState<DatasetItem[]>([]);
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [messages, setMessages] = useState<MentorMessage[]>([]);
  const [publications, setPublications] = useState<PublicationItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setNotice({ type, message });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('invite')?.trim();
    if (!token || (invitePreview && invitePreview.token === token)) return;
    let cancelled = false;
    void fetch(`/api/public/invitations/${encodeURIComponent(token)}`)
      .then((res) => (res.ok ? (res.json() as Promise<InvitationPreview>) : null))
      .then((preview) => {
        if (!cancelled && preview) setInvitePreview(preview);
      })
      .catch(() => {
        // Invalid or temporarily unreachable token — will retry on auth transition
      });
    return () => {
      cancelled = true;
    };
  }, [authUser, invitePreview]);

  const clearInviteUrl = () => {
    setInvitePreview(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  };

  const refreshAll = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setLoadError('');
    try {
      const [
        dashRes,
        analyticsRes,
        profileRes,
        projectsRes,
        collabRes,
        papersRes,
        subsRes,
        fbRes,
        dsRes,
        mentorsRes,
        pubsRes,
        notifsRes,
        settingsRes,
      ] = await Promise.all([
        apiRequest<DashboardData>('/api/dashboard'),
        apiRequest<AnalyticsData>('/api/analytics'),
        apiRequest<ResearcherProfile>('/api/profile'),
        apiRequest<ResearchProject[]>('/api/projects'),
        apiRequest<{
          teams: Collaboration[];
          invitations: CollaborationInvitation[];
          directory: DirectoryResearcher[];
        }>('/api/collaborations'),
        apiRequest<ResearchPaper[]>('/api/papers'),
        apiRequest<ResearchSubmission[]>('/api/submissions'),
        apiRequest<ReviewerFeedbackItem[]>('/api/feedback'),
        apiRequest<DatasetItem[]>('/api/datasets'),
        apiRequest<{ mentors: Mentor[]; messages: MentorMessage[] }>('/api/mentors'),
        apiRequest<PublicationItem[]>('/api/publications'),
        apiRequest<NotificationItem[]>('/api/notifications'),
        apiRequest<UserSettings>('/api/settings'),
      ]);

      setDashboard(dashRes);
      setAnalytics(analyticsRes);
      setProfile(profileRes);
      setProjects(projectsRes);
      setTeams(collabRes.teams);
      setInvitations(collabRes.invitations);
      setDirectory(collabRes.directory);
      setPapers(papersRes);
      setSubmissions(subsRes);
      setFeedback(fbRes);
      setDatasets(dsRes);
      setMentors(mentorsRes.mentors);
      setMessages(mentorsRes.messages);
      setPublications(pubsRes);
      setNotifications(notifsRes);
      setSettings(settingsRes);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load your workspace records right now.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && authUser) {
      void refreshAll();
    }
  }, [authReady, authUser, refreshAll]);

  const handleLogout = async () => {
    try {
      await logOut();
      setDashboard(null);
      setProfile(null);
      setActiveRoute('dashboard');
      setSelectedProjectId(null);
      setSelectedPaperId(null);
      setSelectedDatasetId(null);
      setSelectedSubmissionId(null);
      setFocusFeedbackSubmissionId(null);
    } catch {
      notify('error', 'Unable to sign out right now.');
    }
  };

  const handleNavigate = (route: NavRoute) => {
    setActiveRoute(route);
    if (route !== 'projects') setSelectedProjectId(null);
    if (route !== 'papers') {
      setSelectedPaperId(null);
      setOpenCreatePaper(false);
    }
    if (route !== 'datasets') {
      setSelectedDatasetId(null);
      setOpenCreateDataset(false);
    }
    if (route !== 'feedback') setFocusFeedbackSubmissionId(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openModuleItem = (route: NavRoute, targetId?: number | null) => {
    setSelectedProjectId(route === 'projects' && targetId ? targetId : null);
    setSelectedPaperId(route === 'papers' && targetId ? targetId : null);
    setOpenCreatePaper(false);
    setSelectedDatasetId(route === 'datasets' && targetId ? targetId : null);
    setOpenCreateDataset(false);
    if (route === 'submissions' && targetId) {
      setSelectedSubmissionId(targetId);
    }
    setFocusFeedbackSubmissionId(route === 'feedback' && targetId ? targetId : null);
    setActiveRoute(route);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <p className="text-[13.5px] text-[#5B6472]">Loading ResearchHub…</p>
      </div>
    );
  }

  const handleRespondToInviteLink = async (status: 'Accepted' | 'Declined') => {
    if (!invitePreview) return;
    setInviteBusy(true);
    try {
      await apiRequest(`/api/collaborations/invitations/token/${encodeURIComponent(invitePreview.token)}/respond`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      clearInviteUrl();
      await refreshAll();
      notify(
        'success',
        status === 'Accepted'
          ? 'Invitation accepted. You now have access to the shared project.'
          : 'Invitation declined.'
      );
      if (status === 'Accepted') {
        setActiveRoute('projects');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to respond to this invitation.');
    } finally {
      setInviteBusy(false);
    }
  };

  if (!authUser) {
    if (showPublicDiscovery) {
      return (
        <DatasetDiscoveryView
          publicMode
          onExitPublicMode={() => setShowPublicDiscovery(false)}
        />
      );
    }
    if (showPublicLibrary) {
      return (
        <ResearchLibraryView
          publicMode
          onExitPublicMode={() => setShowPublicLibrary(false)}
        />
      );
    }
    if (showPublicResearchers) {
      return (
        <PublicResearchersView
          onBackToAuth={() => setShowPublicResearchers(false)}
        />
      );
    }
    return (
      <AuthScreen
        invitePreview={invitePreview}
        onOpenPublicDiscovery={() => setShowPublicDiscovery(true)}
        onOpenPublicLibrary={() => setShowPublicLibrary(true)}
        onOpenPublicResearchers={() => setShowPublicResearchers(true)}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={handleNavigate}
      onOpenItem={openModuleItem}
      profile={profile}
      unreadCount={unreadCount}
      onLogout={() => void handleLogout()}
    >
      {invitePreview && invitePreview.status === 'Pending' && !invitePreview.expired ? (
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 rounded-md border border-[#CBD5E1] bg-[#EEF2F7] text-[13px] text-[#202A36]">
          <div className="flex items-start gap-3">
            <Mail className="w-4 h-4 text-[#334E70] mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold text-[#202A36]">
                Collaboration invitation from {invitePreview.senderName}
              </p>
              <p className="text-[#475569] mt-0.5">
                Join <span className="font-medium">{invitePreview.projectTitle}</span> ({invitePreview.domain}) as{' '}
                <span className="font-medium">{invitePreview.proposedRole}</span>.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={inviteBusy}
              onClick={() => void handleRespondToInviteLink('Accepted')}
              className={primaryBtnClass}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Accept</span>
            </button>
            <button
              type="button"
              disabled={inviteBusy}
              onClick={() => void handleRespondToInviteLink('Declined')}
              className={secondaryBtnClass}
            >
              Decline
            </button>
            <button
              type="button"
              disabled={inviteBusy}
              onClick={clearInviteUrl}
              className="text-[12px] text-[#5B6472] hover:text-[#202A36] px-2 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {loadError ? (
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-md border border-[#E6C7C7] bg-[#FAF0F0] text-[#993838] text-[13px]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className={secondaryBtnClass}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : null}

      {activeRoute === 'dashboard' ? (
        <DashboardView
          data={dashboard}
          profile={profile}
          loading={loading}
          onNavigate={openModuleItem}
          onOpenProject={(projectId) => openModuleItem('projects', projectId)}
          onOpenSubmission={(submissionId) => openModuleItem('submissions', submissionId)}
          onOpenFeedback={(submissionId) => openModuleItem('feedback', submissionId)}
          onQuickUploadPaper={() => {
            setSelectedPaperId(null);
            setOpenCreatePaper(true);
            setActiveRoute('papers');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          onQuickAddDataset={() => {
            setSelectedDatasetId(null);
            setOpenCreateDataset(true);
            setActiveRoute('datasets');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      ) : null}

      {activeRoute === 'analytics' ? (
        <AnalyticsView data={analytics} loading={loading} />
      ) : null}

      {activeRoute === 'projects' ? (
        <ProjectsView
          projects={projects}
          papers={papers}
          datasets={datasets}
          currentUserId={profile?.userId ?? null}
          selectedProjectId={selectedProjectId}
          onSelectProject={setSelectedProjectId}
          onOpenPaper={(paperId) => openModuleItem('papers', paperId)}
          onOpenDataset={(datasetId) => openModuleItem('datasets', datasetId)}
          onCreateNew={() => handleNavigate('create-project')}
          onRefresh={refreshAll}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'create-project' ? (
        <CreateProjectView
          profile={profile}
          onCreated={async () => {
            await refreshAll();
            handleNavigate('projects');
          }}
          onCancel={() => handleNavigate('projects')}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'collaborations' ? (
        <CollaborationsView
          teams={teams}
          invitations={invitations}
          directory={directory}
          projects={projects}
          profile={profile}
          onRefresh={refreshAll}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'papers' ? (
        <PapersView
          papers={papers}
          projects={projects}
          selectedPaperId={selectedPaperId}
          onSelectPaper={setSelectedPaperId}
          openCreate={openCreatePaper}
          onClearOpenCreate={() => setOpenCreatePaper(false)}
          onRefresh={refreshAll}
          notify={notify}
          onOpenSubmission={(submissionId) => openModuleItem('submissions', submissionId ?? null)}
        />
      ) : null}

      {activeRoute === 'publications' ? (
        <PublicationsView
          publications={publications}
          onRefresh={refreshAll}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'datasets' ? (
        <DatasetsView
          datasets={datasets}
          projects={projects}
          selectedDatasetId={selectedDatasetId}
          onSelectDataset={setSelectedDatasetId}
          openCreate={openCreateDataset}
          onClearOpenCreate={() => setOpenCreateDataset(false)}
          defaultAccessLevel={normalizeAccessLevel(settings.datasetDefaultAccess)}
          onOpenProject={(projectId) => openModuleItem('projects', projectId)}
          onOpenDiscovery={() => handleNavigate('discovery')}
          onRefresh={refreshAll}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'discovery' ? (
        <DatasetDiscoveryView
          onOpenMyDatasets={() => handleNavigate('datasets')}
        />
      ) : null}

      {activeRoute === 'library' ? (
        <ResearchLibraryView notify={notify} />
      ) : null}

      {activeRoute === 'inquiries' ? (
        <InquiriesView notify={notify} onRefreshShell={refreshAll} />
      ) : null}

      {activeRoute === 'submissions' ? (
        <SubmissionsView
          submissions={submissions}
          papers={papers}
          selectedSubmissionId={selectedSubmissionId}
          onSelectSubmission={setSelectedSubmissionId}
          onOpenPaper={(paperId) => openModuleItem('papers', paperId)}
          onOpenFeedback={(submissionId) => openModuleItem('feedback', submissionId)}
          onRefresh={refreshAll}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'feedback' ? (
        <FeedbackView
          feedback={feedback}
          focusSubmissionId={focusFeedbackSubmissionId}
          onClearFocus={() => setFocusFeedbackSubmissionId(null)}
          onOpenPaper={(paperId) => openModuleItem('papers', paperId)}
          onOpenSubmission={(submissionId) => openModuleItem('submissions', submissionId)}
          onRefresh={refreshAll}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'reviewer' ? (
        <ReviewerWorkspaceView notify={notify} onRefreshShell={refreshAll} />
      ) : null}

      {activeRoute === 'mentors' ? (
        <MentorsView
          mentors={mentors}
          messages={messages}
          projects={projects}
          onRefresh={refreshAll}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'admin' ? (
        <AdminDashboardView notify={notify} />
      ) : null}

      {activeRoute === 'notifications' ? (
        <NotificationsView
          notifications={notifications}
          onRefresh={refreshAll}
          onNavigate={openModuleItem}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'profile' ? (
        <ProfileView
          profile={profile}
          publications={publications}
          projectCount={projects.filter((p) => !p.archived).length}
          paperCount={papers.length}
          datasetCount={datasets.length}
          collaborationCount={teams.length}
          onRefresh={refreshAll}
          notify={notify}
        />
      ) : null}

      {activeRoute === 'settings' ? (
        <SettingsView
          settings={settings}
          profile={profile}
          onRefresh={refreshAll}
          onLogout={() => void handleLogout()}
          notify={notify}
        />
      ) : null}

      <ToastNotice notice={notice} onDismiss={() => setNotice(null)} />
    </AppShell>
  );
}
