CREATE TABLE "academic_qualifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"degree" text NOT NULL,
	"field" text NOT NULL,
	"institution" text NOT NULL,
	"year" text NOT NULL,
	"honors" text DEFAULT '' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activity_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"actor_name" text DEFAULT '' NOT NULL,
	"entity_type" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"target_module" text DEFAULT 'dashboard' NOT NULL,
	"target_id" integer,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"admin_user_id" integer NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" integer,
	"summary" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collaboration_invitations" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"sender_user_id" integer,
	"recipient_user_id" integer,
	"project_id" integer,
	"invite_token" text,
	"expires_at" timestamp,
	"direction" text DEFAULT 'incoming' NOT NULL,
	"counterpart_name" text NOT NULL,
	"counterpart_institution" text DEFAULT '' NOT NULL,
	"counterpart_email" text DEFAULT '' NOT NULL,
	"project_title" text NOT NULL,
	"domain" text NOT NULL,
	"proposed_role" text DEFAULT 'Co-Investigator' NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'Pending' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "collaboration_invitations_invite_token_unique" UNIQUE("invite_token")
);
--> statement-breakpoint
CREATE TABLE "collaborations" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"team_name" text NOT NULL,
	"project_id" integer,
	"domain" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"lead_name" text NOT NULL,
	"members_summary" text DEFAULT '' NOT NULL,
	"shared_documents" text DEFAULT '' NOT NULL,
	"recent_activity" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'Active' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dataset_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"dataset_id" integer NOT NULL,
	"version_number" integer NOT NULL,
	"file_name" text NOT NULL,
	"file_mime_type" text DEFAULT 'text/csv' NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"file_content_base64" text DEFAULT '' NOT NULL,
	"record_count" integer DEFAULT 0 NOT NULL,
	"change_note" text DEFAULT 'Initial dataset upload' NOT NULL,
	"uploaded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "datasets" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"project_id" integer,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"keywords" text DEFAULT '' NOT NULL,
	"format" text DEFAULT 'CSV' NOT NULL,
	"license" text DEFAULT 'CC BY 4.0' NOT NULL,
	"metadata_summary" text DEFAULT '' NOT NULL,
	"access_level" text DEFAULT 'Private' NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mentor_application_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"file_name" text NOT NULL,
	"file_mime_type" text DEFAULT 'application/pdf' NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"file_content_base64" text DEFAULT '' NOT NULL,
	"uploaded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mentor_applications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"institution" text NOT NULL,
	"department" text DEFAULT '' NOT NULL,
	"designation" text NOT NULL,
	"academic_qualifications" text NOT NULL,
	"research_domains" text NOT NULL,
	"professional_email" text NOT NULL,
	"orcid_id" text DEFAULT '' NOT NULL,
	"biography" text DEFAULT '' NOT NULL,
	"office_hours" text DEFAULT '' NOT NULL,
	"verification_status" text DEFAULT 'Not Submitted' NOT NULL,
	"submitted_at" timestamp,
	"reviewed_at" timestamp,
	"reviewed_by_user_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mentor_applications_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "mentor_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"researcher_user_id" integer NOT NULL,
	"mentor_user_id" integer NOT NULL,
	"project_id" integer,
	"status" text DEFAULT 'Requested' NOT NULL,
	"request_message" text DEFAULT '' NOT NULL,
	"admin_notes" text DEFAULT '' NOT NULL,
	"assigned_by_user_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mentor_thread_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"assignment_id" integer NOT NULL,
	"project_id" integer,
	"sender_user_id" integer NOT NULL,
	"sender_role" text DEFAULT 'researcher' NOT NULL,
	"message_type" text DEFAULT 'message' NOT NULL,
	"body" text NOT NULL,
	"is_addressed" boolean DEFAULT false NOT NULL,
	"addressed_at" text DEFAULT '' NOT NULL,
	"researcher_response" text DEFAULT '' NOT NULL,
	"meeting_date" text DEFAULT '' NOT NULL,
	"meeting_topic" text DEFAULT '' NOT NULL,
	"meeting_status" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mentor_verification_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"actor_user_id" integer,
	"actor_name" text DEFAULT '' NOT NULL,
	"from_status" text DEFAULT '' NOT NULL,
	"to_status" text NOT NULL,
	"public_remarks" text DEFAULT '' NOT NULL,
	"private_admin_remarks" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mentors" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"title" text NOT NULL,
	"institution" text NOT NULL,
	"department" text NOT NULL,
	"specialization" text NOT NULL,
	"email" text NOT NULL,
	"avatar_url" text DEFAULT '' NOT NULL,
	"office_hours" text DEFAULT '' NOT NULL,
	"biography" text DEFAULT '' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"mentor_id" integer NOT NULL,
	"sender_role" text DEFAULT 'researcher' NOT NULL,
	"body" text NOT NULL,
	"is_meeting_request" boolean DEFAULT false NOT NULL,
	"meeting_date" text DEFAULT '' NOT NULL,
	"meeting_topic" text DEFAULT '' NOT NULL,
	"meeting_status" text DEFAULT '' NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moderation_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"reporter_user_id" integer NOT NULL,
	"reported_user_id" integer,
	"target_type" text DEFAULT 'inquiry' NOT NULL,
	"target_id" integer,
	"reason" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'Open' NOT NULL,
	"admin_remarks" text DEFAULT '' NOT NULL,
	"reviewed_by_user_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"target_module" text DEFAULT 'dashboard' NOT NULL,
	"target_id" integer,
	"is_read" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_authors" (
	"id" serial PRIMARY KEY NOT NULL,
	"paper_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"affiliation" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"author_order" integer DEFAULT 1 NOT NULL,
	"is_corresponding" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"paper_id" integer NOT NULL,
	"version_number" integer NOT NULL,
	"file_name" text NOT NULL,
	"file_mime_type" text DEFAULT 'application/pdf' NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"file_content_base64" text DEFAULT '' NOT NULL,
	"change_note" text DEFAULT 'Initial manuscript upload' NOT NULL,
	"uploaded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"user_id" integer,
	"full_name" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"role" text DEFAULT 'Contributor' NOT NULL,
	"responsibility" text DEFAULT '' NOT NULL,
	"contribution_note" text DEFAULT '' NOT NULL,
	"avatar_url" text DEFAULT '' NOT NULL,
	"joined_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_milestones" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"title" text NOT NULL,
	"due_date" text NOT NULL,
	"completed" boolean DEFAULT false NOT NULL,
	"completed_at" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "publications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"paper_id" integer,
	"title" text NOT NULL,
	"venue" text NOT NULL,
	"venue_type" text DEFAULT 'Journal Article' NOT NULL,
	"published_date" text NOT NULL,
	"doi" text DEFAULT '' NOT NULL,
	"authors_text" text NOT NULL,
	"domain" text NOT NULL,
	"citation_count" integer DEFAULT 0 NOT NULL,
	"abstract" text DEFAULT '' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_directory" (
	"id" serial PRIMARY KEY NOT NULL,
	"full_name" text NOT NULL,
	"designation" text NOT NULL,
	"institution" text NOT NULL,
	"department" text NOT NULL,
	"domain" text NOT NULL,
	"interests" text NOT NULL,
	"orcid_id" text NOT NULL,
	"email" text NOT NULL,
	"avatar_url" text DEFAULT '' NOT NULL,
	"publications_count" integer DEFAULT 0 NOT NULL,
	"biography" text DEFAULT '' NOT NULL,
	CONSTRAINT "research_directory_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "research_papers" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"project_id" integer,
	"title" text NOT NULL,
	"abstract" text NOT NULL,
	"keywords" text DEFAULT '' NOT NULL,
	"domain" text NOT NULL,
	"citations_text" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"objectives" text DEFAULT '' NOT NULL,
	"domain" text NOT NULL,
	"methodology" text DEFAULT '' NOT NULL,
	"leader_name" text NOT NULL,
	"start_date" text NOT NULL,
	"expected_end_date" text NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'Active' NOT NULL,
	"supporting_doc_name" text DEFAULT '' NOT NULL,
	"supporting_doc_mime" text DEFAULT '' NOT NULL,
	"supporting_doc_size" integer DEFAULT 0 NOT NULL,
	"supporting_doc_base64" text DEFAULT '' NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_submissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"paper_id" integer NOT NULL,
	"submission_code" text NOT NULL,
	"submission_date" text NOT NULL,
	"status" text DEFAULT 'Submitted' NOT NULL,
	"last_status_update" text NOT NULL,
	"assigned_reviewer" text DEFAULT 'Pending assignment' NOT NULL,
	"required_action" text DEFAULT 'None' NOT NULL,
	"status_history_json" text DEFAULT '[]' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "research_submissions_submission_code_unique" UNIQUE("submission_code")
);
--> statement-breakpoint
CREATE TABLE "researcher_inquiries" (
	"id" serial PRIMARY KEY NOT NULL,
	"sender_user_id" integer NOT NULL,
	"recipient_user_id" integer NOT NULL,
	"inquiry_type" text DEFAULT 'Research Question' NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"context_source" text DEFAULT '' NOT NULL,
	"context_url" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'Pending' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "researcher_inquiry_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"inquiry_id" integer NOT NULL,
	"sender_user_id" integer NOT NULL,
	"body" text NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "researcher_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"avatar_url" text DEFAULT '' NOT NULL,
	"designation" text DEFAULT 'Research Fellow' NOT NULL,
	"contact_phone" text DEFAULT '' NOT NULL,
	"biography" text DEFAULT '' NOT NULL,
	"institution" text DEFAULT '' NOT NULL,
	"department" text DEFAULT '' NOT NULL,
	"orcid_id" text DEFAULT '' NOT NULL,
	"research_interests" text DEFAULT '' NOT NULL,
	"research_domains" text DEFAULT '' NOT NULL,
	"skills" text DEFAULT '' NOT NULL,
	"experience" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "researcher_profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "reviewer_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"submission_id" integer NOT NULL,
	"reviewer_user_id" integer,
	"reviewer_name" text NOT NULL,
	"reviewer_affiliation" text DEFAULT '' NOT NULL,
	"assigned_date" text NOT NULL,
	"status" text DEFAULT 'Active' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviewer_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"submission_id" integer NOT NULL,
	"paper_id" integer NOT NULL,
	"reviewer_user_id" integer,
	"reviewer_name" text NOT NULL,
	"reviewer_affiliation" text DEFAULT '' NOT NULL,
	"feedback_date" text NOT NULL,
	"review_status" text DEFAULT 'Revision Required' NOT NULL,
	"comments" text NOT NULL,
	"requested_changes" text DEFAULT '' NOT NULL,
	"suggestions" text DEFAULT '' NOT NULL,
	"section_comments_json" text DEFAULT '[]' NOT NULL,
	"recommendation" text DEFAULT '' NOT NULL,
	"confidential_admin_remarks" text DEFAULT '' NOT NULL,
	"revision_deadline" text DEFAULT '' NOT NULL,
	"researcher_response" text DEFAULT '' NOT NULL,
	"responded_at" text DEFAULT '' NOT NULL,
	"is_resolved" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_external_papers" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"external_id" text NOT NULL,
	"source" text NOT NULL,
	"source_label" text NOT NULL,
	"title" text NOT NULL,
	"authors_text" text DEFAULT '' NOT NULL,
	"abstract" text DEFAULT '' NOT NULL,
	"publication_date" text DEFAULT '' NOT NULL,
	"year" integer,
	"venue" text DEFAULT '' NOT NULL,
	"doi" text DEFAULT '' NOT NULL,
	"work_type" text DEFAULT 'other' NOT NULL,
	"is_open_access" boolean DEFAULT false NOT NULL,
	"access_label" text DEFAULT 'Unknown' NOT NULL,
	"source_url" text DEFAULT '' NOT NULL,
	"full_text_url" text DEFAULT '' NOT NULL,
	"domain" text DEFAULT '' NOT NULL,
	"keywords_text" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_blocks" (
	"id" serial PRIMARY KEY NOT NULL,
	"blocker_user_id" integer NOT NULL,
	"blocked_user_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"email_notifications" boolean DEFAULT true NOT NULL,
	"deadline_reminders" boolean DEFAULT true NOT NULL,
	"reviewer_alerts" boolean DEFAULT true NOT NULL,
	"collaboration_alerts" boolean DEFAULT true NOT NULL,
	"digest_frequency" text DEFAULT 'Weekly' NOT NULL,
	"profile_visibility" text DEFAULT 'Academic Network' NOT NULL,
	"dataset_default_access" text DEFAULT 'Restricted' NOT NULL,
	"orcid_public_sync" boolean DEFAULT true NOT NULL,
	"show_email_in_directory" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_settings_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"email" text NOT NULL,
	"role" text DEFAULT 'RESEARCHER' NOT NULL,
	"account_status" text DEFAULT 'Active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
ALTER TABLE "academic_qualifications" ADD CONSTRAINT "academic_qualifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaboration_invitations" ADD CONSTRAINT "collaboration_invitations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaboration_invitations" ADD CONSTRAINT "collaboration_invitations_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaboration_invitations" ADD CONSTRAINT "collaboration_invitations_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaboration_invitations" ADD CONSTRAINT "collaboration_invitations_project_id_research_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."research_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaborations" ADD CONSTRAINT "collaborations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaborations" ADD CONSTRAINT "collaborations_project_id_research_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."research_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_versions" ADD CONSTRAINT "dataset_versions_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_project_id_research_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."research_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_application_documents" ADD CONSTRAINT "mentor_application_documents_application_id_mentor_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."mentor_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_applications" ADD CONSTRAINT "mentor_applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_applications" ADD CONSTRAINT "mentor_applications_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_assignments" ADD CONSTRAINT "mentor_assignments_researcher_user_id_users_id_fk" FOREIGN KEY ("researcher_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_assignments" ADD CONSTRAINT "mentor_assignments_mentor_user_id_users_id_fk" FOREIGN KEY ("mentor_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_assignments" ADD CONSTRAINT "mentor_assignments_project_id_research_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."research_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_assignments" ADD CONSTRAINT "mentor_assignments_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_thread_messages" ADD CONSTRAINT "mentor_thread_messages_assignment_id_mentor_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."mentor_assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_thread_messages" ADD CONSTRAINT "mentor_thread_messages_project_id_research_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."research_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_thread_messages" ADD CONSTRAINT "mentor_thread_messages_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_verification_history" ADD CONSTRAINT "mentor_verification_history_application_id_mentor_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."mentor_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_verification_history" ADD CONSTRAINT "mentor_verification_history_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentors" ADD CONSTRAINT "mentors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_mentor_id_mentors_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."mentors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_reporter_user_id_users_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_reported_user_id_users_id_fk" FOREIGN KEY ("reported_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_authors" ADD CONSTRAINT "paper_authors_paper_id_research_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."research_papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_versions" ADD CONSTRAINT "paper_versions_paper_id_research_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."research_papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_research_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."research_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_project_id_research_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."research_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_paper_id_research_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."research_papers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_papers" ADD CONSTRAINT "research_papers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_papers" ADD CONSTRAINT "research_papers_project_id_research_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."research_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_projects" ADD CONSTRAINT "research_projects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_submissions" ADD CONSTRAINT "research_submissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_submissions" ADD CONSTRAINT "research_submissions_paper_id_research_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."research_papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "researcher_inquiries" ADD CONSTRAINT "researcher_inquiries_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "researcher_inquiries" ADD CONSTRAINT "researcher_inquiries_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "researcher_inquiry_messages" ADD CONSTRAINT "researcher_inquiry_messages_inquiry_id_researcher_inquiries_id_fk" FOREIGN KEY ("inquiry_id") REFERENCES "public"."researcher_inquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "researcher_inquiry_messages" ADD CONSTRAINT "researcher_inquiry_messages_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "researcher_profiles" ADD CONSTRAINT "researcher_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviewer_assignments" ADD CONSTRAINT "reviewer_assignments_submission_id_research_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."research_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviewer_assignments" ADD CONSTRAINT "reviewer_assignments_reviewer_user_id_users_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviewer_feedback" ADD CONSTRAINT "reviewer_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviewer_feedback" ADD CONSTRAINT "reviewer_feedback_submission_id_research_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."research_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviewer_feedback" ADD CONSTRAINT "reviewer_feedback_paper_id_research_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."research_papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviewer_feedback" ADD CONSTRAINT "reviewer_feedback_reviewer_user_id_users_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_external_papers" ADD CONSTRAINT "saved_external_papers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocker_user_id_users_id_fk" FOREIGN KEY ("blocker_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocked_user_id_users_id_fk" FOREIGN KEY ("blocked_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;