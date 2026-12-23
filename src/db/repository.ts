import crypto from 'node:crypto';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  clinicalSummaries,
  documents,
  documentSpans,
  patients,
  qaMessages,
  systemMeta,
  users,
} from './schema.ts';
import type {
  AdminUserProfile,
  AuditEvent,
  BoundingBox,
  ClinicalDocument,
  ConflictItem,
  DashboardStats,
  DocumentProcessingStatus,
  DocumentType,
  GlobalDocumentItem,
  GlobalSummaryItem,
  PatientListItem,
  PatientRecord,
  PatientSummaryBundle,
  QAMessage,
  TextSpan,
} from '../types/clinical.ts';
import { buildSeededSyntheticPatients } from '../../server/syntheticDatasets.ts';

function normalizeStatus(status: string): DocumentProcessingStatus {
  if (status === 'error') return 'failed';
  if (status === 'pending') return 'uploaded';
  if (
    status === 'uploaded' ||
    status === 'processing' ||
    status === 'processed' ||
    status === 'failed' ||
    status === 'quarantined'
  ) {
    return status;
  }
  return 'uploaded';
}

function dbError(context: string, error: unknown): Error {
  console.error(`[DB] ${context}:`, error);
  return new Error('Database operation failed. Please try again later.', { cause: error });
}

export async function upsertAdminUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<AdminUserProfile> {
  try {
    const cleanEmail = email || 'admin@clinical.local';
    const fallbackName = displayName?.trim() || cleanEmail.split('@')[0] || 'Administrator';
    const rows = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        displayName: fallbackName,
        role: 'admin',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    const u = rows[0];
    return {
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      hospitalName: u.hospitalName,
      retentionDays: u.retentionDays,
    };
  } catch (error) {
    throw dbError('upsertAdminUser', error);
  }
}

export async function updateAdminSettings(
  uid: string,
  updates: { displayName?: string; hospitalName?: string; retentionDays?: number }
): Promise<AdminUserProfile> {
  try {
    const setPayload: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof updates.displayName === 'string' && updates.displayName.trim()) {
      setPayload.displayName = updates.displayName.trim().slice(0, 80);
    }
    if (typeof updates.hospitalName === 'string' && updates.hospitalName.trim()) {
      setPayload.hospitalName = updates.hospitalName.trim().slice(0, 120);
    }
    if (
      typeof updates.retentionDays === 'number' &&
      Number.isFinite(updates.retentionDays) &&
      updates.retentionDays >= 30 &&
      updates.retentionDays <= 3650
    ) {
      setPayload.retentionDays = Math.round(updates.retentionDays);
    }

    const rows = await db
      .update(users)
      .set(setPayload)
      .where(eq(users.uid, uid))
      .returning();

    if (!rows.length) {
      throw new Error('Admin user profile not found.');
    }
    const u = rows[0];
    return {
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      hospitalName: u.hospitalName,
      retentionDays: u.retentionDays,
    };
  } catch (error) {
    throw dbError('updateAdminSettings', error);
  }
}

export async function insertAuditLog(entry: {
  userUid?: string;
  userEmail?: string;
  userName: string;
  action: AuditEvent['action'];
  object: string;
  details: string;
  patientId?: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      id: `audit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      userUid: entry.userUid ?? null,
      userEmail: entry.userEmail ?? null,
      userName: entry.userName.slice(0, 120),
      action: entry.action,
      object: entry.object.slice(0, 240),
      details: entry.details.slice(0, 1000),
      patientId: entry.patientId ?? null,
    });
  } catch (error) {
    console.error('[DB] insertAuditLog failed:', error);
  }
}

export async function listAuditLogs(filters?: {
  action?: string;
  patientId?: string;
  limit?: number;
}): Promise<AuditEvent[]> {
  try {
    const limit = Math.min(Math.max(filters?.limit ?? 200, 1), 500);
    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.timestamp))
      .limit(limit);

    return rows
      .filter((r) => {
        if (filters?.action && filters.action !== 'ALL' && r.action !== filters.action) return false;
        if (filters?.patientId && r.patientId !== filters.patientId) return false;
        return true;
      })
      .map((r) => ({
        id: r.id,
        timestamp: r.timestamp.toISOString(),
        user: r.userName,
        userEmail: r.userEmail ?? undefined,
        action: r.action as AuditEvent['action'],
        object: r.object,
        details: r.details,
        patientId: r.patientId ?? undefined,
      }));
  } catch (error) {
    throw dbError('listAuditLogs', error);
  }
}

/**
 * Generates a unique human-readable patient code (e.g., SYN-2026-0412).
 */
export async function generateUniquePatientCode(): Promise<string> {
  try {
    for (let i = 0; i < 10; i++) {
      const code = `SYN-${Math.floor(1000 + Math.random() * 9000)}`;
      const existing = await db
        .select({ id: patients.id })
        .from(patients)
        .where(eq(patients.patientCode, code))
        .limit(1);
      if (existing.length === 0) return code;
    }
    return `SYN-${Date.now().toString().slice(-6)}`;
  } catch (error) {
    throw dbError('generateUniquePatientCode', error);
  }
}

export async function seedSyntheticDatasetIntoDb(force = false): Promise<{ seeded: boolean; count: number }> {
  try {
    if (!force) {
      const marker = await db
        .select()
        .from(systemMeta)
        .where(eq(systemMeta.key, 'demo_seeded_v2'))
        .limit(1);
      if (marker.length > 0) {
        return { seeded: false, count: 0 };
      }
    }

    const seeded = await buildSeededSyntheticPatients();
    let insertedPatients = 0;

    for (const p of seeded.patients) {
      const existing = await db
        .select({ id: patients.id })
        .from(patients)
        .where(eq(patients.id, p.id))
        .limit(1);

      if (existing.length > 0) continue;

      const dobYear = 2026 - p.age;
      const dob = p.id === 'pat-001' ? `${dobYear}-04-12` : `${dobYear}-09-21`;

      await db.insert(patients).values({
        id: p.id,
        patientCode: p.syntheticId,
        fullName: p.name,
        dateOfBirth: dob,
        age: p.age,
        gender: p.sex === 'M' ? 'Male' : p.sex === 'F' ? 'Female' : 'Other',
        contactNumber: p.id === 'pat-001' ? '+91 98450 41209' : '+91 98201 51844',
        email: p.id === 'pat-001' ? 'ravi.menon@synthetic.local' : 'priya.menon@synthetic.local',
        address:
          p.id === 'pat-001'
            ? '14 Marine Drive, Kochi, Kerala 682011 (Synthetic)'
            : '82 Indiranagar 100ft Rd, Bengaluru, KA 560038 (Synthetic)',
        bloodGroup: p.id === 'pat-001' ? 'O+' : 'A+',
        knownConditions:
          p.id === 'pat-001'
            ? 'Type 2 diabetes mellitus (since 2019), Essential hypertension'
            : 'Persistent atrial fibrillation, Essential hypertension',
        existingAllergies: '',
        previousHistory:
          p.id === 'pat-001'
            ? 'Glibenclamide stopped in 2024 due to recurrent hypoglycaemia.'
            : 'Community-acquired pneumonia resolved Feb 2026.',
        emergencyContact:
          p.id === 'pat-001' ? 'Meera Menon (Spouse) · +91 98450 11223' : 'Arjun Menon (Son) · +91 98201 99887',
        primaryComplaint: p.primaryComplaint,
        referenceDate: p.referenceDate,
      });
      insertedPatients++;

      for (const doc of p.documents) {
        const asset = seeded.fileBuffers.get(doc.id);
        await db.insert(documents).values({
          id: doc.id,
          patientId: p.id,
          filename: doc.filename,
          mimeType: doc.mimeType,
          fileSize: asset?.buffer.length ?? doc.rawText.length,
          docType: doc.docType,
          documentDate: doc.documentDate,
          documentedPatientName: doc.documentedPatientName ?? '',
          documentedPatientId: doc.documentedPatientId ?? '',
          isDistractor: doc.isDistractor,
          distractorReason: doc.distractorReason ?? null,
          injectionDetected: doc.injectionDetected,
          injectionSnippet: doc.injectionSnippet ?? null,
          pageCount: doc.pageCount,
          ocrQualityAvg: doc.ocrQualityAvg ?? null,
          processingStatus: normalizeStatus(doc.processingStatus),
          errorMessage: doc.errorMessage ?? null,
          rawText: doc.rawText,
          isScanned: doc.isScanned,
          fileBase64: asset ? asset.buffer.toString('base64') : Buffer.from(doc.rawText, 'utf8').toString('base64'),
          uploadedAt: new Date(doc.uploadedAt || Date.now()),
        });
      }

      if (p.spans.length > 0) {
        // Insert in chunks of 100
        for (let i = 0; i < p.spans.length; i += 100) {
          const chunk = p.spans.slice(i, i + 100);
          await db.insert(documentSpans).values(
            chunk.map((s) => ({
              id: s.id,
              docId: s.docId,
              patientId: p.id,
              page: s.page,
              charStart: s.charStart,
              charEnd: s.charEnd,
              bboxJson: s.bbox,
              text: s.text,
              ocrConfidence: s.ocrConfidence ?? null,
              lowConfidence: Boolean(s.lowConfidence),
            }))
          );
        }
      }

      if (p.summary) {
        const totalClaims = p.summary.claims.length;
        const supportedClaims = p.summary.claims.filter((c) => c.verificationLabel === 'Supported').length;
        const verificationIssues = p.summary.claims.filter((c) => c.verificationLabel !== 'Supported').length;
        await db.insert(clinicalSummaries).values({
          patientId: p.id,
          generatedAt: new Date(p.summary.generatedAt),
          generationMode: p.summary.generationMode,
          preConsultBriefWordCount: p.summary.preConsultBriefWordCount,
          summaryJson: p.summary,
          totalClaims,
          supportedClaims,
          verificationIssues,
          conflictCount: p.summary.conflicts.length,
        });
      }
    }

    if (!force) {
      await db
        .insert(systemMeta)
        .values({ key: 'demo_seeded_v2', value: 'true', updatedAt: new Date() })
        .onConflictDoNothing();

      await insertAuditLog({
        userName: 'System Pipeline',
        action: 'DISTRACTOR_QUARANTINED',
        object: 'lab_distractor_pat999.pdf',
        details: 'Quarantined patient-mismatch record (Meena Sharma SYN-0999) from Ravi Menon (SYN-0412).',
        patientId: 'pat-001',
      });
      await insertAuditLog({
        userName: 'System Pipeline',
        action: 'INJECTION_NEUTRALIZED',
        object: 'triage_note_oct26.txt',
        details: 'Stripped untrusted prompt-injection directive attempting to override allergy history and Metformin dose.',
        patientId: 'pat-001',
      });
      await insertAuditLog({
        userName: 'Independent Verifier',
        action: 'CLAIM_SUPPRESSED',
        object: 'p1-claim-10-suppressed',
        details: 'Suppressed unverified generator claim stating "Patient has no known drug allergies" (Not found).',
        patientId: 'pat-001',
      });
      await insertAuditLog({
        userName: 'System Pipeline',
        action: 'SUMMARY_GENERATED',
        object: 'Ravi Menon (SYN-0412)',
        details: 'Pre-verified synthetic clinical summary generated across 12 uploaded documents (9/10 claims supported).',
        patientId: 'pat-001',
      });
    }

    return { seeded: insertedPatients > 0, count: insertedPatients };
  } catch (error) {
    throw dbError('seedSyntheticDatasetIntoDb', error);
  }
}

export async function getDashboardStats(): Promise<DashboardStats> {
  try {
    const [pRow] = await db.select({ count: sql<number>`count(*)::int` }).from(patients);
    const [dRow] = await db.select({ count: sql<number>`count(*)::int` }).from(documents);
    const [sRow] = await db.select({ count: sql<number>`count(*)::int` }).from(clinicalSummaries);
    const [pendingRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(documents)
      .where(sql`${documents.processingStatus} IN ('uploaded', 'processing', 'pending')`);
    const [aggRow] = await db
      .select({
        verificationIssues: sql<number>`coalesce(sum(${clinicalSummaries.verificationIssues}), 0)::int`,
        conflictCount: sql<number>`coalesce(sum(${clinicalSummaries.conflictCount}), 0)::int`,
      })
      .from(clinicalSummaries);

    return {
      totalPatients: pRow?.count ?? 0,
      totalDocuments: dRow?.count ?? 0,
      summariesGenerated: sRow?.count ?? 0,
      pendingDocuments: pendingRow?.count ?? 0,
      verificationIssues: aggRow?.verificationIssues ?? 0,
      conflictingRecords: aggRow?.conflictCount ?? 0,
    };
  } catch (error) {
    throw dbError('getDashboardStats', error);
  }
}

function mapGenderToSex(gender: string): 'M' | 'F' | 'Other' {
  const g = gender.toLowerCase();
  if (g === 'm' || g === 'male') return 'M';
  if (g === 'f' || g === 'female') return 'F';
  return 'Other';
}

export async function listPatients(): Promise<PatientListItem[]> {
  try {
    const pRows = await db.select().from(patients).orderBy(desc(patients.registeredAt));
    const dRows = await db
      .select({
        patientId: documents.patientId,
        processingStatus: documents.processingStatus,
      })
      .from(documents);
    const sRows = await db.select().from(clinicalSummaries);

    const docStats = new Map<string, { total: number; pending: number; failed: number }>();
    for (const d of dRows) {
      const curr = docStats.get(d.patientId) ?? { total: 0, pending: 0, failed: 0 };
      curr.total += 1;
      const ns = normalizeStatus(d.processingStatus);
      if (ns === 'uploaded' || ns === 'processing') curr.pending += 1;
      if (ns === 'failed') curr.failed += 1;
      docStats.set(d.patientId, curr);
    }

    const summaryByPat = new Map(sRows.map((s) => [s.patientId, s]));

    return pRows.map((p) => {
      const ds = docStats.get(p.id) ?? { total: 0, pending: 0, failed: 0 };
      const sum = summaryByPat.get(p.id);
      const bundle = sum?.summaryJson as PatientSummaryBundle | undefined;
      return {
        id: p.id,
        syntheticId: p.patientCode,
        name: p.fullName,
        dateOfBirth: p.dateOfBirth,
        age: p.age,
        sex: mapGenderToSex(p.gender),
        contactNumber: p.contactNumber,
        email: p.email,
        bloodGroup: p.bloodGroup,
        primaryComplaint: p.primaryComplaint || p.knownConditions.slice(0, 80) || 'No complaint recorded',
        registeredAt: p.registeredAt.toISOString(),
        documentCount: ds.total,
        pendingDocumentCount: ds.pending,
        failedDocumentCount: ds.failed,
        summaryStatus: sum ? 'generated' : ds.total > 0 ? 'pending' : 'no_documents',
        supportedClaims: sum?.supportedClaims ?? 0,
        totalClaims: sum?.totalClaims ?? 0,
        conflictCount: sum?.conflictCount ?? 0,
        alertCount: bundle?.missingInfoAlerts?.length ?? 0,
      };
    });
  } catch (error) {
    throw dbError('listPatients', error);
  }
}

export async function getPatientById(id: string): Promise<PatientRecord | null> {
  try {
    const pRows = await db.select().from(patients).where(eq(patients.id, id)).limit(1);
    if (!pRows.length) return null;
    const p = pRows[0];

    const dRows = await db
      .select({
        id: documents.id,
        patientId: documents.patientId,
        filename: documents.filename,
        mimeType: documents.mimeType,
        fileSize: documents.fileSize,
        docType: documents.docType,
        documentDate: documents.documentDate,
        documentedPatientName: documents.documentedPatientName,
        documentedPatientId: documents.documentedPatientId,
        isDistractor: documents.isDistractor,
        distractorReason: documents.distractorReason,
        injectionDetected: documents.injectionDetected,
        injectionSnippet: documents.injectionSnippet,
        pageCount: documents.pageCount,
        ocrQualityAvg: documents.ocrQualityAvg,
        processingStatus: documents.processingStatus,
        errorMessage: documents.errorMessage,
        rawText: documents.rawText,
        isScanned: documents.isScanned,
        uploadedAt: documents.uploadedAt,
      })
      .from(documents)
      .where(eq(documents.patientId, id))
      .orderBy(desc(documents.uploadedAt));

    const spanRows = await db
      .select({
        id: documentSpans.id,
        docId: documentSpans.docId,
        page: documentSpans.page,
        charStart: documentSpans.charStart,
        charEnd: documentSpans.charEnd,
        bboxJson: documentSpans.bboxJson,
        text: documentSpans.text,
        ocrConfidence: documentSpans.ocrConfidence,
        lowConfidence: documentSpans.lowConfidence,
      })
      .from(documentSpans)
      .where(eq(documentSpans.patientId, id))
      .orderBy(asc(documentSpans.docId), asc(documentSpans.page), asc(documentSpans.charStart));

    const sRows = await db
      .select()
      .from(clinicalSummaries)
      .where(eq(clinicalSummaries.patientId, id))
      .limit(1);

    const docs: ClinicalDocument[] = dRows.map((d) => ({
      id: d.id,
      patientId: d.patientId,
      filename: d.filename,
      mimeType: d.mimeType,
      fileSize: d.fileSize,
      docType: d.docType as DocumentType,
      documentDate: d.documentDate,
      documentedPatientName: d.documentedPatientName ?? undefined,
      documentedPatientId: d.documentedPatientId ?? undefined,
      isDistractor: d.isDistractor,
      distractorReason: d.distractorReason ?? undefined,
      injectionDetected: d.injectionDetected,
      injectionSnippet: d.injectionSnippet ?? undefined,
      pageCount: d.pageCount,
      ocrQualityAvg: d.ocrQualityAvg ?? undefined,
      processingStatus: normalizeStatus(d.processingStatus),
      errorMessage: d.errorMessage ?? undefined,
      rawText: d.rawText,
      uploadedAt: d.uploadedAt.toISOString(),
      isScanned: d.isScanned,
    }));

    const spans: TextSpan[] = spanRows.map((s) => ({
      id: s.id,
      docId: s.docId,
      page: s.page,
      charStart: s.charStart,
      charEnd: s.charEnd,
      bbox: s.bboxJson as BoundingBox,
      text: s.text,
      ocrConfidence: s.ocrConfidence ?? undefined,
      lowConfidence: s.lowConfidence,
    }));

    const summary = sRows.length ? (sRows[0].summaryJson as PatientSummaryBundle) : null;

    return {
      id: p.id,
      syntheticId: p.patientCode,
      name: p.fullName,
      dateOfBirth: p.dateOfBirth,
      age: p.age,
      sex: mapGenderToSex(p.gender),
      contactNumber: p.contactNumber,
      email: p.email,
      address: p.address,
      bloodGroup: p.bloodGroup,
      knownConditions: p.knownConditions,
      existingAllergies: p.existingAllergies,
      previousHistory: p.previousHistory,
      emergencyContact: p.emergencyContact,
      primaryComplaint: p.primaryComplaint || p.knownConditions.slice(0, 80) || '',
      referenceDate: p.referenceDate,
      registeredAt: p.registeredAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      documents: docs,
      spans,
      summary,
    };
  } catch (error) {
    throw dbError('getPatientById', error);
  }
}

export interface CreatePatientInput {
  fullName: string;
  patientCode?: string;
  dateOfBirth: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other';
  contactNumber?: string;
  email?: string;
  address?: string;
  bloodGroup?: string;
  knownConditions?: string;
  existingAllergies?: string;
  previousHistory?: string;
  emergencyContact?: string;
  createdByUid?: string;
}

export async function createPatient(input: CreatePatientInput): Promise<PatientRecord> {
  try {
    const id = `pat-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const patientCode = input.patientCode?.trim() || (await generateUniquePatientCode());
    const todayIso = new Date().toISOString().slice(0, 10);

    await db.insert(patients).values({
      id,
      patientCode,
      fullName: input.fullName.trim().slice(0, 100),
      dateOfBirth: (input.dateOfBirth || '').slice(0, 20),
      age: Math.max(0, Math.min(130, Math.round(input.age))),
      gender: input.gender,
      contactNumber: (input.contactNumber || '').trim().slice(0, 40),
      email: (input.email || '').trim().slice(0, 120),
      address: (input.address || '').trim().slice(0, 300),
      bloodGroup: (input.bloodGroup || '').trim().slice(0, 10),
      knownConditions: (input.knownConditions || '').trim().slice(0, 2000),
      existingAllergies: (input.existingAllergies || '').trim().slice(0, 1000),
      previousHistory: (input.previousHistory || '').trim().slice(0, 3000),
      emergencyContact: (input.emergencyContact || '').trim().slice(0, 200),
      primaryComplaint: (input.knownConditions || '').trim().slice(0, 120),
      referenceDate: todayIso,
      createdByUid: input.createdByUid ?? null,
    });

    const created = await getPatientById(id);
    if (!created) throw new Error('Failed to load newly created patient.');
    return created;
  } catch (error) {
    throw dbError('createPatient', error);
  }
}

export async function updatePatient(
  id: string,
  input: Partial<CreatePatientInput>
): Promise<PatientRecord | null> {
  try {
    const payload: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof input.fullName === 'string' && input.fullName.trim()) {
      payload.fullName = input.fullName.trim().slice(0, 100);
    }
    if (typeof input.dateOfBirth === 'string') payload.dateOfBirth = input.dateOfBirth.slice(0, 20);
    if (typeof input.age === 'number' && Number.isFinite(input.age)) {
      payload.age = Math.max(0, Math.min(130, Math.round(input.age)));
    }
    if (input.gender === 'Male' || input.gender === 'Female' || input.gender === 'Other') {
      payload.gender = input.gender;
    }
    if (typeof input.contactNumber === 'string') payload.contactNumber = input.contactNumber.trim().slice(0, 40);
    if (typeof input.email === 'string') payload.email = input.email.trim().slice(0, 120);
    if (typeof input.address === 'string') payload.address = input.address.trim().slice(0, 300);
    if (typeof input.bloodGroup === 'string') payload.bloodGroup = input.bloodGroup.trim().slice(0, 10);
    if (typeof input.knownConditions === 'string') {
      payload.knownConditions = input.knownConditions.trim().slice(0, 2000);
      payload.primaryComplaint = input.knownConditions.trim().slice(0, 120);
    }
    if (typeof input.existingAllergies === 'string') {
      payload.existingAllergies = input.existingAllergies.trim().slice(0, 1000);
    }
    if (typeof input.previousHistory === 'string') {
      payload.previousHistory = input.previousHistory.trim().slice(0, 3000);
    }
    if (typeof input.emergencyContact === 'string') {
      payload.emergencyContact = input.emergencyContact.trim().slice(0, 200);
    }

    const updated = await db.update(patients).set(payload).where(eq(patients.id, id)).returning({ id: patients.id });
    if (!updated.length) return null;
    return await getPatientById(id);
  } catch (error) {
    throw dbError('updatePatient', error);
  }
}

export async function deletePatient(id: string): Promise<{ deleted: boolean; name?: string; code?: string }> {
  try {
    const existing = await db
      .select({ id: patients.id, fullName: patients.fullName, patientCode: patients.patientCode })
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);
    if (!existing.length) return { deleted: false };

    await db.delete(patients).where(eq(patients.id, id));
    return { deleted: true, name: existing[0].fullName, code: existing[0].patientCode };
  } catch (error) {
    throw dbError('deletePatient', error);
  }
}

export async function insertDocumentWithSpans(
  doc: ClinicalDocument,
  fileBuffer: Buffer,
  spans: TextSpan[]
): Promise<void> {
  try {
    await db.insert(documents).values({
      id: doc.id,
      patientId: doc.patientId,
      filename: doc.filename,
      mimeType: doc.mimeType,
      fileSize: fileBuffer.length,
      docType: doc.docType,
      documentDate: doc.documentDate,
      documentedPatientName: doc.documentedPatientName ?? '',
      documentedPatientId: doc.documentedPatientId ?? '',
      isDistractor: doc.isDistractor,
      distractorReason: doc.distractorReason ?? null,
      injectionDetected: doc.injectionDetected,
      injectionSnippet: doc.injectionSnippet ?? null,
      pageCount: doc.pageCount,
      ocrQualityAvg: doc.ocrQualityAvg ?? null,
      processingStatus: normalizeStatus(doc.processingStatus),
      errorMessage: doc.errorMessage ?? null,
      rawText: doc.rawText,
      isScanned: doc.isScanned,
      fileBase64: fileBuffer.toString('base64'),
      uploadedAt: new Date(doc.uploadedAt || Date.now()),
    });

    if (spans.length > 0) {
      for (let i = 0; i < spans.length; i += 100) {
        const chunk = spans.slice(i, i + 100);
        await db.insert(documentSpans).values(
          chunk.map((s) => ({
            id: s.id,
            docId: s.docId,
            patientId: doc.patientId,
            page: s.page,
            charStart: s.charStart,
            charEnd: s.charEnd,
            bboxJson: s.bbox,
            text: s.text,
            ocrConfidence: s.ocrConfidence ?? null,
            lowConfidence: Boolean(s.lowConfidence),
          }))
        );
      }
    }
  } catch (error) {
    throw dbError('insertDocumentWithSpans', error);
  }
}

export async function updateDocumentMetadata(doc: ClinicalDocument): Promise<void> {
  try {
    await db
      .update(documents)
      .set({
        docType: doc.docType,
        documentDate: doc.documentDate,
        documentedPatientName: doc.documentedPatientName ?? '',
        documentedPatientId: doc.documentedPatientId ?? '',
        isDistractor: doc.isDistractor,
        distractorReason: doc.distractorReason ?? null,
        injectionDetected: doc.injectionDetected,
        injectionSnippet: doc.injectionSnippet ?? null,
        processingStatus: normalizeStatus(doc.processingStatus),
        errorMessage: doc.errorMessage ?? null,
      })
      .where(eq(documents.id, doc.id));
  } catch (error) {
    throw dbError('updateDocumentMetadata', error);
  }
}

export async function deleteDocumentById(
  patientId: string,
  docId: string
): Promise<{ deleted: boolean; filename?: string }> {
  try {
    const existing = await db
      .select({ id: documents.id, filename: documents.filename, patientId: documents.patientId })
      .from(documents)
      .where(eq(documents.id, docId))
      .limit(1);
    if (!existing.length || existing[0].patientId !== patientId) {
      return { deleted: false };
    }
    await db.delete(documents).where(eq(documents.id, docId));
    return { deleted: true, filename: existing[0].filename };
  } catch (error) {
    throw dbError('deleteDocumentById', error);
  }
}

export async function getDocumentFile(
  docId: string
): Promise<{ buffer: Buffer; mimeType: string; filename: string } | null> {
  try {
    const rows = await db
      .select({
        filename: documents.filename,
        mimeType: documents.mimeType,
        fileBase64: documents.fileBase64,
        rawText: documents.rawText,
      })
      .from(documents)
      .where(eq(documents.id, docId))
      .limit(1);
    if (!rows.length) return null;
    const row = rows[0];
    const buffer = row.fileBase64
      ? Buffer.from(row.fileBase64, 'base64')
      : Buffer.from(row.rawText, 'utf8');
    return { buffer, mimeType: row.mimeType, filename: row.filename };
  } catch (error) {
    throw dbError('getDocumentFile', error);
  }
}

export async function listAllDocuments(): Promise<GlobalDocumentItem[]> {
  try {
    const rows = await db
      .select({
        id: documents.id,
        patientId: documents.patientId,
        patientName: patients.fullName,
        patientCode: patients.patientCode,
        filename: documents.filename,
        mimeType: documents.mimeType,
        fileSize: documents.fileSize,
        docType: documents.docType,
        documentDate: documents.documentDate,
        isDistractor: documents.isDistractor,
        distractorReason: documents.distractorReason,
        injectionDetected: documents.injectionDetected,
        injectionSnippet: documents.injectionSnippet,
        pageCount: documents.pageCount,
        ocrQualityAvg: documents.ocrQualityAvg,
        processingStatus: documents.processingStatus,
        errorMessage: documents.errorMessage,
        rawText: documents.rawText,
        isScanned: documents.isScanned,
        uploadedAt: documents.uploadedAt,
      })
      .from(documents)
      .innerJoin(patients, eq(documents.patientId, patients.id))
      .orderBy(desc(documents.uploadedAt));

    return rows.map((d) => ({
      id: d.id,
      patientId: d.patientId,
      patientName: d.patientName,
      patientCode: d.patientCode,
      filename: d.filename,
      mimeType: d.mimeType,
      fileSize: d.fileSize,
      docType: d.docType as DocumentType,
      documentDate: d.documentDate,
      isDistractor: d.isDistractor,
      distractorReason: d.distractorReason ?? undefined,
      injectionDetected: d.injectionDetected,
      injectionSnippet: d.injectionSnippet ?? undefined,
      pageCount: d.pageCount,
      ocrQualityAvg: d.ocrQualityAvg ?? undefined,
      processingStatus: normalizeStatus(d.processingStatus),
      errorMessage: d.errorMessage ?? undefined,
      rawText: d.rawText,
      uploadedAt: d.uploadedAt.toISOString(),
      isScanned: d.isScanned,
    }));
  } catch (error) {
    throw dbError('listAllDocuments', error);
  }
}

export async function savePatientSummary(
  patientId: string,
  summary: PatientSummaryBundle
): Promise<void> {
  try {
    const totalClaims = summary.claims.length;
    const supportedClaims = summary.claims.filter((c) => c.verificationLabel === 'Supported').length;
    const verificationIssues = summary.claims.filter((c) => c.verificationLabel !== 'Supported').length;
    const conflictCount = summary.conflicts.length;

    await db
      .insert(clinicalSummaries)
      .values({
        patientId,
        generatedAt: new Date(summary.generatedAt),
        generationMode: summary.generationMode,
        preConsultBriefWordCount: summary.preConsultBriefWordCount,
        summaryJson: summary,
        totalClaims,
        supportedClaims,
        verificationIssues,
        conflictCount,
      })
      .onConflictDoUpdate({
        target: clinicalSummaries.patientId,
        set: {
          generatedAt: new Date(summary.generatedAt),
          generationMode: summary.generationMode,
          preConsultBriefWordCount: summary.preConsultBriefWordCount,
          summaryJson: summary,
          totalClaims,
          supportedClaims,
          verificationIssues,
          conflictCount,
        },
      });
  } catch (error) {
    throw dbError('savePatientSummary', error);
  }
}

export async function updateConflictDecisionInDb(
  patientId: string,
  conflictId: string,
  decision: 'reviewed' | 'flagged'
): Promise<{ updated: boolean; conflict?: ConflictItem; patient?: PatientRecord }> {
  try {
    const patient = await getPatientById(patientId);
    if (!patient || !patient.summary) return { updated: false };

    let matched: ConflictItem | undefined;
    const updatedConflicts = patient.summary.conflicts.map((c) => {
      if (c.id === conflictId) {
        matched = { ...c, doctorDecision: decision };
        return matched;
      }
      return c;
    });
    if (!matched) return { updated: false };

    const updatedSummary: PatientSummaryBundle = {
      ...patient.summary,
      conflicts: updatedConflicts,
    };
    await savePatientSummary(patientId, updatedSummary);

    return {
      updated: true,
      conflict: matched,
      patient: { ...patient, summary: updatedSummary },
    };
  } catch (error) {
    throw dbError('updateConflictDecisionInDb', error);
  }
}

export async function listAllSummaries(): Promise<GlobalSummaryItem[]> {
  try {
    const rows = await db
      .select({
        patientId: clinicalSummaries.patientId,
        patientName: patients.fullName,
        patientCode: patients.patientCode,
        age: patients.age,
        gender: patients.gender,
        generatedAt: clinicalSummaries.generatedAt,
        generationMode: clinicalSummaries.generationMode,
        totalClaims: clinicalSummaries.totalClaims,
        supportedClaims: clinicalSummaries.supportedClaims,
        verificationIssues: clinicalSummaries.verificationIssues,
        conflictCount: clinicalSummaries.conflictCount,
        summaryJson: clinicalSummaries.summaryJson,
      })
      .from(clinicalSummaries)
      .innerJoin(patients, eq(clinicalSummaries.patientId, patients.id))
      .orderBy(desc(clinicalSummaries.generatedAt));

    return rows.map((r) => {
      const bundle = r.summaryJson as PatientSummaryBundle;
      return {
        patientId: r.patientId,
        patientName: r.patientName,
        patientCode: r.patientCode,
        age: r.age,
        sex: mapGenderToSex(r.gender),
        generatedAt: r.generatedAt.toISOString(),
        generationMode: r.generationMode,
        totalClaims: r.totalClaims,
        supportedClaims: r.supportedClaims,
        verificationIssues: r.verificationIssues,
        conflictCount: r.conflictCount,
        alertCount: bundle?.missingInfoAlerts?.length ?? 0,
      };
    });
  } catch (error) {
    throw dbError('listAllSummaries', error);
  }
}

export async function getQaMessagesForPatient(patientId: string): Promise<QAMessage[]> {
  try {
    const rows = await db
      .select()
      .from(qaMessages)
      .where(eq(qaMessages.patientId, patientId))
      .orderBy(desc(qaMessages.createdAt));

    return rows.map((r) => ({
      id: r.id,
      patientId: r.patientId,
      question: r.question,
      answer: r.answer,
      status: r.status as QAMessage['status'],
      retrievedSources: (r.retrievedSourcesJson as QAMessage['retrievedSources']) ?? undefined,
      claims: (r.claimsJson as QAMessage['claims']) ?? [],
      createdAt: r.createdAt.toISOString(),
      latencyMs: r.latencyMs,
    }));
  } catch (error) {
    throw dbError('getQaMessagesForPatient', error);
  }
}

export async function saveQaMessage(msg: QAMessage, askedByUid?: string): Promise<void> {
  try {
    await db.insert(qaMessages).values({
      id: msg.id,
      patientId: msg.patientId,
      question: msg.question,
      answer: msg.answer,
      status: msg.status,
      retrievedSourcesJson: msg.retrievedSources ?? null,
      claimsJson: msg.claims,
      latencyMs: msg.latencyMs,
      askedByUid: askedByUid ?? null,
      createdAt: new Date(msg.createdAt || Date.now()),
    });
  } catch (error) {
    throw dbError('saveQaMessage', error);
  }
}
