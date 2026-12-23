import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Eye,
  FileText,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { GlobalDocumentItem, PatientListItem } from '../types/clinical';

interface MedicalDocumentsHubProps {
  documents: GlobalDocumentItem[];
  patients: PatientListItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenPatient: (patientId: string, initialTab?: 'documents') => void;
}

const STATUS_BADGE: Record<string, string> = {
  uploaded: 'bg-blue-50 text-blue-700 border-blue-200',
  processing: 'bg-amber-50 text-amber-700 border-amber-200',
  processed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  quarantined: 'bg-slate-100 text-slate-700 border-slate-300',
};

const STATUS_LABEL: Record<string, string> = {
  uploaded: 'Uploaded',
  processing: 'Processing',
  processed: 'Processed',
  failed: 'Failed',
  quarantined: 'Quarantined',
};

export function MedicalDocumentsHub({
  documents,
  patients,
  loading,
  onRefresh,
  onOpenPatient,
}: MedicalDocumentsHubProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [uploadPatientId, setUploadPatientId] = useState(patients[0]?.id ?? '');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const effectivePatientId = uploadPatientId || patients[0]?.id || '';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (statusFilter !== 'all' && d.processingStatus !== statusFilter) return false;
      if (
        q &&
        !d.filename.toLowerCase().includes(q) &&
        !d.patientName.toLowerCase().includes(q) &&
        !d.patientCode.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [documents, search, statusFilter]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length || !effectivePatientId) return;
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      Array.from(files).forEach((f) => formData.append('files', f));
      const resp = await authFetch(`/api/patients/${effectivePatientId}/documents`, {
        method: 'POST',
        body: formData,
      });
      if (!resp.ok) {
        const d = (await resp.json()) as { error?: string };
        throw new Error(d.error || 'Upload failed.');
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRetry = async (doc: GlobalDocumentItem) => {
    setError(null);
    try {
      const resp = await authFetch(`/api/patients/${doc.patientId}/documents/${doc.id}/retry`, {
        method: 'POST',
      });
      if (!resp.ok) throw new Error('Retry failed.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Medical Documents</h1>
          <p className="text-sm text-slate-500 mt-1">
            Inspect original uploaded PDFs, scanned prescriptions, lab reports, and text notes across all patients.
          </p>
        </div>

        {patients.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              value={effectivePatientId}
              onChange={(e) => setUploadPatientId(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.syntheticId})
                </option>
              ))}
            </select>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.txt"
              onChange={handleUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Uploading…' : 'Upload Files'}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename or patient…"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
          {['all', 'uploaded', 'processed', 'failed', 'quarantined'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer transition ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-800">No medical documents found</p>
            <p className="text-xs text-slate-500 mt-1">
              Upload PDF, JPG, PNG, or plain text records from here or inside a patient profile.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  <th className="py-3 px-5 text-xs font-medium text-slate-500">Document</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Patient</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Type</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">OCR</th>
                  <th className="py-3 px-4 text-xs font-medium text-slate-500">Status</th>
                  <th className="py-3 px-5 text-xs font-medium text-slate-500 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/60">
                    <td className="py-3.5 px-5">
                      <div className="text-sm font-medium text-slate-900">{d.filename}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {d.pageCount} page{d.pageCount === 1 ? '' : 's'} · Uploaded{' '}
                        {new Date(d.uploadedAt).toLocaleDateString('en-GB')}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenPatient(d.patientId, 'documents')}
                        className="text-left group cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-800 group-hover:text-blue-700">
                          {d.patientName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">{d.patientCode}</div>
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 capitalize">
                      {d.docType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-600 tabular-nums">
                      {d.ocrQualityAvg !== undefined ? `${Math.round(d.ocrQualityAvg * 100)}%` : 'Digital'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium whitespace-nowrap ${
                          STATUS_BADGE[d.processingStatus] ?? STATUS_BADGE.uploaded
                        }`}
                      >
                        {STATUS_LABEL[d.processingStatus] ?? d.processingStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {d.processingStatus === 'failed' && (
                          <button
                            type="button"
                            onClick={() => handleRetry(d)}
                            className="h-8 px-2.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Retry
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenPatient(d.patientId, 'documents')}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect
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
  );
}
