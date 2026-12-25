import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  real,
  serial,
  jsonb,
  pgEnum,
  uuid,
  varchar,
  date,
  unique,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// ─── ENUMS ────────────────────────────────────────────────────────────────────

export const userRoleEnum = pgEnum('user_role', ['SUPER_ADMIN', 'MANAGER', 'INTERN']);

export const squadEnum = pgEnum('squad', [
  'TECH',
  'OUTREACH',
  'CONTENT',
  'PRODUCT',
  'HR_DESIGN',
  'CBM',
]);

export const userStatusEnum = pgEnum('user_status', [
  'ACTIVE',
  'INACTIVE',
  'PROBATION',
  'ALUMNI',
]);

export const priorityEnum = pgEnum('priority', [
  'LOW',
  'MEDIUM',
  'HIGH',
  'URGENT',
]);

export const taskStatusEnum = pgEnum('task_status', [
  'TODO',
  'IN_PROGRESS',
  'REVIEW',
  'DONE',
  'BLOCKED',
]);

export const outreachTypeEnum = pgEnum('outreach_type', ['MENTOR', 'STUDENT']);

export const channelEnum = pgEnum('channel', [
  'WHATSAPP',
  'LINKEDIN',
  'INSTAGRAM',
  'EMAIL',
]);

export const outreachStatusEnum = pgEnum('outreach_status', [
  'NOT_CONTACTED',
  'CONTACTED',
  'INTERESTED',
  'SIGNED_UP',
  'REJECTED',
]);

export const contentTypeEnum = pgEnum('content_type', [
  'LINKEDIN_POST',
  'INSTAGRAM_REEL',
  'BLOG',
  'CAROUSEL',
  'VIDEO',
]);

export const contentStatusEnum = pgEnum('content_status', [
  'DRAFT',
  'REVIEW',
  'APPROVED',
  'PUBLISHED',
  'REJECTED',
]);

export const inviteStatusEnum = pgEnum('invite_status', [
  'pending',
  'accepted',
  'expired',
]);

export const mentorStageEnum = pgEnum('mentor_stage', [
  'identified',
  'outreach_sent',
  'call_scheduled',
  'call_done',
  'profile_setup',
  'live',
  'inactive',
]);

export const mentorDomainEnum = pgEnum('mentor_domain', [
  'swe',
  'product',
  'data',
  'design',
  'finance',
  'core_engineering',
  'marketing',
  'operations',
  'other',
]);

export const collegeTierEnum = pgEnum('college_tier', [
  'iit_iim',
  'nit_vnit',
  'private_tier1',
  'private_tier2',
  'other',
]);

export const sourceEnum = pgEnum('source', [
  'linkedin',
  'whatsapp',
  'referral',
  'cold_outreach',
  'inbound',
  'college',
  'campus',
  'organic',
]);

export const mentorStatusEnum = pgEnum('mentor_status', [
  'active',
  'inactive',
  'blacklisted',
]);

export const studentStageEnum = pgEnum('student_stage', [
  'signed_up',
  'onboarded',
  'first_question_asked',
  'session_booked',
  'applied_to_role',
  'interview_invite',
  'placed',
  'dropped_off',
]);

export const placementStatusEnum = pgEnum('placement_status', [
  'not_started',
  'in_progress',
  'placed',
  'rejected',
  'dropped',
]);

export const sessionTypeEnum = pgEnum('session_type', [
  'clarity',
  'resume_review',
  'roadmap',
  'interview_prep',
  'rejection_review',
]);

export const sessionFormatEnum = pgEnum('session_format', [
  'video',
  'audio',
  'chat',
]);

export const sessionStatusEnum = pgEnum('session_status', [
  'scheduled',
  'completed',
  'cancelled',
  'no_show',
]);

export const roleTypeEnum = pgEnum('role_type', [
  'internship',
  'full_time',
  'contract',
]);

export const roleStatusEnum = pgEnum('role_status', [
  'draft',
  'live',
  'closed',
  'filled',
]);

export const rejectionCategoryEnum = pgEnum('rejection_category', [
  'skill_gap',
  'experience_level',
  'resume_clarity',
  'role_mismatch',
  'position_filled',
]);

export const notificationTypeEnum = pgEnum('notification_type', [
  'card_assigned',
  'stage_changed',
  'note_added',
  'placement_confirmed',
  'invite_sent',
  'account_deactivated',
  'session_scheduled',
  'session_completed',
]);

export const activityTypeEnum = pgEnum('activity_type', [
  'created',
  'stage_changed',
  'note_added',
  'assigned',
  'field_updated',
  'tag_added',
  'tag_removed',
  'session_linked',
  'placement_confirmed',
]);

export const entityTypeEnum = pgEnum('entity_type', ['mentor', 'student']);

// ─── LINKEDIN GROWTH ENGINE ───────────────────────────────────────────────────

export const linkedinPostFormatEnum = pgEnum('linkedin_post_format', [
  'text',
  'image',
  'carousel',
  'video',
  'poll',
  'document',
  'repost',
]);

export const linkedinPostStatusEnum = pgEnum('linkedin_post_status', [
  'idea',
  'draft',
  'scheduled',
  'published',
  'archived',
]);

export const linkedinLeadTypeEnum = pgEnum('linkedin_lead_type', [
  'student',
  'mentor',
  'college_tpo',
  'partner',
  'investor',
  'other',
]);

export const linkedinLeadStageEnum = pgEnum('linkedin_lead_stage', [
  'new',
  'engaged',
  'in_conversation',
  'qualified',
  'converted',
  'lost',
]);

export const linkedinEngagementTypeEnum = pgEnum('linkedin_engagement_type', [
  'comment',
  'reaction',
  'dm',
  'connection_request',
  'profile_view',
  'inbound',
]);

// ─── USERS & AUTH ─────────────────────────────────────────────────────────────

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  phone: varchar('phone', { length: 20 }),
  passwordHash: text('password_hash').notNull(),
  role: userRoleEnum('role').notNull().default('INTERN'),
  squad: squadEnum('squad'),
  college: varchar('college', { length: 255 }),
  yearOfStudy: integer('year_of_study'),
  status: userStatusEnum('status').notNull().default('ACTIVE'),
  // Intern cycle this user belonged to once archived (e.g. 'Phase 1'); null = current team
  cohort: varchar('cohort', { length: 50 }),
  lorEligible: boolean('lor_eligible').notNull().default(false),
  managerId: uuid('manager_id').references(() => users.id),
  avatarUrl: text('avatar_url'),
  repoLink: varchar('repo_link', { length: 500 }),
  whatsappNumber: varchar('whatsapp_number', { length: 20 }),
  linkedinUrl: varchar('linkedin_url', { length: 500 }),
  githubUsername: varchar('github_username', { length: 100 }),
  passwordResetToken: text('password_reset_token'),
  passwordResetExpiry: timestamp('password_reset_expiry', { mode: 'string' }),
  invitedBy: uuid('invited_by').references(() => users.id),
  joinedAt: timestamp('joined_at', { mode: 'string' }).defaultNow(),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});


export const userPermissions = pgTable('user_permissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  module: varchar('module', { length: 100 }).notNull(),
  canRead: boolean('can_read').notNull().default(true),
  canWrite: boolean('can_write').notNull().default(false),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

export const invites = pgTable('invites', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull(),
  role: userRoleEnum('role').notNull().default('INTERN'),
  squad: squadEnum('squad'),
  token: text('token').notNull().unique(),
  status: inviteStatusEnum('status').notNull().default('pending'),
  invitedBy: uuid('invited_by')
    .notNull()
    .references(() => users.id),
  expiresAt: timestamp('expires_at', { mode: 'string' }).notNull(),
  acceptedAt: timestamp('accepted_at', { mode: 'string' }),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── MENTORS ──────────────────────────────────────────────────────────────────

export const mentors = pgTable('mentors', {
  id: uuid('id').primaryKey().defaultRandom(),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }),
  phone: varchar('phone', { length: 20 }),
  linkedinUrl: text('linkedin_url'),
  currentCompany: varchar('current_company', { length: 255 }),
  currentRole: varchar('current_role', { length: 255 }),
  domain: mentorDomainEnum('domain'),
  squad: squadEnum('squad'),
  collegeName: varchar('college_name', { length: 255 }),
  collegeTier: collegeTierEnum('college_tier'),
  graduationYear: integer('graduation_year'),
  originalBranch: varchar('original_branch', { length: 255 }),
  currentCity: varchar('current_city', { length: 255 }),
  source: sourceEnum('source'),
  stage: mentorStageEnum('stage').notNull().default('identified'),
  status: mentorStatusEnum('status').notNull().default('active'),
  assignedTo: uuid('assigned_to').references(() => users.id),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  tags: text('tags').array().default(sql`'{}'::text[]`),
  notes: text('notes'),
  sessionsCount: integer('sessions_count').notNull().default(0),
  rolesPostedCount: integer('roles_posted_count').notNull().default(0),
  answerCardsCount: integer('answer_cards_count').notNull().default(0),
  lastActivityAt: timestamp('last_activity_at', { mode: 'string' }).defaultNow(),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── STUDENTS ─────────────────────────────────────────────────────────────────

export const students = pgTable('students', {
  id: uuid('id').primaryKey().defaultRandom(),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }),
  phone: varchar('phone', { length: 20 }),
  collegeName: varchar('college_name', { length: 255 }),
  collegeTier: collegeTierEnum('college_tier'),
  branch: varchar('branch', { length: 255 }),
  graduationYear: integer('graduation_year'),
  cgpa: real('cgpa'),
  targetRole: varchar('target_role', { length: 255 }),
  targetDomain: mentorDomainEnum('target_domain'),
  squad: squadEnum('squad'),
  source: sourceEnum('source'),
  stage: studentStageEnum('stage').notNull().default('signed_up'),
  placementStatus: placementStatusEnum('placement_status')
    .notNull()
    .default('not_started'),
  clarityScore: integer('clarity_score').default(0),
  sessionsAttended: integer('sessions_attended').notNull().default(0),
  applicationsSubmitted: integer('applications_submitted').notNull().default(0),
  interviewInvitesReceived: integer('interview_invites_received')
    .notNull()
    .default(0),
  assignedTo: uuid('assigned_to').references(() => users.id),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  tags: text('tags').array().default(sql`'{}'::text[]`),
  notes: text('notes'),
  lastActivityAt: timestamp('last_activity_at', { mode: 'string' }).defaultNow(),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});


// ─── PIPELINE ACTIVITY LOG ────────────────────────────────────────────────────

export const pipelineActivities = pgTable('pipeline_activities', {
  id: uuid('id').primaryKey().defaultRandom(),
  entityType: entityTypeEnum('entity_type').notNull(),
  entityId: uuid('entity_id').notNull(),
  activityType: activityTypeEnum('activity_type').notNull(),
  performedBy: uuid('performed_by')
    .notNull()
    .references(() => users.id),
  metadata: jsonb('metadata').default({}),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── SESSIONS ─────────────────────────────────────────────────────────────────

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  studentId: uuid('student_id')
    .notNull()
    .references(() => students.id),
  mentorId: uuid('mentor_id')
    .notNull()
    .references(() => mentors.id),
  sessionType: sessionTypeEnum('session_type').notNull(),
  format: sessionFormatEnum('format').notNull(),
  scheduledAt: timestamp('scheduled_at', { mode: 'string' }).notNull(),
  status: sessionStatusEnum('status').notNull().default('scheduled'),
  meetLink: text('meet_link'),
  postSessionSummaryFilled: boolean('post_session_summary_filled')
    .notNull()
    .default(false),
  answerCardGenerated: boolean('answer_card_generated')
    .notNull()
    .default(false),
  studentRating: integer('student_rating'),
  outcomeRating90Day: integer('outcome_rating_90_day'),
  notes: text('notes'),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── ROLES / MARKETPLACE ──────────────────────────────────────────────────────

export const rolesPosted = pgTable('roles_posted', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 255 }).notNull(),
  company: varchar('company', { length: 255 }).notNull(),
  postedBy: uuid('posted_by')
    .notNull()
    .references(() => mentors.id),
  roleType: roleTypeEnum('role_type').notNull(),
  domain: mentorDomainEnum('domain'),
  minSkillScore: integer('min_skill_score').notNull().default(0),
  hiringPlaybook: text('hiring_playbook'),
  applicationsCount: integer('applications_count').notNull().default(0),
  shortlistedCount: integer('shortlisted_count').notNull().default(0),
  placedCount: integer('placed_count').notNull().default(0),
  status: roleStatusEnum('status').notNull().default('draft'),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

export const applications = pgTable('applications', {
  id: uuid('id').primaryKey().defaultRandom(),
  studentId: uuid('student_id')
    .notNull()
    .references(() => students.id),
  roleId: uuid('role_id')
    .notNull()
    .references(() => rolesPosted.id),
  status: varchar('status', { length: 50 }).notNull().default('applied'),
  isBlindReferralQueued: boolean('is_blind_referral_queued')
    .notNull()
    .default(false),
  mentorRevealedAt: timestamp('mentor_revealed_at', { mode: 'string' }),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── REJECTION INTELLIGENCE ───────────────────────────────────────────────────

export const rejectionTags = pgTable('rejection_tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  applicationId: uuid('application_id')
    .notNull()
    .references(() => applications.id),
  category: rejectionCategoryEnum('category').notNull(),
  taggedBy: uuid('tagged_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

export const rejectionRoadmaps = pgTable('rejection_roadmaps', {
  id: uuid('id').primaryKey().defaultRandom(),
  rejectionTagId: uuid('rejection_tag_id')
    .notNull()
    .references(() => rejectionTags.id),
  studentId: uuid('student_id')
    .notNull()
    .references(() => students.id),
  roadmapContent: jsonb('roadmap_content').notNull(),
  openedAt: timestamp('opened_at', { mode: 'string' }),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── ANSWER CARDS ─────────────────────────────────────────────────────────────

export const answerCards = pgTable('answer_cards', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').references(() => sessions.id),
  mentorId: uuid('mentor_id')
    .notNull()
    .references(() => mentors.id),
  problemStatement: text('problem_statement').notNull(),
  approachTaken: text('approach_taken').notNull(),
  stepsInOrder: jsonb('steps_in_order').notNull(),
  timeline: varchar('timeline', { length: 255 }),
  mistakesToAvoid: text('mistakes_to_avoid'),
  isPublished: boolean('is_published').notNull().default(false),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── INTERNAL OPS (TASKS, PERFORMANCE, OUTREACH) ───────────────────────────

// Colleges and startups Atyant is trying to sign. One owner each; the unique (type, lower(name)) index is in the migration.
export const partners = pgTable('partners', {
  id: uuid('id').primaryKey().defaultRandom(),
  type: varchar('type', { length: 20 }).notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  city: varchar('city', { length: 255 }),
  website: text('website'),
  contactName: varchar('contact_name', { length: 255 }),
  contactRole: varchar('contact_role', { length: 255 }),
  contactEmail: varchar('contact_email', { length: 255 }),
  contactPhone: varchar('contact_phone', { length: 30 }),
  // Startups: the roles they are hiring for right now, as typed
  openings: text('openings'),
  stage: varchar('stage', { length: 20 }).notNull().default('research'),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  nextFollowUp: date('next_follow_up', { mode: 'string' }),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

export const partnerNotes = pgTable('partner_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  partnerId: uuid('partner_id').notNull().references(() => partners.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').notNull().references(() => users.id),
  text: text('text').notNull(),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 255 }).notNull(),
  message: text('message').notNull(),
  type: varchar('type', { length: 20 }).notNull().default('GENERAL'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

// Small values the team edits in the app (e.g. Instagram targets).
export const appSettings = pgTable('app_settings', {
  key: varchar('key', { length: 100 }).primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  squad: squadEnum('squad').notNull(),
  assignedById: uuid('assigned_by_id')
    .notNull()
    .references(() => users.id),
  assignedToId: uuid('assigned_to_id')
    .notNull()
    .references(() => users.id),
  priority: priorityEnum('priority').notNull().default('MEDIUM'),
  status: taskStatusEnum('status').notNull().default('TODO'),
  dueDate: timestamp('due_date', { mode: 'string' }).notNull(),
  proofLink: text('proof_link'),
  feedback: text('feedback'),
  points: integer('points').notNull().default(5),
  partnerId: uuid('partner_id').references(() => partners.id, { onDelete: 'set null' }),
  resourceLinks: text('resource_links').array().notNull().default(sql`'{}'::text[]`),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

export const taskActivities = pgTable('task_activities', {
  id: uuid('id').primaryKey().defaultRandom(),
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  performedBy: uuid('performed_by').notNull().references(() => users.id),
  action: varchar('action', { length: 100 }).notNull(),
  metadata: jsonb('metadata').default({}),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

// One self-reported entry per user per IST day: what they did and hours worked.
export const dailyUpdates = pgTable('daily_updates', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  day: date('day', { mode: 'string' }).notNull(),
  summary: text('summary').notNull(),
  hours: real('hours').notNull(),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
}, (t) => ({
  userDay: unique('daily_updates_user_day').on(t.userId, t.day),
}));

// Daily snapshot of the startup's Instagram account, for growth graphs.
export const instagramDaily = pgTable('instagram_daily', {
  day: date('day', { mode: 'string' }).primaryKey(),
  followers: integer('followers').notNull(),
  following: integer('following').notNull(),
  posts: integer('posts').notNull(),
  // Previous-24h account insights; null when Instagram returned none
  reach: integer('reach'),
  views: integer('views'),
  profileViews: integer('profile_views'),
  interactions: integer('interactions'),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

// API tokens that get refreshed at runtime, so they cannot live only in .env.
export const integrationTokens = pgTable('integration_tokens', {
  provider: varchar('provider', { length: 50 }).primaryKey(),
  accessToken: text('access_token').notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

export const performance = pgTable('performance', {
  id: uuid('id').primaryKey().defaultRandom(),
  internId: uuid('intern_id')
    .notNull()
    .references(() => users.id),
  month: integer('month').notNull(),
  year: integer('year').notNull(),
  tasksAssigned: integer('tasks_assigned').notNull().default(0),
  tasksCompleted: integer('tasks_completed').notNull().default(0),
  tasksMissed: integer('tasks_missed').notNull().default(0),
  managerRating: real('manager_rating'),
  totalScore: real('total_score'),
  lorScore: real('lor_score'),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

export const outreachContacts = pgTable('outreach_contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  type: outreachTypeEnum('type').notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  college: varchar('college', { length: 255 }),
  linkedinUrl: text('linkedin_url'),
  contactedById: uuid('contacted_by_id')
    .notNull()
    .references(() => users.id),
  channel: channelEnum('channel').notNull(),
  status: outreachStatusEnum('status').notNull().default('NOT_CONTACTED'),
  followupDate: timestamp('followup_date', { mode: 'string' }),
  notes: text('notes'),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

export const contentPieces = pgTable('content_pieces', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 255 }).notNull(),
  type: contentTypeEnum('type').notNull(),
  assignedToId: uuid('assigned_to_id')
    .notNull()
    .references(() => users.id),
  status: contentStatusEnum('status').notNull().default('DRAFT'),
  platform: varchar('platform', { length: 100 }),
  publishedUrl: text('published_url'),
  dueDate: timestamp('due_date', { mode: 'string' }).notNull(),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: notificationTypeEnum('type').notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  message: text('message').notNull(),
  metadata: jsonb('metadata').default({}),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

// One row per phone or browser that turned push on.
export const pushSubscriptions = pgTable('push_subscriptions', {
  endpoint: text('endpoint').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── LINKEDIN POSTS ───────────────────────────────────────────────────────────

export const linkedinPosts = pgTable('linkedin_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Internal label for the tracker (not the post body)
  title: varchar('title', { length: 255 }).notNull(),
  // Content pillar / theme: e.g. "Founder journey", "Placement proof", "10TH"
  topic: varchar('topic', { length: 120 }),
  // First line — the scroll-stopper
  hook: text('hook'),
  // Full draft body (optional — can be drafted elsewhere)
  body: text('body'),
  format: linkedinPostFormatEnum('format').notNull().default('text'),
  status: linkedinPostStatusEnum('status').notNull().default('idea'),
  // Whose profile it goes out on (Nitin, intern, Atyant page)
  authorId: uuid('author_id').references(() => users.id),
  // Intern responsible for drafting
  assignedToId: uuid('assigned_to_id').references(() => users.id),
  postUrl: text('post_url'),
  scheduledFor: timestamp('scheduled_for', { mode: 'string' }),
  publishedAt: timestamp('published_at', { mode: 'string' }),
  // Engagement metrics — manual entry or CSV import from LinkedIn native analytics
  impressions: integer('impressions').notNull().default(0),
  reactions: integer('reactions').notNull().default(0),
  comments: integer('comments').notNull().default(0),
  reposts: integer('reposts').notNull().default(0),
  profileViews: integer('profile_views').notNull().default(0),
  followersGained: integer('followers_gained').notNull().default(0),
  // Leads attributed to this post — denormalised counter, kept in sync on lead writes
  leadsGenerated: integer('leads_generated').notNull().default(0),
  notes: text('notes'),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── LINKEDIN LEADS ───────────────────────────────────────────────────────────

export const linkedinLeads = pgTable('linkedin_leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  // Their LinkedIn headline / current role
  headline: varchar('headline', { length: 255 }),
  linkedinUrl: text('linkedin_url'),
  email: varchar('email', { length: 255 }),
  phone: varchar('phone', { length: 20 }),
  leadType: linkedinLeadTypeEnum('lead_type').notNull().default('student'),
  stage: linkedinLeadStageEnum('stage').notNull().default('new'),
  // Attribution — which post brought this lead in
  sourcePostId: uuid('source_post_id').references(() => linkedinPosts.id),
  engagementType: linkedinEngagementTypeEnum('engagement_type'),
  assignedToId: uuid('assigned_to_id').references(() => users.id),
  // Conversion — when a lead becomes a real student/mentor record
  convertedToType: entityTypeEnum('converted_to_type'),
  convertedToId: uuid('converted_to_id'),
  convertedAt: timestamp('converted_at', { mode: 'string' }),
  notes: text('notes'),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  lastActivityAt: timestamp('last_activity_at', { mode: 'string' }).defaultNow(),
  createdAt: timestamp('created_at', { mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().notNull(),
});

// ─── RELATIONS ────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many, one }) => ({
  permissions: many(userPermissions),
  mentorsAssigned: many(mentors, { relationName: 'assignedTo' }),
  mentorsCreated: many(mentors, { relationName: 'createdBy' }),
  studentsAssigned: many(students, { relationName: 'assignedTo' }),
  studentsCreated: many(students, { relationName: 'createdBy' }),
  notifications: many(notifications),
  manager: one(users, {
    fields: [users.managerId],
    references: [users.id],
    relationName: 'manager',
  }),
  interns: many(users, { relationName: 'manager' }),
  tasksAssigned: many(tasks, { relationName: 'assignedBy' }),
  tasksReceived: many(tasks, { relationName: 'assignedTo' }),
  performance: many(performance),
  outreachLogs: many(outreachContacts),
  contentPieces: many(contentPieces),
  invitedBy: one(users, {
    fields: [users.invitedBy],
    references: [users.id],
  }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  assignedBy: one(users, {
    fields: [tasks.assignedById],
    references: [users.id],
    relationName: 'assignedBy',
  }),
  assignedTo: one(users, {
    fields: [tasks.assignedToId],
    references: [users.id],
    relationName: 'assignedTo',
  }),
  activities: many(taskActivities),
}));

export const taskActivitiesRelations = relations(taskActivities, ({ one }) => ({
  task: one(tasks, {
    fields: [taskActivities.taskId],
    references: [tasks.id],
  }),
  performedBy: one(users, {
    fields: [taskActivities.performedBy],
    references: [users.id],
  }),
}));

export const performanceRelations = relations(performance, ({ one }) => ({
  intern: one(users, {
    fields: [performance.internId],
    references: [users.id],
  }),
}));

export const outreachContactsRelations = relations(outreachContacts, ({ one }) => ({
  contactedBy: one(users, {
    fields: [outreachContacts.contactedById],
    references: [users.id],
  }),
}));

export const contentPiecesRelations = relations(contentPieces, ({ one }) => ({
  assignedTo: one(users, {
    fields: [contentPieces.assignedToId],
    references: [users.id],
  }),
}));

export const mentorsRelations = relations(mentors, ({ one, many }) => ({
  assignedUser: one(users, {
    fields: [mentors.assignedTo],
    references: [users.id],
    relationName: 'assignedTo',
  }),
  createdByUser: one(users, {
    fields: [mentors.createdBy],
    references: [users.id],
    relationName: 'createdBy',
  }),
  sessions: many(sessions),
  rolesPosted: many(rolesPosted),
  answerCards: many(answerCards),
}));

export const studentsRelations = relations(students, ({ one, many }) => ({
  assignedUser: one(users, {
    fields: [students.assignedTo],
    references: [users.id],
    relationName: 'assignedTo',
  }),
  createdByUser: one(users, {
    fields: [students.createdBy],
    references: [users.id],
    relationName: 'createdBy',
  }),
  sessions: many(sessions),
  applications: many(applications),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  student: one(students, {
    fields: [sessions.studentId],
    references: [students.id],
  }),
  mentor: one(mentors, {
    fields: [sessions.mentorId],
    references: [mentors.id],
  }),
  answerCard: one(answerCards, {
    fields: [sessions.id],
    references: [answerCards.sessionId],
  }),
}));

export const linkedinPostsRelations = relations(linkedinPosts, ({ one, many }) => ({
  author: one(users, {
    fields: [linkedinPosts.authorId],
    references: [users.id],
    relationName: 'linkedinAuthor',
  }),
  assignedTo: one(users, {
    fields: [linkedinPosts.assignedToId],
    references: [users.id],
    relationName: 'linkedinAssignedTo',
  }),
  leads: many(linkedinLeads),
}));

export const linkedinLeadsRelations = relations(linkedinLeads, ({ one }) => ({
  sourcePost: one(linkedinPosts, {
    fields: [linkedinLeads.sourcePostId],
    references: [linkedinPosts.id],
  }),
  assignedTo: one(users, {
    fields: [linkedinLeads.assignedToId],
    references: [users.id],
  }),
}));
