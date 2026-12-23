import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { Loader2, Plus, RefreshCw } from 'lucide-react';
import type { ClinicalDocument, PatientRecord } from '../types/clinical';

interface WorkspaceDocumentsViewProps {
  patient: PatientRecord;
  authToken: string;
  onPatientUpdated: (patient: PatientRecord) => void;
  onPatientCreated: (patient: PatientRecord) => void;
  onOpenDocument: (doc: ClinicalDocument) => void;
  onOpenSummary: () => void;
}

function formatDisplayDate(iso: string): string {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDocType(docType: ClinicalDocument['docType']): string {
  switch (docType) {
    case 'discharge_summary':
      return 'Discharge summary';
    case 'lab_report':
      return 'Lab report';
    case 'prescription':
      return 'Prescription';
    case 'consultation_note':
      return 'Consultation note';
    case 'radiology_report':
      return 'Radiology report';
    case 'scanned_note':
      return 'Scanned note';
    default:
      return docType;
  }
}

export function WorkspaceDocumentsView({
  patient,
  authToken,
  onPatientUpdated,
  onPatientCreated,
  onOpenDocument,
  onOpenSummary,
}: WorkspaceDocumentsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [retryingDocId, setRetryingDocId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [showNewPatient, setShowNewPatient] = useState(false);
  const [newPatName, setNewPatName] = useState('');
  const [newPatAge, setNewPatAge] = useState('52');
  const [newPatSex, setNewPatSex] = useState<'M' | 'F' | 'Other'>('M');
  const [newPatNote, setNewPatNote] = useState('');

  async function uploadFiles(files: FileList | File[]) {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setUploading(true);
    setStatusError(null);
    setStatusMessage(null);

    try {
      const formData = new FormData();
      for (const f of fileArr) formData.append('files', f);
      const resp = await fetch(`/api/patients/${encodeURIComponent(patient.id)}/documents`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Upload failed.');
      onPatientUpdated(data.patient);
      setStatusMessage(`Uploaded ${data.addedCount} file(s). Click "Run live pipeline" to extract and verify.`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) uploadFiles(e.target.files);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      uploadFiles(e.dataTransfer.files);
    }
  }

  async function handleRunPipeline() {
    setProcessing(true);
    setStatusError(null);
    setStatusMessage(null);
    try {
      const resp = await fetch(`/api/patients/${encodeURIComponent(patient.id)}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Pipeline processing failed.');
      onPatientUpdated(data.patient);
      setStatusMessage('Live Gemini extraction and independent verification complete.');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Pipeline execution failed.');
    } finally {
      setProcessing(false);
    }
  }

  async function handleRetryDoc(docId: string) {
    setRetryingDocId(docId);
    setStatusError(null);
    try {
      const resp = await fetch(
        `/api/patients/${encodeURIComponent(patient.id)}/documents/${encodeURIComponent(docId)}/retry`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Retry failed.');
      onPatientUpdated(data.patient);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setRetryingDocId(null);
    }
  }

  async function handleCreatePatient(e: FormEvent) {
    e.preventDefault();
    setStatusError(null);
    try {
      const resp = await fetch('/api/patients', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: newPatName.trim(),
          age: Number(newPatAge) || 45,
          sex: newPatSex,
          primaryComplaint: newPatNote.trim() || 'Uploaded synthetic case',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not create patient.');
      onPatientCreated(data.patient);
      setShowNewPatient(false);
      setNewPatName('');
      setNewPatNote('');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to create patient.');
    }
  }

  const hasPending = patient.documents.some((d) => d.processingStatus === 'pending');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 2/3: Upload Dropzone + Documents Table */}
      <div className="lg:col-span-8 space-y-6">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
            dragging
              ? 'border-[#0F6E6E] bg-[#E8F3F1]'
              : 'border-[#96C7C4] bg-[#EFF7F6]'
          }`}
        >
          <h2 className="text-base font-semibold text-slate-900">
            Drop records here
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            PDF, PNG, JPG or text. Originals are stored unmodified.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.txt,application/pdf,image/png,image/jpeg,text/plain"
            onChange={handleFileInput}
            className="hidden"
          />

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F6E6E] hover:bg-[#0C5A5A] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {uploading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {uploading ? 'Uploading...' : 'Choose files'}
            </button>
            <button
              type="button"
              onClick={() => setShowNewPatient((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#0F6E6E] bg-white border border-[#0F6E6E]/40 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              New patient
            </button>
          </div>
        </div>

        {showNewPatient && (
          <form
            onSubmit={handleCreatePatient}
            className="bg-white border border-[#E5E3DC] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Synthetic patient name
              </label>
              <input
                type="text"
                required
                value={newPatName}
                onChange={(e) => setNewPatName(e.target.value)}
                placeholder="e.g., Meera Nair"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Age &amp; sex
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={110}
                  value={newPatAge}
                  onChange={(e) => setNewPatAge(e.target.value)}
                  className="w-20 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <select
                  value={newPatSex}
                  onChange={(e) => setNewPatSex(e.target.value as 'M' | 'F' | 'Other')}
                  className="flex-1 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="M">M</option>
                  <option value="F">F</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Visit context
              </label>
              <input
                type="text"
                value={newPatNote}
                onChange={(e) => setNewPatNote(e.target.value)}
                placeholder="Outpatient diabetes check"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F6E6E] hover:bg-[#0C5A5A] rounded-lg cursor-pointer"
            >
              Create patient
            </button>
          </form>
        )}

        {statusError && (
          <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
            {statusError}
          </div>
        )}
        {statusMessage && (
          <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            {statusMessage}
          </div>
        )}

        {/* Documents Table Card */}
        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs">
          <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-4">
            Documents ({patient.documents.length})
          </h3>

          {patient.documents.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No documents uploaded yet for this synthetic patient.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E3DC] text-xs font-medium text-slate-500">
                    <th className="pb-2.5 pr-4">Name</th>
                    <th className="pb-2.5 px-3">Type</th>
                    <th className="pb-2.5 px-3">Date</th>
                    <th className="pb-2.5 px-3">OCR quality</th>
                    <th className="pb-2.5 pl-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EFEA] text-sm">
                  {patient.documents.map((doc) => {
                    const isError = doc.processingStatus === 'error';
                    const isQuarantined = doc.processingStatus === 'quarantined';
                    const isPending = doc.processingStatus === 'pending';

                    return (
                      <tr
                        key={doc.id}
                        onClick={() => {
                          if (!isError) onOpenDocument(doc);
                        }}
                        className="hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 pr-4 font-medium text-slate-900">
                          <div>{doc.filename}</div>
                          {doc.injectionDetected && (
                            <div className="text-[11px] text-amber-800 font-normal mt-0.5">
                              Untrusted instruction stripped
                            </div>
                          )}
                          {doc.isDistractor && (
                            <div className="text-[11px] text-red-700 font-normal mt-0.5">
                              Patient mismatch quarantined
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-slate-700 whitespace-nowrap">
                          {formatDocType(doc.docType)}
                        </td>
                        <td className="py-3.5 px-3 text-slate-700 whitespace-nowrap tabular-nums">
                          {isError && !doc.documentDate ? 'Unknown' : formatDisplayDate(doc.documentDate)}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {doc.isScanned && doc.ocrQualityAvg !== undefined ? (
                            <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FEF3C7] text-[#92400E] tabular-nums">
                              Low {Math.round(doc.ocrQualityAvg * 100)}%
                            </span>
                          ) : (
                            <span className="text-slate-700">Digital</span>
                          )}
                        </td>
                        <td
                          className="py-3.5 pl-3 text-right whitespace-nowrap"
                          onClick={(e) => {
                            if (isError) e.stopPropagation();
                          }}
                        >
                          {isError ? (
                            <button
                              type="button"
                              onClick={() => handleRetryDoc(doc.id)}
                              disabled={retryingDocId === doc.id}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FEE2E2] text-[#991B1B] hover:bg-red-200 cursor-pointer"
                            >
                              {retryingDocId === doc.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                              )}
                              Failed, retry
                            </button>
                          ) : isQuarantined ? (
                            <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FEE2E2] text-[#991B1B]">
                              Quarantined
                            </span>
                          ) : isPending ? (
                            <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                              Pending
                            </span>
                          ) : (
                            <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#DCFCE7] text-[#166534]">
                              Processed
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Right 1/3: Pipeline Status + Reliability + Primary CTA */}
      <div className="lg:col-span-4 space-y-5">
        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs">
          <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-3">
            Pipeline
          </h3>
          <div className="divide-y divide-[#F0EFEA] text-sm">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-700">Extract text</span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#DCFCE7] text-[#166534]">
                {processing ? 'Running' : patient.spans.length > 0 ? 'Done' : 'Waiting'}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-700">Structured entities</span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#DCFCE7] text-[#166534]">
                {processing ? 'Running' : patient.summary && !hasPending ? 'Done' : 'Ready'}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-700">Verify claims</span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#DCFCE7] text-[#166534]">
                {processing ? 'Verifying' : patient.summary ? 'Done' : 'Pending'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRunPipeline}
            disabled={processing || patient.documents.length === 0}
            className="mt-4 w-full px-4 py-2 text-xs font-medium text-[#0F6E6E] bg-white border border-[#0F6E6E]/40 hover:bg-[#EFF7F6] disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
          >
            {processing ? 'Running Gemini extraction & verifier...' : 'Re-run live Gemini pipeline'}
          </button>
        </section>

        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs">
          <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-2">
            Reliability
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            One failed document does not block the rest. Low-confidence OCR spans are flagged in the viewer.
          </p>
        </section>

        <button
          type="button"
          onClick={onOpenSummary}
          className="w-full py-3 px-5 text-sm font-medium text-white bg-[#0F6E6E] hover:bg-[#0C5A5A] rounded-xl transition-colors cursor-pointer shadow-xs"
        >
          Open verified summary
        </button>
      </div>
    </div>
  );
}
