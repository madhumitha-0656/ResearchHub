# ResearchHub – API Reference

All endpoints are served under `/api`. Authenticated routes require `Authorization: Bearer <Firebase ID Token>`. Role-restricted routes enforce `RESEARCHER` / `MENTOR` / `REVIEWER` / `ADMIN` on the server.

## Public (No Authentication Required)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/public/researchers` | Directory of active `Public` researcher profiles |
| `GET` | `/api/public/discovery` | OpenAIRE / Zenodo external dataset discovery |
| `GET` | `/api/public/invitations/:token` | Safe invitation preview (masked recipient email) |
| `GET` | `/api/library/search?q=&year=&source=&domain=&access=` | External Research Library (OpenAlex, Crossref, OpenAIRE, Europe PMC, arXiv, Zenodo) |
| `GET` | `/api/library/doi?doi=` | Genuine DOI metadata lookup (Crossref / OpenAlex) |

## Phase 1 Core (Authenticated)
- `/api/auth/me`, `/api/dashboard`, `/api/analytics`, `/api/profile`, `/api/settings`
- `/api/projects`, `/api/projects/:id`, milestones, members, supporting document upload/download
- `/api/collaborations`, `/api/collaborations/invitations`, `/api/collaborations/invitations/token/:token/respond`, `/api/directory/researchers`, `/api/researchers/:id/profile`
- `/api/papers`, versions, PDF uploads/downloads, `/api/submissions`, `/api/feedback`, `/api/feedback/:id/respond`, `/api/publications`
- `/api/datasets`, versions, `/api/notifications`, `/api/mentors`

## Phase 2: Mentor Verification & Assignments (Authenticated)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/mentor-applications/me` | Own application, documents, and public verification history (`privateAdminRemarks` stripped) |
| `PUT` | `/api/mentor-applications/me` | Save/update mentor application draft |
| `POST` | `/api/mentor-applications/me/submit` | Submit application for admin review (`Verification Pending`) |
| `POST` | `/api/mentor-applications/me/documents` | Upload supporting credential (PDF/DOCX/PNG/JPG, 8 MB max) |
| `GET` | `/api/mentor-applications/:appId/documents/:docId/download` | Authorized download (owner or `ADMIN`) |
| `DELETE` | `/api/mentor-applications/me/documents/:docId` | Delete own supporting document |
| `GET` | `/api/mentors/verified` | List only `Verified` active mentors |
| `GET` | `/api/mentor-assignments` | View own mentorship assignments |
| `POST` | `/api/mentor-assignments/request` | Request mentorship from a `Verified` mentor |
| `PATCH` | `/api/mentor-assignments/:id/respond` | Accept, decline, or end mentorship |

## Phase 3: Saved External Research Library (Authenticated)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/library/saved` | List user's saved external papers |
| `POST` | `/api/library/saved` | Bookmark an external paper |
| `PATCH` | `/api/library/saved/:id` | Update personal reading notes |
| `DELETE` | `/api/library/saved/:id` | Remove saved paper |

## Phase 4: Researcher Inquiries, Blocking & Reports (Authenticated)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/inquiries` | List inbox & sent inquiries with unread counts |
| `POST` | `/api/inquiries` | Send structured inquiry (rate-limited, block & privacy checked) |
| `GET` | `/api/inquiries/:id` | Fetch thread and mark incoming messages read |
| `PATCH` | `/api/inquiries/:id/status` | Recipient accepts or declines inquiry |
| `POST` | `/api/inquiries/:id/messages` | Reply inside inquiry thread (rate-limited, block checked) |
| `GET` / `POST` / `DELETE` | `/api/blocks`, `/api/blocks/:blockedUserId` | Manage blocked users |
| `POST` | `/api/reports` | Submit moderation report to admins |

## Phase 5: Reviewer Workspace (`REVIEWER` or `ADMIN`)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/reviewer/assignments` | List only assigned submissions, paper versions, and feedback |
| `GET` | `/api/reviewer/papers/:paperId/versions/:versionId/download` | Download manuscript file for an assigned submission |
| `POST` | `/api/reviewer/submissions/:submissionId/feedback` | Submit structured review, section comments, recommendation, and confidential admin remarks |
| `POST` | `/api/feedback/:id/section-response` | Author response to an individual section-specific comment (any authenticated paper owner) |

## Phase 6: Mentorship Threads, Admin Governance & Global Search
| Method | Endpoint | Role | Purpose |
| --- | --- | --- | --- |
| `GET` / `POST` | `/api/mentor-assignments/:id/messages` | Participant | Two-way thread, remarks, meeting requests (`?q=` search) |
| `PATCH` | `/api/mentor-thread-messages/:id` | Participant | Update meeting status (`Pending/Accepted/Declined/Completed`) or mark remark addressed |
| `GET` | `/api/admin/dashboard` | `ADMIN` | Platform counts, applications, assignments, accounts, submissions, reports, audit log |
| `POST` | `/api/admin/mentor-applications/:id/review` | `ADMIN` | Update verification status with public & private remarks |
| `POST` | `/api/admin/mentor-assignments` | `ADMIN` | Assign verified mentor to researcher |
| `PATCH` | `/api/admin/users/:id/status` | `ADMIN` | Suspend or reactivate account |
| `PATCH` | `/api/admin/users/:id/role` | `ADMIN` | Update user role |
| `POST` | `/api/admin/submissions/:id/assign-reviewer` | `ADMIN` | Assign peer reviewer to submission |
| `PATCH` | `/api/admin/submissions/:id/status` | `ADMIN` | Update submission workflow status |
| `PATCH` | `/api/admin/reports/:id` | `ADMIN` | Review/resolve moderation report |
| `GET` | `/api/search?q=` | Authenticated | Permission-scoped global search across projects, papers, datasets, saved library, and opted-in researchers |
