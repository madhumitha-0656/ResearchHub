export const RESEARCH_DOMAINS = [
  'Artificial Intelligence',
  'Data Science',
  'Cybersecurity',
  'Healthcare Technology',
  'Environmental Science',
  'Computer Vision',
  'Natural Language Processing',
] as const;

export const PROJECT_STATUSES = [
  'Draft',
  'Active',
  'Under Review',
  'On Hold',
  'Completed',
  'Archived',
] as const;

export const SUBMISSION_STATUSES = [
  'Draft',
  'Submitted',
  'Under Initial Review',
  'Under Peer Review',
  'Revision Required',
  'Resubmitted',
  'Approved',
  'Rejected',
  'Published',
] as const;

export const DATASET_CATEGORIES = [
  'Clinical & Healthcare',
  'Tabular & Statistical',
  'Computer Vision & Imaging',
  'Text & Corpora',
  'Security & Network Logs',
  'Environmental & Sensor',
  'Benchmark Suite',
] as const;

export const DATASET_ACCESS_LEVELS = ['Public', 'Restricted', 'Private'] as const;

export type UserRole = 'RESEARCHER' | 'MENTOR' | 'REVIEWER' | 'ADMIN';
export type ProjectAccessRole = 'owner' | 'member' | 'admin';

export interface AuthMe {
  id: number;
  email: string;
  role: UserRole;
  accountStatus: string;
  fullName: string;
}

export type NavRoute =
  | 'dashboard'
  | 'projects'
  | 'create-project'
  | 'collaborations'
  | 'papers'
  | 'publications'
  | 'datasets'
  | 'discovery'
  | 'library'
  | 'inquiries'
  | 'submissions'
  | 'feedback'
  | 'reviewer'
  | 'mentors'
  | 'admin'
  | 'notifications'
  | 'analytics'
  | 'profile'
  | 'settings';

export interface ResearcherProfile {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  role: string;
  avatarUrl: string;
  designation: string;
  contactPhone: string;
  biography: string;
  institution: string;
  department: string;
  orcidId: string;
  researchInterests: string;
  researchDomains: string;
  skills: string;
  experience: string;
  updatedAt: string;
  qualifications: AcademicQualification[];
  completionPercent: number;
}

export interface AcademicQualification {
  id: number;
  degree: string;
  field: string;
  institution: string;
  year: string;
  honors: string;
  isSample: boolean;
}

export interface ProjectMember {
  id: number;
  projectId: number;
  userId?: number | null;
  fullName: string;
  email: string;
  role: string;
  responsibility: string;
  contributionNote: string;
  avatarUrl: string;
  joinedAt: string;
}

export interface ProjectMilestone {
  id: number;
  projectId: number;
  title: string;
  dueDate: string;
  completed: boolean;
  completedAt: string;
}

export interface ResearchProject {
  id: number;
  userId?: number;
  accessRole?: ProjectAccessRole;
  ownerName?: string;
  title: string;
  description: string;
  objectives: string;
  domain: string;
  methodology: string;
  leaderName: string;
  startDate: string;
  expectedEndDate: string;
  progress: number;
  status: string;
  supportingDocName: string;
  supportingDocSize: number;
  archived: boolean;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
  members?: ProjectMember[];
  milestones?: ProjectMilestone[];
  memberCount?: number;
  activities?: ActivityEntry[];
}

export interface Collaboration {
  id: number;
  teamName: string;
  projectId: number | null;
  projectTitle?: string;
  domain: string;
  description: string;
  leadName: string;
  membersSummary: string;
  sharedDocuments: string;
  recentActivity: string;
  status: string;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CollaborationInvitation {
  id: number;
  direction: 'incoming' | 'outgoing';
  senderUserId?: number | null;
  recipientUserId?: number | null;
  projectId?: number | null;
  inviteToken?: string | null;
  inviteUrl?: string | null;
  inviteUrlWarning?: string | null;
  expiresAt?: string | null;
  senderName?: string;
  senderInstitution?: string;
  counterpartName: string;
  counterpartInstitution: string;
  counterpartEmail: string;
  projectTitle: string;
  domain: string;
  proposedRole: string;
  message: string;
  status: 'Pending' | 'Accepted' | 'Declined';
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InvitationPreview {
  token: string;
  senderName: string;
  senderInstitution: string;
  recipientName: string;
  recipientEmail: string;
  projectTitle: string;
  domain: string;
  proposedRole: string;
  message: string;
  status: 'Pending' | 'Accepted' | 'Declined';
  expiresAt: string | null;
  expired: boolean;
}

export interface DirectoryResearcher {
  id: number;
  userId?: number;
  role?: UserRole;
  fullName: string;
  designation: string;
  institution: string;
  department: string;
  domain: string;
  interests: string;
  orcidId: string;
  email: string;
  avatarUrl: string;
  publicationsCount: number;
  sharedProjectsCount?: number;
  biography: string;
  profileVisibility?: string;
  isSelf?: boolean;
}

export interface PublicResearcherProfile extends DirectoryResearcher {
  skills: string;
  experience: string;
  researchDomains: string;
  qualifications: Array<{
    id: number;
    degree: string;
    field: string;
    institution: string;
    year: string;
    honors: string;
  }>;
  publications: Array<{
    id: number;
    title: string;
    venue: string;
    venueType: string;
    publishedDate: string;
    doi: string;
    authorsText: string;
    domain: string;
    citationCount: number;
  }>;
  contributions: Array<{
    projectId: number;
    projectTitle: string;
    domain: string;
    role: string;
    contributionNote: string;
  }>;
}

export interface PaperAuthor {
  id: number;
  paperId: number;
  fullName: string;
  affiliation: string;
  email: string;
  authorOrder: number;
  isCorresponding: boolean;
}

export interface PaperVersion {
  id: number;
  paperId: number;
  versionNumber: number;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  changeNote: string;
  uploadedAt: string;
}

export interface ResearchPaper {
  id: number;
  projectId: number | null;
  projectTitle?: string;
  title: string;
  abstract: string;
  keywords: string;
  domain: string;
  citationsText: string;
  status: string;
  currentVersion: number;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
  authors?: PaperAuthor[];
  versions?: PaperVersion[];
  submissionInfo?: {
    id: number;
    paperId: number;
    submissionCode: string;
    status: string;
    assignedReviewer: string;
    lastStatusUpdate: string;
  } | null;
}

export interface StatusHistoryEntry {
  status: string;
  date: string;
  note: string;
  actor: string;
}

export interface ResearchSubmission {
  id: number;
  paperId: number;
  paperTitle?: string;
  paperDomain?: string;
  submissionCode: string;
  submissionDate: string;
  status: string;
  lastStatusUpdate: string;
  assignedReviewer: string;
  requiredAction: string;
  statusHistory: StatusHistoryEntry[];
  isSample: boolean;
  updatedAt: string;
}

export interface ReviewerFeedbackItem {
  id: number;
  submissionId: number;
  submissionCode?: string;
  submissionStatus?: string;
  paperId: number;
  paperTitle?: string;
  paperVersion?: number;
  reviewerName: string;
  reviewerAffiliation: string;
  feedbackDate: string;
  reviewStatus: string;
  comments: string;
  requestedChanges: string;
  suggestions?: string;
  recommendation?: string;
  sectionComments?: Array<{
    section: string;
    comment: string;
    type: string;
    response?: string;
    respondedAt?: string;
  }>;
  revisionDeadline: string;
  researcherResponse: string;
  respondedAt: string;
  isResolved: boolean;
  isSample: boolean;
}

export interface DatasetVersion {
  id: number;
  datasetId: number;
  versionNumber: number;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  recordCount: number;
  changeNote: string;
  uploadedAt: string;
}

export interface DatasetItem {
  id: number;
  projectId: number | null;
  projectTitle?: string;
  title: string;
  description: string;
  category: string;
  keywords: string;
  format: string;
  license: string;
  metadataSummary: string;
  accessLevel: 'Public' | 'Restricted' | 'Private';
  currentVersion: number;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
  versions?: DatasetVersion[];
}

export interface Mentor {
  id: number;
  fullName: string;
  title: string;
  institution: string;
  department: string;
  specialization: string;
  email: string;
  avatarUrl: string;
  officeHours: string;
  biography: string;
  isSample: boolean;
}

export interface MentorMessage {
  id: number;
  mentorId: number;
  senderRole: 'researcher' | 'mentor';
  body: string;
  isMeetingRequest: boolean;
  meetingDate: string;
  meetingTopic: string;
  meetingStatus: string;
  sentAt: string;
}

export interface NotificationItem {
  id: number;
  category: string;
  title: string;
  description: string;
  targetModule: NavRoute;
  targetId: number | null;
  isRead: boolean;
  isSample: boolean;
  createdAt: string;
}

export interface PublicationItem {
  id: number;
  paperId: number | null;
  title: string;
  venue: string;
  venueType: string;
  publishedDate: string;
  doi: string;
  authorsText: string;
  domain: string;
  citationCount: number;
  abstract: string;
  isSample: boolean;
}

export interface UserSettings {
  emailNotifications: boolean;
  deadlineReminders: boolean;
  reviewerAlerts: boolean;
  collaborationAlerts: boolean;
  digestFrequency: string;
  profileVisibility: string;
  datasetDefaultAccess: string;
  orcidPublicSync: boolean;
  showEmailInDirectory: boolean;
}

export interface ActivityEntry {
  id: number;
  entityType: string;
  title: string;
  summary: string;
  actorName?: string;
  targetModule: NavRoute;
  targetId: number | null;
  isSample: boolean;
  createdAt: string;
}

export interface DashboardData {
  stats: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    papersSubmitted: number;
    publishedPapers: number;
    pendingReviews: number;
    collaborations: number;
    totalDatasets: number;
    unreadNotifications: number;
  };
  recentProjects: ResearchProject[];
  submissions: ResearchSubmission[];
  activities: ActivityEntry[];
  deadlines: Array<{
    id: string;
    title: string;
    type: string;
    dueDate: string;
    targetModule: NavRoute;
    targetId: number | null;
  }>;
  activitySeries: Array<{
    month: string;
    projects: number;
    papers: number;
    datasets: number;
  }>;
}

export interface AnalyticsData {
  summary: DashboardData['stats'];
  projectProgressSeries: Array<{ name: string; progress: number; domain: string }>;
  monthlySubmissions: Array<{ month: string; submissions: number; publications: number }>;
  domainDistribution: Array<{ domain: string; projects: number; papers: number; datasets: number }>;
  completionBreakdown: Array<{ name: string; value: number }>;
}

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

export interface ExternalResearchPaper {
  id: string;
  source: 'openalex' | 'crossref' | 'openaire' | 'europepmc' | 'arxiv' | 'zenodo';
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
  accessLabel: string;
  sourceUrl: string;
  fullTextUrl: string;
  domain: string;
  keywords: string[];
  externalContactUrl: string;
}

export interface SavedExternalPaper {
  id: number;
  externalId: string;
  source: string;
  sourceLabel: string;
  title: string;
  authorsText: string;
  abstract: string;
  publicationDate: string;
  year: number | null;
  venue: string;
  doi: string;
  workType: string;
  isOpenAccess: boolean;
  accessLabel: string;
  sourceUrl: string;
  fullTextUrl: string;
  domain: string;
  keywordsText: string;
  notes: string;
  createdAt: string;
}

export interface MentorApplication {
  id: number;
  userId: number;
  fullName: string;
  institution: string;
  department: string;
  designation: string;
  academicQualifications: string;
  researchDomains: string;
  professionalEmail: string;
  orcidId: string;
  biography: string;
  officeHours: string;
  verificationStatus: string;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export interface VerifiedMentor {
  applicationId: number;
  userId: number;
  fullName: string;
  institution: string;
  department: string;
  designation: string;
  researchDomains: string;
  academicQualifications: string;
  orcidId: string;
  biography: string;
  officeHours: string;
  verificationStatus: string;
  avatarUrl: string;
}

export interface MentorAssignmentItem {
  id: number;
  researcherUserId: number;
  mentorUserId: number;
  projectId: number | null;
  projectTitle: string;
  status: string;
  requestMessage: string;
  researcherName: string;
  researcherInstitution: string;
  mentorName: string;
  mentorInstitution: string;
  mentorDesignation: string;
  mentorVerificationStatus: string;
  mentorDomains: string;
  mentorOfficeHours: string;
  mentorAvatarUrl: string;
  viewerRole: 'researcher' | 'mentor' | 'admin';
  createdAt: string;
}

export interface ResearcherInquiryItem {
  id: number;
  direction: 'inbox' | 'sent';
  senderUserId: number;
  recipientUserId: number;
  senderName: string;
  senderInstitution: string;
  recipientName: string;
  recipientInstitution: string;
  inquiryType: string;
  subject: string;
  body: string;
  contextSource: string;
  contextUrl: string;
  status: 'Pending' | 'Accepted' | 'Declined';
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}


