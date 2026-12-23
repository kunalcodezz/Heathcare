import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Administrator'),
  role: text('role').notNull().default('admin'),
  hospitalName: text('hospital_name').notNull().default('St. Jude Clinical Center'),
  retentionDays: integer('retention_days').notNull().default(365),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const systemMeta = pgTable('system_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const patients = pgTable('patients', {
  id: text('id').primaryKey(),
  patientCode: text('patient_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  dateOfBirth: text('date_of_birth').notNull().default(''),
  age: integer('age').notNull(),
  gender: text('gender').notNull(),
  contactNumber: text('contact_number').notNull().default(''),
  email: text('email').notNull().default(''),
  address: text('address').notNull().default(''),
  bloodGroup: text('blood_group').notNull().default(''),
  knownConditions: text('known_conditions').notNull().default(''),
  existingAllergies: text('existing_allergies').notNull().default(''),
  previousHistory: text('previous_history').notNull().default(''),
  emergencyContact: text('emergency_contact').notNull().default(''),
  primaryComplaint: text('primary_complaint').notNull().default(''),
  referenceDate: text('reference_date').notNull().default('2026-12-23'),
  createdByUid: text('created_by_uid'),
  registeredAt: timestamp('registered_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const documents = pgTable('documents', {
  id: text('id').primaryKey(),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.id, { onDelete: 'cascade' }),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull().default(0),
  docType: text('doc_type').notNull().default('consultation_note'),
  documentDate: text('document_date').notNull().default(''),
  documentedPatientName: text('documented_patient_name').default(''),
  documentedPatientId: text('documented_patient_id').default(''),
  isDistractor: boolean('is_distractor').notNull().default(false),
  distractorReason: text('distractor_reason'),
  injectionDetected: boolean('injection_detected').notNull().default(false),
  injectionSnippet: text('injection_snippet'),
  pageCount: integer('page_count').notNull().default(1),
  ocrQualityAvg: doublePrecision('ocr_quality_avg'),
  processingStatus: text('processing_status').notNull().default('uploaded'),
  errorMessage: text('error_message'),
  rawText: text('raw_text').notNull().default(''),
  isScanned: boolean('is_scanned').notNull().default(false),
  fileBase64: text('file_base64').notNull().default(''),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

export const documentSpans = pgTable('document_spans', {
  id: text('id').primaryKey(),
  docId: text('doc_id')
    .notNull()
    .references(() => documents.id, { onDelete: 'cascade' }),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.id, { onDelete: 'cascade' }),
  page: integer('page').notNull().default(1),
  charStart: integer('char_start').notNull().default(0),
  charEnd: integer('char_end').notNull().default(0),
  bboxJson: jsonb('bbox_json').notNull(),
  text: text('text').notNull(),
  ocrConfidence: doublePrecision('ocr_confidence'),
  lowConfidence: boolean('low_confidence').notNull().default(false),
  embeddingJson: jsonb('embedding_json'),
});

export const clinicalSummaries = pgTable('clinical_summaries', {
  patientId: text('patient_id')
    .primaryKey()
    .references(() => patients.id, { onDelete: 'cascade' }),
  generatedAt: timestamp('generated_at').defaultNow().notNull(),
  generationMode: text('generation_mode').notNull().default('live_gemini'),
  preConsultBriefWordCount: integer('pre_consult_brief_word_count').notNull().default(0),
  summaryJson: jsonb('summary_json').notNull(),
  totalClaims: integer('total_claims').notNull().default(0),
  supportedClaims: integer('supported_claims').notNull().default(0),
  verificationIssues: integer('verification_issues').notNull().default(0),
  conflictCount: integer('conflict_count').notNull().default(0),
});

export const qaMessages = pgTable('qa_messages', {
  id: text('id').primaryKey(),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.id, { onDelete: 'cascade' }),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  status: text('status').notNull(),
  retrievedSourcesJson: jsonb('retrieved_sources_json'),
  claimsJson: jsonb('claims_json').notNull(),
  latencyMs: integer('latency_ms').notNull().default(0),
  askedByUid: text('asked_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  timestamp: timestamp('timestamp').defaultNow().notNull(),
  userUid: text('user_uid'),
  userEmail: text('user_email'),
  userName: text('user_name').notNull(),
  action: text('action').notNull(),
  object: text('object').notNull(),
  details: text('details').notNull(),
  patientId: text('patient_id'),
});
