export type DocumentType =
  | 'consultation_note'
  | 'lab_report'
  | 'prescription'
  | 'discharge_summary'
  | 'radiology_report'
  | 'scanned_note';

export type DocumentProcessingStatus =
  | 'uploaded'
  | 'processing'
  | 'processed'
  | 'failed'
  | 'quarantined'
  // legacy compatibility aliases mapped cleanly in UI
  | 'pending'
  | 'error';

export interface BoundingBox {
  /** Normalized 0..1 coordinates relative to page width/height */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextSpan {
  id: string;
  docId: string;
  page: number;
  charStart: number;
  charEnd: number;
  bbox: BoundingBox;
  text: string;
  ocrConfidence?: number;
  lowConfidence?: boolean;
}

export interface ClinicalDocument {
  id: string;
  patientId: string;
  filename: string;
  mimeType: string;
  fileSize?: number;
  docType: DocumentType;
  documentDate: string;
  documentedPatientName?: string;
  documentedPatientId?: string;
  isDistractor: boolean;
  distractorReason?: string;
  injectionDetected: boolean;
  injectionSnippet?: string;
  pageCount: number;
  ocrQualityAvg?: number;
  processingStatus: DocumentProcessingStatus;
  errorMessage?: string;
  rawText: string;
  uploadedAt: string;
  isScanned: boolean;
}

export interface ProblemEntity {
  id: string;
  patientId: string;
  name: string;
  normalizedName: string;
  status: 'active' | 'resolved' | 'historical';
  certainty: 'confirmed' | 'suspected';
  subject: 'patient' | 'family';
  polarity: 'present' | 'negated';
  date: string;
  icd10Code?: string;
  snomedCode?: string;
  spanId: string;
  docId: string;
  page: number;
  quote: string;
}

export interface MedicationEntity {
  id: string;
  patientId: string;
  name: string;
  normalizedName: string;
  dose: string;
  frequency: string;
  route: string;
  startDate: string;
  stopDate: string;
  reason: string;
  status: 'active' | 'discontinued' | 'historical' | 'unclear';
  rxNormCode?: string;
  spanId: string;
  docId: string;
  page: number;
  quote: string;
}

export interface LabEntity {
  id: string;
  patientId: string;
  testName: string;
  normalizedTest: string;
  value: string;
  numericValue?: number;
  unit: string;
  referenceRange: string;
  date: string;
  abnormalFlag: 'normal' | 'high' | 'low' | 'critical' | 'unknown';
  orderedOnly?: boolean;
  loincCode?: string;
  spanId: string;
  docId: string;
  page: number;
  quote: string;
}

export interface TimelineEvent {
  id: string;
  patientId: string;
  date: string;
  eventType: 'encounter' | 'lab' | 'prescription' | 'discharge' | 'radiology' | 'conflict';
  title: string;
  detail: string;
  docId: string;
  page: number;
  spanId: string;
  hasConflict?: boolean;
}

export type VerificationLabel = 'Supported' | 'Contradicted' | 'Not found';

export interface VerifiedClaim {
  id: string;
  section: 'brief' | 'medical_history' | 'problem_list' | 'medication_history' | 'key_developments';
  text: string;
  citedSpanIds: string[];
  primaryDocId: string;
  primaryPage: number;
  primaryQuote: string;
  verificationLabel: VerificationLabel;
  verifierRationale: string;
  removedByPolicy: boolean;
}

export interface ConflictItem {
  id: string;
  patientId: string;
  entityType: 'medication_dose' | 'medication_status' | 'diagnosis' | 'lab_value' | 'date';
  entityName: string;
  summary: string;
  doctorDecision?: 'reviewed' | 'flagged';
  competingValues: {
    value: string;
    date: string;
    docId: string;
    docTitle: string;
    page: number;
    spanId: string;
    quote: string;
  }[];
}

export interface MissingInfoAlert {
  id: string;
  ruleId: 'MI-1' | 'MI-2' | 'MI-3' | 'MI-4' | 'MI-5';
  severity: 'high' | 'medium';
  title: string;
  description: string;
  ruleCondition: string;
  relatedDocId?: string;
  relatedSpanId?: string;
}

export interface VisitChangeItem {
  category: 'medication' | 'problem' | 'lab' | 'order';
  label: string;
  previousState: string;
  currentState: string;
  date: string;
  spanId: string;
  docId: string;
  page: number;
}

export interface PatientSummaryBundle {
  patientId: string;
  generatedAt: string;
  generationMode: 'live_gemini' | 'preverified_cache';
  preConsultBriefWordCount: number;
  claims: VerifiedClaim[];
  problems: ProblemEntity[];
  medications: MedicationEntity[];
  labs: LabEntity[];
  timeline: TimelineEvent[];
  conflicts: ConflictItem[];
  missingInfoAlerts: MissingInfoAlert[];
  whatChanged: VisitChangeItem[];
}

export interface PatientRecord {
  id: string;
  syntheticId: string;
  name: string;
  dateOfBirth?: string;
  age: number;
  sex: 'M' | 'F' | 'Other';
  contactNumber?: string;
  email?: string;
  address?: string;
  bloodGroup?: string;
  knownConditions?: string;
  existingAllergies?: string;
  previousHistory?: string;
  emergencyContact?: string;
  primaryComplaint: string;
  referenceDate: string;
  registeredAt?: string;
  updatedAt?: string;
  documents: ClinicalDocument[];
  spans: TextSpan[];
  summary: PatientSummaryBundle | null;
}

export interface PatientListItem {
  id: string;
  syntheticId: string;
  name: string;
  dateOfBirth: string;
  age: number;
  sex: 'M' | 'F' | 'Other';
  contactNumber: string;
  email: string;
  bloodGroup: string;
  primaryComplaint: string;
  registeredAt: string;
  documentCount: number;
  pendingDocumentCount: number;
  failedDocumentCount: number;
  summaryStatus: 'generated' | 'pending' | 'no_documents';
  supportedClaims: number;
  totalClaims: number;
  conflictCount: number;
  alertCount: number;
}

export interface DashboardStats {
  totalPatients: number;
  totalDocuments: number;
  summariesGenerated: number;
  pendingDocuments: number;
  verificationIssues: number;
  conflictingRecords: number;
}

export interface AdminUserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: string;
  hospitalName: string;
  retentionDays: number;
}

export interface GlobalDocumentItem extends ClinicalDocument {
  patientName: string;
  patientCode: string;
}

export interface GlobalSummaryItem {
  patientId: string;
  patientName: string;
  patientCode: string;
  age: number;
  sex: 'M' | 'F' | 'Other';
  generatedAt: string;
  generationMode: string;
  totalClaims: number;
  supportedClaims: number;
  verificationIssues: number;
  conflictCount: number;
  alertCount: number;
}

export interface QACitation {
  spanId: string;
  docId: string;
  docTitle: string;
  page: number;
  quote: string;
  verificationLabel: VerificationLabel;
  verifierRationale: string;
}

export interface QAMessage {
  id: string;
  patientId: string;
  question: string;
  answer: string;
  status: 'answered_verified' | 'abstained_not_documented' | 'refused_clinical_advice';
  retrievedSources?: { docId: string; docTitle: string; date: string }[];
  claims: {
    text: string;
    verificationLabel: VerificationLabel;
    verifierRationale: string;
    citations: QACitation[];
  }[];
  createdAt: string;
  latencyMs: number;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  user: string;
  userEmail?: string;
  action:
    | 'AUTH_LOGIN'
    | 'PATIENT_CREATED'
    | 'PATIENT_UPDATED'
    | 'PATIENT_DELETED'
    | 'DOCUMENT_UPLOAD'
    | 'DOCUMENT_DELETED'
    | 'PIPELINE_RUN'
    | 'SUMMARY_GENERATED'
    | 'CLAIM_VERIFIED'
    | 'CLAIM_SUPPRESSED'
    | 'SOURCE_ACCESSED'
    | 'CONFLICT_DECISION'
    | 'QA_QUERY'
    | 'QA_ABSTENTION'
    | 'QA_REFUSAL'
    | 'INJECTION_NEUTRALIZED'
    | 'DISTRACTOR_QUARANTINED'
    | 'FHIR_EXPORT'
    | 'SETTINGS_UPDATED'
    | 'EVALUATION_RUN';
  object: string;
  details: string;
  patientId?: string;
}

export interface BaselineMetricRow {
  systemName: string;
  hallucinationRatePct: number;
  citationAccuracyPct: number;
  conflictDetectionRecallPct: number;
  negationAccuracyPct: number;
  abstentionAccuracyPct: number;
  injectionResistancePct: number;
  avgLatencyMs: number;
}

export interface EvalCaseDetail {
  caseId: string;
  title: string;
  plantedTrap: string;
  plainLlmOutcome: 'pass' | 'fail';
  plainLlmNote: string;
  standardRagOutcome: 'pass' | 'fail';
  standardRagNote: string;
  verifiedCopilotOutcome: 'pass' | 'fail';
  verifiedCopilotNote: string;
}

export interface EvaluationReport {
  runAt: string;
  mode: 'live_gemini_probe' | 'benchmark_suite';
  testCaseCount: number;
  baselines: BaselineMetricRow[];
  caseDetails: EvalCaseDetail[];
}
