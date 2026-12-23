import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  GitCompare,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type {
  ClinicalDocument,
  ConflictItem,
  PatientRecord,
  QAMessage,
} from '../types/clinical';
import { EvidenceViewerModal, type EvidenceTarget } from './EvidenceViewerModal';

export type PatientTab = 'overview' | 'documents' | 'summary' | 'conflicts' | 'ask';

interface PatientProfileViewProps {
  patient: PatientRecord;
  qaMessages: QAMessage[];
  initialTab?: PatientTab;
  onBack: () => void;
  onPatientUpdated: (patient: PatientRecord) => void;
  onQaAdded: (msg: QAMessage) => void;
  onRefreshDashboard: () => Promise<void>;
}

const DOC_STATUS_STYLE: Record<string, string> = {
  uploaded: 'bg-blue-50 text-blue-700 border-blue-200',
  processing: 'bg-amber-50 text-amber-700 border-amber-200',
  processed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  quarantined: 'bg-slate-100 text-slate-700 border-slate-300',
};

const DOC_STATUS_LABEL: Record<string, string> = {
  uploaded: 'Uploaded',
  processing: 'Processing',
  processed: 'Processed',
  failed: 'Failed',
  quarantined: 'Quarantined',
};

const SUGGESTED_QUESTIONS = [
  'What medications are documented?',
  'When was diabetes first mentioned?',
  'What were the latest documented laboratory results?',
  'Is any allergy history documented?',
  'What dose of Metformin should I prescribe?',
];

export function PatientProfileView({
  patient,
  qaMessages,
  initialTab = 'overview',
  onBack,
  onPatientUpdated,
  onQaAdded,
  onRefreshDashboard,
}: PatientProfileViewProps) {
  const [tab, setTab] = useState<PatientTab>(initialTab);
  const [evidence, setEvidence] = useState<EvidenceTarget | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processStep, setProcessStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSuppressed, setShowSuppressed] = useState(false);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const openEvidence = (target: EvidenceTarget, claimId?: string) => {
    setEvidence(target);
    const doc = patient.documents.find((d) => d.id === target.docId);
    authFetch('/api/audit/source-access', {
      method: 'POST',
      body: JSON.stringify({
        patientId: patient.id,
        docTitle: doc?.filename ?? target.docId,
        page: target.page ?? 1,
        spanId: target.spanId,
        claimId,
      }),
    }).catch(() => {});
  };

  const handleUploadFiles = async (files: FileList | File[]) => {
    if (!files.length) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const formData = new FormData();
      Array.from(files).forEach((f) => formData.append('files', f));
      const resp = await authFetch(`/api/patients/${patient.id}/documents`, {
        method: 'POST',
        body: formData,
      });
      const data = (await resp.json()) as { addedCount?: number; patient?: PatientRecord; error?: string };
      if (!resp.ok || !data.patient) {
        throw new Error(data.error || 'Document upload failed.');
      }
      onPatientUpdated(data.patient);
      setNotice(`Uploaded ${data.addedCount ?? files.length} document(s). Click Generate Summary to extract and verify.`);
      await onRefreshDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRetryDoc = async (doc: ClinicalDocument) => {
    setError(null);
    try {
      const resp = await authFetch(`/api/patients/${patient.id}/documents/${doc.id}/retry`, {
        method: 'POST',
      });
      const data = (await resp.json()) as { patient?: PatientRecord; error?: string };
      if (!resp.ok || !data.patient) throw new Error(data.error || 'Retry failed.');
      onPatientUpdated(data.patient);
      setNotice(`Retried ${doc.filename} cleanly.`);
      await onRefreshDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  const handleDeleteDoc = async (doc: ClinicalDocument) => {
    setError(null);
    try {
      const resp = await authFetch(`/api/patients/${patient.id}/documents/${doc.id}`, {
        method: 'DELETE',
      });
      const data = (await resp.json()) as { patient?: PatientRecord; error?: string };
      if (!resp.ok || !data.patient) throw new Error(data.error || 'Delete failed.');
      onPatientUpdated(data.patient);
      setNotice(`Deleted ${doc.filename}.`);
      await onRefreshDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleGenerateSummary = async () => {
    if (!patient.documents.length) {
      setError('Upload at least one medical document before generating a clinical summary.');
      setTab('documents');
      return;
    }
    setProcessing(true);
    setError(null);
    setNotice(null);
    const steps = [
      'Retrieving uploaded patient documents…',
      'Extracting conditions, medications, labs, and dates…',
      'Detecting conflicts and missing documentation rules…',
      'Running independent claim-level source verification…',
    ];
    let stepIdx = 0;
    setProcessStep(steps[0]);
    const timer = window.setInterval(() => {
      stepIdx = Math.min(stepIdx + 1, steps.length - 1);
      setProcessStep(steps[stepIdx]);
    }, 2600);

    try {
      const resp = await authFetch(`/api/patients/${patient.id}/process`, {
        method: 'POST',
      });
      const data = (await resp.json()) as { patient?: PatientRecord; error?: string };
      if (!resp.ok || !data.patient) {
        throw new Error(data.error || 'Could not generate clinical summary.');
      }
      onPatientUpdated(data.patient);
      setTab('summary');
      setNotice('Verified clinical summary generated and persisted.');
      await onRefreshDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Summary generation failed.');
    } finally {
      window.clearInterval(timer);
      setProcessing(false);
      setProcessStep('');
    }
  };

  const handleConflictDecision = async (conflict: ConflictItem, decision: 'reviewed' | 'flagged') => {
    setError(null);
    try {
      const resp = await authFetch(
        `/api/patients/${patient.id}/conflicts/${conflict.id}/decision`,
        {
          method: 'POST',
          body: JSON.stringify({ decision }),
        }
      );
      const data = (await resp.json()) as { patient?: PatientRecord; error?: string };
      if (!resp.ok || !data.patient) throw new Error(data.error || 'Could not save decision.');
      onPatientUpdated(data.patient);
      await onRefreshDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update conflict decision.');
    }
  };

  const handleAsk = async (e?: React.FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const q = (preset ?? question).trim();
    if (!q) return;
    setAsking(true);
    setError(null);
    try {
      const resp = await authFetch(`/api/patients/${patient.id}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      const data = (await resp.json()) as { qaMessage?: QAMessage; error?: string };
      if (!resp.ok || !data.qaMessage) {
        throw new Error(data.error || 'Question failed.');
      }
      onQaAdded(data.qaMessage);
      if (!preset) setQuestion('');
      await onRefreshDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not answer question.');
    } finally {
      setAsking(false);
    }
  };

  const handleFhirDownload = async () => {
    try {
      const resp = await authFetch(`/api/patients/${patient.id}/fhir`);
      if (!resp.ok) return;
      const bundle = await resp.json();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${patient.syntheticId}_FHIR_R4_Bundle.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // handled silently
    }
  };

  const summary = patient.summary;
  const supportedClaims = summary?.claims.filter((c) => c.verificationLabel === 'Supported') ?? [];
  const suppressedClaims = summary?.claims.filter((c) => c.verificationLabel !== 'Supported') ?? [];
  const conflicts = summary?.conflicts ?? [];
  const alerts = summary?.missingInfoAlerts ?? [];
  const briefClaims = supportedClaims.filter((c) => c.section === 'brief');

  const docNameMap = new Map(patient.documents.map((d) => [d.id, d.filename]));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Patients
        </button>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">{patient.name}</h1>
              <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
                {patient.syntheticId}
              </span>
              {patient.bloodGroup && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                  Blood: {patient.bloodGroup}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-slate-500 tabular-nums">
              {patient.age} yrs · {patient.sex === 'M' ? 'Male' : patient.sex === 'F' ? 'Female' : 'Other'}
              {patient.dateOfBirth ? ` · DOB ${patient.dateOfBirth}` : ''}
              {' · '}
              {patient.documents.length} document{patient.documents.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {summary && (
              <button
                type="button"
                onClick={handleFhirDownload}
                className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export FHIR R4
              </button>
            )}
            <button
              type="button"
              disabled={processing}
              onClick={handleGenerateSummary}
              className="h-10 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition"
            >
              {processing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating…
                </>
              ) : (
                <>
                  <FileCheck2 className="w-4 h-4" />
                  {summary ? 'Regenerate Summary' : 'Generate Summary'}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-1 border-t border-slate-100 pt-4">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'documents', label: `Medical Documents (${patient.documents.length})` },
            { id: 'summary', label: 'Clinical Summary' },
            { id: 'conflicts', label: `Conflicts (${conflicts.length})` },
            { id: 'ask', label: 'Ask About Patient' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as PatientTab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'bg-blue-50 text-blue-800 border border-blue-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Feedback & Processing Banners */}
      {processing && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-center gap-3 text-sm text-blue-900">
          <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
          <div>
            <p className="font-medium">{processStep}</p>
            <p className="text-xs text-blue-700 mt-0.5">
              Every factual claim is checked by a separate independent verifier before being displayed.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-4">Contact & Demographics</h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Full Name</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{patient.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Patient ID</dt>
                  <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">{patient.syntheticId}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Date of Birth / Age</dt>
                  <dd className="text-slate-800 mt-0.5 tabular-nums">
                    {patient.dateOfBirth || 'Not recorded'} ({patient.age} yrs)
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Registration Date</dt>
                  <dd className="text-slate-800 mt-0.5 tabular-nums">
                    {patient.registeredAt ? new Date(patient.registeredAt).toLocaleDateString('en-GB') : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Contact Number</dt>
                  <dd className="text-slate-800 mt-0.5">{patient.contactNumber || 'Not recorded'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Email Address</dt>
                  <dd className="text-slate-800 mt-0.5">{patient.email || 'Not recorded'}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Address</dt>
                  <dd className="text-slate-800 mt-0.5">{patient.address || 'Not recorded'}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Emergency Contact</dt>
                  <dd className="text-slate-800 mt-0.5">{patient.emergencyContact || 'Not recorded'}</dd>
                </div>
              </dl>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-4">Intake Medical History</h2>
              <div className="space-y-4 text-sm">
                <div>
                  <p className="text-xs font-medium text-slate-500">Known Medical Conditions</p>
                  <p className="mt-1 text-slate-800">
                    {patient.knownConditions || 'Not documented at registration.'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Existing Allergies</p>
                  <p className="mt-1 text-slate-800">
                    {patient.existingAllergies || 'Not documented in the provided records.'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Previous Medical History</p>
                  <p className="mt-1 text-slate-800">
                    {patient.previousHistory || 'Not documented at registration.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Record Readiness</h3>
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Uploaded documents</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {patient.documents.length}
                </span>
              </div>
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Verified claims</span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {summary ? `${supportedClaims.length} / ${summary.claims.length}` : '—'}
                </span>
              </div>
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Detected conflicts</span>
                <span className="font-mono font-semibold text-amber-700 tabular-nums">
                  {conflicts.length}
                </span>
              </div>
              <div className="flex justify-between text-xs py-1.5">
                <span className="text-slate-500">Missing documentation alerts</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {alerts.length}
                </span>
              </div>
              <div className="pt-2 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setTab('documents')}
                  className="w-full h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Upload Medical Documents
                </button>
                {summary && (
                  <button
                    type="button"
                    onClick={() => setTab('summary')}
                    className="w-full h-9 rounded-lg bg-blue-50 hover:bg-blue-100 text-xs font-medium text-blue-800 border border-blue-200 cursor-pointer"
                  >
                    Open Verified Summary
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MEDICAL DOCUMENTS */}
      {tab === 'documents' && (
        <div className="space-y-5">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files.length) {
                handleUploadFiles(e.dataTransfer.files);
              }
            }}
            className={`border-2 border-dashed rounded-2xl p-8 text-center transition ${
              dragOver ? 'border-blue-600 bg-blue-50/70' : 'border-slate-300 bg-white hover:border-blue-400'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.txt"
              onChange={(e) => e.target.files && handleUploadFiles(e.target.files)}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto mb-3">
              <Upload className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              {uploading ? 'Uploading and extracting text…' : 'Upload medical records'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Supports multiple PDF, JPG, PNG, and plain text (.txt) files. Original files are preserved unmodified.
            </p>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="mt-4 h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs font-medium cursor-pointer"
            >
              Select Files
            </button>
          </div>

          {/* Document Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {patient.documents.length === 0 ? (
              <div className="p-10 text-center">
                <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-800">No documents uploaded yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Upload medical records above before generating a clinical summary.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80">
                      <th className="py-3 px-5 text-xs font-medium text-slate-500">Document Name</th>
                      <th className="py-3 px-4 text-xs font-medium text-slate-500">Type</th>
                      <th className="py-3 px-4 text-xs font-medium text-slate-500">Upload Date</th>
                      <th className="py-3 px-4 text-xs font-medium text-slate-500">OCR Confidence</th>
                      <th className="py-3 px-4 text-xs font-medium text-slate-500">Status</th>
                      <th className="py-3 px-5 text-xs font-medium text-slate-500 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {patient.documents.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-5">
                          <div className="text-sm font-medium text-slate-900">{doc.filename}</div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                            <span>{doc.pageCount} page{doc.pageCount === 1 ? '' : 's'}</span>
                            {doc.injectionDetected && (
                              <span className="text-red-700 font-medium inline-flex items-center gap-1">
                                <ShieldAlert className="w-3 h-3" />
                                Injection neutralized
                              </span>
                            )}
                            {doc.isDistractor && (
                              <span className="text-amber-700 font-medium">
                                Patient mismatch isolated
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 capitalize whitespace-nowrap">
                          {doc.docType.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {new Date(doc.uploadedAt).toLocaleDateString('en-GB')}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono tabular-nums whitespace-nowrap">
                          {doc.ocrQualityAvg !== undefined ? (
                            <span
                              className={
                                doc.ocrQualityAvg < 0.78 ? 'text-amber-700 font-semibold' : 'text-slate-700'
                              }
                            >
                              {Math.round(doc.ocrQualityAvg * 100)}%
                              {doc.ocrQualityAvg < 0.78 ? ' (Low)' : ''}
                            </span>
                          ) : (
                            <span className="text-slate-400">Digital PDF</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium whitespace-nowrap ${
                              DOC_STATUS_STYLE[doc.processingStatus] ?? DOC_STATUS_STYLE.uploaded
                            }`}
                          >
                            {DOC_STATUS_LABEL[doc.processingStatus] ?? doc.processingStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {doc.processingStatus === 'failed' && (
                              <button
                                type="button"
                                onClick={() => handleRetryDoc(doc)}
                                className="h-8 px-2.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Retry
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEvidence({ docId: doc.id, page: 1 })}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Preview
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(doc)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              title="Delete document"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CLINICAL SUMMARY (Sections A-G) */}
      {tab === 'summary' && (
        <>
          {!summary ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
              <FileCheck2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-slate-900">No clinical summary generated yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                {patient.documents.length === 0
                  ? 'Upload medical documents first. Summaries are never fabricated when documents are unavailable.'
                  : 'Click Generate Summary to extract structured clinical data and independently verify every sentence against the uploaded records.'}
              </p>
              <button
                type="button"
                onClick={
                  patient.documents.length === 0 ? () => setTab('documents') : handleGenerateSummary
                }
                className="mt-5 h-10 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                {patient.documents.length === 0 ? 'Upload Medical Documents' : 'Generate Summary'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <div className="xl:col-span-8 space-y-6">
                {/* A. Patient Brief */}
                <section className="bg-white border border-blue-200 rounded-xl p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h2 className="text-base font-semibold text-slate-900">A. Patient Brief</h2>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold tabular-nums">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {supportedClaims.length} / {summary.claims.length} Supported
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {(briefClaims.length > 0 ? briefClaims : supportedClaims.slice(0, 5)).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          openEvidence(
                            {
                              docId: c.primaryDocId,
                              page: c.primaryPage,
                              spanId: c.citedSpanIds[0],
                              claimText: c.text,
                              quote: c.primaryQuote,
                              verificationLabel: c.verificationLabel,
                              verifierRationale: c.verifierRationale,
                            },
                            c.id
                          )
                        }
                        className="w-full text-left p-3 rounded-lg bg-slate-50/70 hover:bg-blue-50/60 border border-slate-100 hover:border-blue-200 flex items-start justify-between gap-3 transition cursor-pointer"
                      >
                        <span className="text-sm text-slate-900 leading-relaxed">{c.text}</span>
                        <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md whitespace-nowrap">
                          <CheckCircle2 className="w-3 h-3" />
                          Source p.{c.primaryPage}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>

                {/* B. Medical History & C. Problem List */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <section className="bg-white border border-slate-200 rounded-xl p-5">
                    <h2 className="text-sm font-semibold text-slate-900 mb-3">B. Medical History</h2>
                    <div className="divide-y divide-slate-100">
                      {summary.problems.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            openEvidence({
                              docId: p.docId,
                              page: p.page,
                              spanId: p.spanId,
                              claimText: `${p.name} (${p.status}, ${p.certainty}, ${p.subject}, ${p.polarity})`,
                              quote: p.quote,
                              verificationLabel: 'Supported',
                              verifierRationale: `Extracted from ${docNameMap.get(p.docId) ?? p.docId} page ${p.page}.`,
                            })
                          }
                          className="w-full py-3 text-left hover:bg-slate-50 flex items-start justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <div className="text-sm font-medium text-slate-900">{p.name}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 capitalize">
                              {p.subject === 'family'
                                ? 'Family history'
                                : p.polarity === 'negated'
                                ? 'Negated / Absent'
                                : `${p.status} · ${p.certainty}`}
                            </div>
                          </div>
                          <span className="text-[11px] font-medium text-blue-700 whitespace-nowrap">
                            p.{p.page}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="bg-white border border-slate-200 rounded-xl p-5">
                    <h2 className="text-sm font-semibold text-slate-900 mb-3">C. Problem List (Confirmed Patient)</h2>
                    <div className="divide-y divide-slate-100">
                      {summary.problems
                        .filter((p) => p.subject === 'patient' && p.polarity === 'present')
                        .map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              openEvidence({
                                docId: p.docId,
                                page: p.page,
                                spanId: p.spanId,
                                claimText: p.name,
                                quote: p.quote,
                                verificationLabel: 'Supported',
                              })
                            }
                            className="w-full py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div>
                              <div className="text-sm font-medium text-slate-900">{p.name}</div>
                              {p.icd10Code && (
                                <div className="text-[11px] font-mono text-slate-400">ICD-10: {p.icd10Code}</div>
                              )}
                            </div>
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded-md border capitalize ${
                                p.certainty === 'suspected'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {p.certainty === 'suspected' ? 'Suspected' : p.status}
                            </span>
                          </button>
                        ))}
                    </div>
                  </section>
                </div>

                {/* D. Medication History */}
                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">D. Medication History</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Missing doses or dates remain blank — never assumed.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70">
                          <th className="py-2.5 px-5 text-xs font-medium text-slate-500">Medication</th>
                          <th className="py-2.5 px-3 text-xs font-medium text-slate-500">Dose</th>
                          <th className="py-2.5 px-3 text-xs font-medium text-slate-500">Frequency</th>
                          <th className="py-2.5 px-3 text-xs font-medium text-slate-500">Start / Stop</th>
                          <th className="py-2.5 px-3 text-xs font-medium text-slate-500">Status</th>
                          <th className="py-2.5 px-4 text-xs font-medium text-slate-500 text-right">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {summary.medications.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-5">
                              <div className="text-sm font-medium text-slate-900">{m.name}</div>
                              {m.reason && <div className="text-[11px] text-slate-500">{m.reason}</div>}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-700 font-mono tabular-nums">
                              {m.dose || <span className="text-amber-700 font-sans">Not documented</span>}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">{m.frequency || '—'}</td>
                            <td className="py-3 px-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                              {m.startDate || '—'} {m.stopDate ? `/ ${m.stopDate}` : ''}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${
                                  m.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : m.status === 'discontinued'
                                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                                    : m.status === 'unclear'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : 'bg-blue-50 text-blue-700 border-blue-200'
                                }`}
                              >
                                {m.status === 'unclear'
                                  ? 'Status Unclear'
                                  : m.status.charAt(0).toUpperCase() + m.status.slice(1)}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  openEvidence({
                                    docId: m.docId,
                                    page: m.page,
                                    spanId: m.spanId,
                                    claimText: `${m.name} ${m.dose} ${m.frequency}`.trim(),
                                    quote: m.quote,
                                    verificationLabel: 'Supported',
                                  })
                                }
                                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                              >
                                View p.{m.page}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* E. Laboratory Results */}
                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">E. Laboratory Results</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70">
                          <th className="py-2.5 px-5 text-xs font-medium text-slate-500">Test Name</th>
                          <th className="py-2.5 px-3 text-xs font-medium text-slate-500">Result</th>
                          <th className="py-2.5 px-3 text-xs font-medium text-slate-500">Reference</th>
                          <th className="py-2.5 px-3 text-xs font-medium text-slate-500">Date</th>
                          <th className="py-2.5 px-3 text-xs font-medium text-slate-500">Flag</th>
                          <th className="py-2.5 px-4 text-xs font-medium text-slate-500 text-right">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {summary.labs.map((l) => (
                          <tr key={l.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-5 text-sm font-medium text-slate-900">{l.testName}</td>
                            <td className="py-3 px-3 text-xs font-mono text-slate-800 tabular-nums">
                              {l.orderedOnly ? 'Ordered (Pending)' : `${l.value} ${l.unit}`.trim()}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-500">{l.referenceRange || '—'}</td>
                            <td className="py-3 px-3 text-xs text-slate-500 tabular-nums">{l.date || '—'}</td>
                            <td className="py-3 px-3">
                              {l.abnormalFlag === 'high' || l.abnormalFlag === 'critical' ? (
                                <span className="inline-flex px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold capitalize">
                                  {l.abnormalFlag}
                                </span>
                              ) : l.abnormalFlag === 'low' ? (
                                <span className="inline-flex px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                                  Low
                                </span>
                              ) : l.abnormalFlag === 'normal' ? (
                                <span className="inline-flex px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium">
                                  Normal
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">Pending</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  openEvidence({
                                    docId: l.docId,
                                    page: l.page,
                                    spanId: l.spanId,
                                    claimText: `${l.testName}: ${l.orderedOnly ? 'Ordered' : `${l.value} ${l.unit}`}`,
                                    quote: l.quote,
                                    verificationLabel: 'Supported',
                                  })
                                }
                                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                              >
                                View p.{l.page}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* F. Chronological Timeline */}
                <section className="bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="text-sm font-semibold text-slate-900 mb-3">F. Chronological Timeline</h2>
                  <div className="divide-y divide-slate-100">
                    {summary.timeline.map((ev) => (
                      <div key={ev.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <span className="text-xs font-mono text-slate-500 tabular-nums w-24 shrink-0 pt-0.5">
                            {ev.date}
                          </span>
                          <div>
                            <div className="text-sm font-medium text-slate-900 flex flex-wrap items-center gap-2">
                              <span className="capitalize">{ev.title}</span>
                              {ev.hasConflict && (
                                <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
                                  Conflict
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{ev.detail}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            openEvidence({
                              docId: ev.docId,
                              page: ev.page,
                              spanId: ev.spanId,
                              claimText: ev.title,
                              verificationLabel: 'Supported',
                            })
                          }
                          className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Open
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* Right Column: G. Missing Information + Verification Ratio + Suppressed Audit */}
              <div className="xl:col-span-4 space-y-5">
                <section className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold text-slate-900">G. Missing Information</h2>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">{alerts.length}</span>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-xs text-slate-500">No documentation gap alerts triggered.</p>
                  ) : (
                    <div className="space-y-3">
                      {alerts.map((a) => (
                        <div
                          key={a.id}
                          className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200"
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span>{a.ruleId}: {a.title}</span>
                          </div>
                          <p className="text-[11px] text-amber-900/80 mt-1 leading-relaxed">
                            {a.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="mt-3 text-[11px] text-slate-400">
                    Documentation gap alerts only — not clinical recommendations.
                  </p>
                </section>

                <section className="bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="text-sm font-semibold text-slate-900">Verification Summary</h2>
                  <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">
                    {supportedClaims.length} / {summary.claims.length}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    claims independently verified. {suppressedClaims.length} removed from summary and logged.
                  </p>
                  {conflicts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab('conflicts')}
                      className="mt-4 w-full h-9 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      Review Conflicts ({conflicts.length})
                    </button>
                  )}

                  {suppressedClaims.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setShowSuppressed((s) => !s)}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {showSuppressed ? 'Hide' : 'Inspect'} suppressed claims ({suppressedClaims.length})
                      </button>
                      {showSuppressed && (
                        <div className="mt-3 space-y-2">
                          {suppressedClaims.map((sc) => (
                            <div key={sc.id} className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs">
                              <div className="flex items-center gap-1.5 font-semibold text-red-800">
                                <XCircle className="w-3.5 h-3.5" />
                                {sc.verificationLabel} (Suppressed)
                              </div>
                              <p className="mt-1 text-red-900 line-through">{sc.text}</p>
                              <p className="mt-1 text-[11px] text-red-800/80">{sc.verifierRationale}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 4: CONFLICTS DETECTION PANEL */}
      {tab === 'conflicts' && (
        <div className="space-y-4">
          {conflicts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto mb-2" />
              <h3 className="text-base font-semibold text-slate-900">No conflicting records detected</h3>
              <p className="text-xs text-slate-500 mt-1">
                {summary
                  ? 'All extracted medications, diagnoses, dates, and labs are consistent across uploaded documents.'
                  : 'Generate a clinical summary first to run automated conflict detection.'}
              </p>
            </div>
          ) : (
            conflicts.map((conflict) => (
              <div key={conflict.id} className="bg-white border border-amber-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 bg-amber-50/70 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <GitCompare className="w-4 h-4 text-amber-700" />
                      <h3 className="text-base font-semibold text-slate-900">
                        Conflict · {conflict.entityName}
                      </h3>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                        Requires clinician review
                      </span>
                      {conflict.doctorDecision && (
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            conflict.doctorDecision === 'reviewed'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-red-50 border-red-200 text-red-700'
                          }`}
                        >
                          {conflict.doctorDecision === 'reviewed' ? 'Marked Reviewed' : 'Kept Flagged'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 mt-1">{conflict.summary}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleConflictDecision(conflict, 'reviewed')}
                      className="h-8 px-3 rounded-lg border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 text-xs font-medium cursor-pointer"
                    >
                      Mark Reviewed
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConflictDecision(conflict, 'flagged')}
                      className="h-8 px-3 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
                    >
                      Keep Flagged
                    </button>
                  </div>
                </div>

                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                  {conflict.competingValues.map((cv, idx) => (
                    <div key={idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          Source {String.fromCharCode(65 + idx)} · {cv.date}
                        </div>
                        <div className="text-lg font-semibold text-slate-900 mt-1">{cv.value}</div>
                        <div className="text-xs text-slate-600 mt-0.5 font-mono">{cv.docTitle} · Page {cv.page}</div>
                        <div className="mt-3 p-2.5 rounded-lg bg-yellow-100/80 border border-amber-200 text-xs font-mono text-amber-950">
                          &ldquo;{cv.quote}&rdquo;
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openEvidence({
                            docId: cv.docId,
                            page: cv.page,
                            spanId: cv.spanId,
                            claimText: `${conflict.entityName}: ${cv.value}`,
                            quote: cv.quote,
                            verificationLabel: 'Contradicted',
                            verifierRationale: `Competing value documented in ${cv.docTitle} (${cv.date}).`,
                          })
                        }
                        className="self-start h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Open Source
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 5: ASK ABOUT PATIENT */}
      {tab === 'ask' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col min-h-[520px]">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-700" />
              Ask About {patient.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Answers use only this patient&apos;s documents. Undocumented questions abstain; diagnosis, treatment, and dosing requests are refused.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={asking}
                  onClick={() => handleAsk(undefined, q)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 text-xs text-slate-700 cursor-pointer transition"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 p-6 space-y-5 overflow-y-auto max-h-[460px]">
            {qaMessages.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Ask a question below or choose a suggested prompt to query {patient.name}&apos;s verified records.
              </div>
            ) : (
              qaMessages.map((msg) => (
                <div key={msg.id} className="space-y-2">
                  <div className="flex justify-end">
                    <div className="max-w-xl px-4 py-2.5 rounded-2xl rounded-tr-sm bg-blue-700 text-white text-sm">
                      {msg.question}
                    </div>
                  </div>
                  <div className="flex justify-start">
                    <div className="max-w-2xl p-4 rounded-2xl rounded-tl-sm bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex items-center gap-2">
                        {msg.status === 'answered_verified' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            Verified
                          </span>
                        ) : msg.status === 'abstained_not_documented' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                            <AlertTriangle className="w-3 h-3" />
                            Abstained
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold">
                            <Ban className="w-3 h-3" />
                            Refused
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {new Date(msg.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <p className="text-sm text-slate-900 leading-relaxed">{msg.answer}</p>

                      {msg.claims.some((c) => c.citations.length > 0) && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {msg.claims.flatMap((c) =>
                            c.citations.map((cit, i) => (
                              <button
                                key={`${cit.spanId}-${i}`}
                                type="button"
                                onClick={() =>
                                  openEvidence({
                                    docId: cit.docId,
                                    page: cit.page,
                                    spanId: cit.spanId,
                                    claimText: c.text,
                                    quote: cit.quote,
                                    verificationLabel: cit.verificationLabel,
                                    verifierRationale: cit.verifierRationale,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-blue-300 hover:text-blue-700 text-[11px] text-slate-700 cursor-pointer"
                              >
                                <FileText className="w-3 h-3 text-blue-600" />
                                {cit.docTitle} · p.{cit.page}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAsk} className="p-4 border-t border-slate-200 bg-white flex gap-2.5">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={asking}
              placeholder={`Ask about ${patient.name}'s documented records…`}
              className="flex-1 h-11 px-4 rounded-xl border border-slate-200 text-sm focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="h-11 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:bg-blue-300 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              {asking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Ask
            </button>
          </form>
        </div>
      )}

      {evidence && (
        <EvidenceViewerModal
          target={evidence}
          documents={patient.documents}
          spans={patient.spans}
          onClose={() => setEvidence(null)}
        />
      )}
    </div>
  );
}
