import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('RESEARCHER'),
  accountStatus: text('account_status').notNull().default('Active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const researcherProfiles = pgTable('researcher_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fullName: text('full_name').notNull(),
  avatarUrl: text('avatar_url').notNull().default(''),
  designation: text('designation').notNull().default('Research Fellow'),
  contactPhone: text('contact_phone').notNull().default(''),
  biography: text('biography').notNull().default(''),
  institution: text('institution').notNull().default(''),
  department: text('department').notNull().default(''),
  orcidId: text('orcid_id').notNull().default(''),
  researchInterests: text('research_interests').notNull().default(''),
  researchDomains: text('research_domains').notNull().default(''),
  skills: text('skills').notNull().default(''),
  experience: text('experience').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const academicQualifications = pgTable('academic_qualifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  degree: text('degree').notNull(),
  field: text('field').notNull(),
  institution: text('institution').notNull(),
  year: text('year').notNull(),
  honors: text('honors').notNull().default(''),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const researchProjects = pgTable('research_projects', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  objectives: text('objectives').notNull().default(''),
  domain: text('domain').notNull(),
  methodology: text('methodology').notNull().default(''),
  leaderName: text('leader_name').notNull(),
  startDate: text('start_date').notNull(),
  expectedEndDate: text('expected_end_date').notNull(),
  progress: integer('progress').notNull().default(0),
  status: text('status').notNull().default('Active'),
  supportingDocName: text('supporting_doc_name').notNull().default(''),
  supportingDocMime: text('supporting_doc_mime').notNull().default(''),
  supportingDocSize: integer('supporting_doc_size').notNull().default(0),
  supportingDocBase64: text('supporting_doc_base64').notNull().default(''),
  archived: boolean('archived').notNull().default(false),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projectMembers = pgTable('project_members', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => researchProjects.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().default(''),
  role: text('role').notNull().default('Contributor'),
  responsibility: text('responsibility').notNull().default(''),
  contributionNote: text('contribution_note').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const projectMilestones = pgTable('project_milestones', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => researchProjects.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  dueDate: text('due_date').notNull(),
  completed: boolean('completed').notNull().default(false),
  completedAt: text('completed_at').notNull().default(''),
});

export const collaborations = pgTable('collaborations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  teamName: text('team_name').notNull(),
  projectId: integer('project_id').references(() => researchProjects.id, {
    onDelete: 'set null',
  }),
  domain: text('domain').notNull(),
  description: text('description').notNull().default(''),
  leadName: text('lead_name').notNull(),
  membersSummary: text('members_summary').notNull().default(''),
  sharedDocuments: text('shared_documents').notNull().default(''),
  recentActivity: text('recent_activity').notNull().default(''),
  status: text('status').notNull().default('Active'),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const collaborationInvitations = pgTable('collaboration_invitations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  senderUserId: integer('sender_user_id').references(() => users.id, { onDelete: 'set null' }),
  recipientUserId: integer('recipient_user_id').references(() => users.id, { onDelete: 'set null' }),
  projectId: integer('project_id').references(() => researchProjects.id, { onDelete: 'set null' }),
  inviteToken: text('invite_token').unique(),
  expiresAt: timestamp('expires_at'),
  direction: text('direction').notNull().default('incoming'),
  counterpartName: text('counterpart_name').notNull(),
  counterpartInstitution: text('counterpart_institution').notNull().default(''),
  counterpartEmail: text('counterpart_email').notNull().default(''),
  projectTitle: text('project_title').notNull(),
  domain: text('domain').notNull(),
  proposedRole: text('proposed_role').notNull().default('Co-Investigator'),
  message: text('message').notNull().default(''),
  status: text('status').notNull().default('Pending'),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const researchDirectory = pgTable('research_directory', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  designation: text('designation').notNull(),
  institution: text('institution').notNull(),
  department: text('department').notNull(),
  domain: text('domain').notNull(),
  interests: text('interests').notNull(),
  orcidId: text('orcid_id').notNull(),
  email: text('email').notNull().unique(),
  avatarUrl: text('avatar_url').notNull().default(''),
  publicationsCount: integer('publications_count').notNull().default(0),
  biography: text('biography').notNull().default(''),
});

export const researchPapers = pgTable('research_papers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id').references(() => researchProjects.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  abstract: text('abstract').notNull(),
  keywords: text('keywords').notNull().default(''),
  domain: text('domain').notNull(),
  citationsText: text('citations_text').notNull().default(''),
  status: text('status').notNull().default('Draft'),
  currentVersion: integer('current_version').notNull().default(1),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const paperAuthors = pgTable('paper_authors', {
  id: serial('id').primaryKey(),
  paperId: integer('paper_id')
    .references(() => researchPapers.id, { onDelete: 'cascade' })
    .notNull(),
  fullName: text('full_name').notNull(),
  affiliation: text('affiliation').notNull().default(''),
  email: text('email').notNull().default(''),
  authorOrder: integer('author_order').notNull().default(1),
  isCorresponding: boolean('is_corresponding').notNull().default(false),
});

export const paperVersions = pgTable('paper_versions', {
  id: serial('id').primaryKey(),
  paperId: integer('paper_id')
    .references(() => researchPapers.id, { onDelete: 'cascade' })
    .notNull(),
  versionNumber: integer('version_number').notNull(),
  fileName: text('file_name').notNull(),
  fileMimeType: text('file_mime_type').notNull().default('application/pdf'),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  fileContentBase64: text('file_content_base64').notNull().default(''),
  changeNote: text('change_note').notNull().default('Initial manuscript upload'),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

export const researchSubmissions = pgTable('research_submissions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  paperId: integer('paper_id')
    .references(() => researchPapers.id, { onDelete: 'cascade' })
    .notNull(),
  submissionCode: text('submission_code').notNull().unique(),
  submissionDate: text('submission_date').notNull(),
  status: text('status').notNull().default('Submitted'),
  lastStatusUpdate: text('last_status_update').notNull(),
  assignedReviewer: text('assigned_reviewer').notNull().default('Pending assignment'),
  requiredAction: text('required_action').notNull().default('None'),
  statusHistoryJson: text('status_history_json').notNull().default('[]'),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const reviewerAssignments = pgTable('reviewer_assignments', {
  id: serial('id').primaryKey(),
  submissionId: integer('submission_id')
    .references(() => researchSubmissions.id, { onDelete: 'cascade' })
    .notNull(),
  reviewerUserId: integer('reviewer_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewerName: text('reviewer_name').notNull(),
  reviewerAffiliation: text('reviewer_affiliation').notNull().default(''),
  assignedDate: text('assigned_date').notNull(),
  status: text('status').notNull().default('Active'),
});

export const reviewerFeedback = pgTable('reviewer_feedback', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  submissionId: integer('submission_id')
    .references(() => researchSubmissions.id, { onDelete: 'cascade' })
    .notNull(),
  paperId: integer('paper_id')
    .references(() => researchPapers.id, { onDelete: 'cascade' })
    .notNull(),
  reviewerUserId: integer('reviewer_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewerName: text('reviewer_name').notNull(),
  reviewerAffiliation: text('reviewer_affiliation').notNull().default(''),
  feedbackDate: text('feedback_date').notNull(),
  reviewStatus: text('review_status').notNull().default('Revision Required'),
  comments: text('comments').notNull(),
  requestedChanges: text('requested_changes').notNull().default(''),
  suggestions: text('suggestions').notNull().default(''),
  sectionCommentsJson: text('section_comments_json').notNull().default('[]'),
  recommendation: text('recommendation').notNull().default(''),
  confidentialAdminRemarks: text('confidential_admin_remarks').notNull().default(''),
  revisionDeadline: text('revision_deadline').notNull().default(''),
  researcherResponse: text('researcher_response').notNull().default(''),
  respondedAt: text('responded_at').notNull().default(''),
  isResolved: boolean('is_resolved').notNull().default(false),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const datasets = pgTable('datasets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id').references(() => researchProjects.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  keywords: text('keywords').notNull().default(''),
  format: text('format').notNull().default('CSV'),
  license: text('license').notNull().default('CC BY 4.0'),
  metadataSummary: text('metadata_summary').notNull().default(''),
  accessLevel: text('access_level').notNull().default('Private'),
  currentVersion: integer('current_version').notNull().default(1),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const datasetVersions = pgTable('dataset_versions', {
  id: serial('id').primaryKey(),
  datasetId: integer('dataset_id')
    .references(() => datasets.id, { onDelete: 'cascade' })
    .notNull(),
  versionNumber: integer('version_number').notNull(),
  fileName: text('file_name').notNull(),
  fileMimeType: text('file_mime_type').notNull().default('text/csv'),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  fileContentBase64: text('file_content_base64').notNull().default(''),
  recordCount: integer('record_count').notNull().default(0),
  changeNote: text('change_note').notNull().default('Initial dataset upload'),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

export const mentors = pgTable('mentors', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  fullName: text('full_name').notNull(),
  title: text('title').notNull(),
  institution: text('institution').notNull(),
  department: text('department').notNull(),
  specialization: text('specialization').notNull(),
  email: text('email').notNull(),
  avatarUrl: text('avatar_url').notNull().default(''),
  officeHours: text('office_hours').notNull().default(''),
  biography: text('biography').notNull().default(''),
  isSample: boolean('is_sample').notNull().default(false),
});

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  mentorId: integer('mentor_id')
    .references(() => mentors.id, { onDelete: 'cascade' })
    .notNull(),
  senderRole: text('sender_role').notNull().default('researcher'),
  body: text('body').notNull(),
  isMeetingRequest: boolean('is_meeting_request').notNull().default(false),
  meetingDate: text('meeting_date').notNull().default(''),
  meetingTopic: text('meeting_topic').notNull().default(''),
  meetingStatus: text('meeting_status').notNull().default(''),
  sentAt: timestamp('sent_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  targetModule: text('target_module').notNull().default('dashboard'),
  targetId: integer('target_id'),
  isRead: boolean('is_read').notNull().default(false),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const publications = pgTable('publications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  paperId: integer('paper_id').references(() => researchPapers.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  venue: text('venue').notNull(),
  venueType: text('venue_type').notNull().default('Journal Article'),
  publishedDate: text('published_date').notNull(),
  doi: text('doi').notNull().default(''),
  authorsText: text('authors_text').notNull(),
  domain: text('domain').notNull(),
  citationCount: integer('citation_count').notNull().default(0),
  abstract: text('abstract').notNull().default(''),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  emailNotifications: boolean('email_notifications').notNull().default(true),
  deadlineReminders: boolean('deadline_reminders').notNull().default(true),
  reviewerAlerts: boolean('reviewer_alerts').notNull().default(true),
  collaborationAlerts: boolean('collaboration_alerts').notNull().default(true),
  digestFrequency: text('digest_frequency').notNull().default('Weekly'),
  profileVisibility: text('profile_visibility').notNull().default('Academic Network'),
  datasetDefaultAccess: text('dataset_default_access').notNull().default('Restricted'),
  orcidPublicSync: boolean('orcid_public_sync').notNull().default(true),
  showEmailInDirectory: boolean('show_email_in_directory').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const activityLog = pgTable('activity_log', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actorName: text('actor_name').notNull().default(''),
  entityType: text('entity_type').notNull(),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  targetModule: text('target_module').notNull().default('dashboard'),
  targetId: integer('target_id'),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== PHASE 2: MENTOR VERIFICATION & ASSIGNMENTS ====================

export const mentorApplications = pgTable('mentor_applications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fullName: text('full_name').notNull(),
  institution: text('institution').notNull(),
  department: text('department').notNull().default(''),
  designation: text('designation').notNull(),
  academicQualifications: text('academic_qualifications').notNull(),
  researchDomains: text('research_domains').notNull(),
  professionalEmail: text('professional_email').notNull(),
  orcidId: text('orcid_id').notNull().default(''),
  biography: text('biography').notNull().default(''),
  officeHours: text('office_hours').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('Not Submitted'),
  submittedAt: timestamp('submitted_at'),
  reviewedAt: timestamp('reviewed_at'),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mentorApplicationDocuments = pgTable('mentor_application_documents', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => mentorApplications.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  fileMimeType: text('file_mime_type').notNull().default('application/pdf'),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  fileContentBase64: text('file_content_base64').notNull().default(''),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

export const mentorVerificationHistory = pgTable('mentor_verification_history', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => mentorApplications.id, { onDelete: 'cascade' })
    .notNull(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorName: text('actor_name').notNull().default(''),
  fromStatus: text('from_status').notNull().default(''),
  toStatus: text('to_status').notNull(),
  publicRemarks: text('public_remarks').notNull().default(''),
  privateAdminRemarks: text('private_admin_remarks').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mentorAssignments = pgTable('mentor_assignments', {
  id: serial('id').primaryKey(),
  researcherUserId: integer('researcher_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  mentorUserId: integer('mentor_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id').references(() => researchProjects.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('Requested'),
  requestMessage: text('request_message').notNull().default(''),
  adminNotes: text('admin_notes').notNull().default(''),
  assignedByUserId: integer('assigned_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mentorThreadMessages = pgTable('mentor_thread_messages', {
  id: serial('id').primaryKey(),
  assignmentId: integer('assignment_id')
    .references(() => mentorAssignments.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id').references(() => researchProjects.id, { onDelete: 'set null' }),
  senderUserId: integer('sender_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  senderRole: text('sender_role').notNull().default('researcher'),
  messageType: text('message_type').notNull().default('message'),
  body: text('body').notNull(),
  isAddressed: boolean('is_addressed').notNull().default(false),
  addressedAt: text('addressed_at').notNull().default(''),
  researcherResponse: text('researcher_response').notNull().default(''),
  meetingDate: text('meeting_date').notNull().default(''),
  meetingTopic: text('meeting_topic').notNull().default(''),
  meetingStatus: text('meeting_status').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== PHASE 3: EXTERNAL RESEARCH LIBRARY ====================

export const savedExternalPapers = pgTable('saved_external_papers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  externalId: text('external_id').notNull(),
  source: text('source').notNull(),
  sourceLabel: text('source_label').notNull(),
  title: text('title').notNull(),
  authorsText: text('authors_text').notNull().default(''),
  abstract: text('abstract').notNull().default(''),
  publicationDate: text('publication_date').notNull().default(''),
  year: integer('year'),
  venue: text('venue').notNull().default(''),
  doi: text('doi').notNull().default(''),
  workType: text('work_type').notNull().default('other'),
  isOpenAccess: boolean('is_open_access').notNull().default(false),
  accessLabel: text('access_label').notNull().default('Unknown'),
  sourceUrl: text('source_url').notNull().default(''),
  fullTextUrl: text('full_text_url').notNull().default(''),
  domain: text('domain').notNull().default(''),
  keywordsText: text('keywords_text').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== PHASE 4: RESEARCHER INQUIRIES, BLOCKING & REPORTS ====================

export const researcherInquiries = pgTable('researcher_inquiries', {
  id: serial('id').primaryKey(),
  senderUserId: integer('sender_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  recipientUserId: integer('recipient_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  inquiryType: text('inquiry_type').notNull().default('Research Question'),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  contextSource: text('context_source').notNull().default(''),
  contextUrl: text('context_url').notNull().default(''),
  status: text('status').notNull().default('Pending'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const researcherInquiryMessages = pgTable('researcher_inquiry_messages', {
  id: serial('id').primaryKey(),
  inquiryId: integer('inquiry_id')
    .references(() => researcherInquiries.id, { onDelete: 'cascade' })
    .notNull(),
  senderUserId: integer('sender_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userBlocks = pgTable('user_blocks', {
  id: serial('id').primaryKey(),
  blockerUserId: integer('blocker_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  blockedUserId: integer('blocked_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const moderationReports = pgTable('moderation_reports', {
  id: serial('id').primaryKey(),
  reporterUserId: integer('reporter_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reportedUserId: integer('reported_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull().default('inquiry'),
  targetId: integer('target_id'),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('Open'),
  adminRemarks: text('admin_remarks').notNull().default(''),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ==================== PHASE 6: ADMIN AUDIT LOG ====================

export const adminAuditLog = pgTable('admin_audit_log', {
  id: serial('id').primaryKey(),
  adminUserId: integer('admin_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id'),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

