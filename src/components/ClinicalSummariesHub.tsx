import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileCheck2,
  GitCompare,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { GlobalSummaryItem } from '../types/clinical';

interface ClinicalSummariesHubProps {
  summaries: GlobalSummaryItem[];
  loading: boolean;
  onOpenSummary: (patientId: string, tab: 'summary' | 'conflicts') => void;
}

export function ClinicalSummariesHub({
  summaries,
  loading,
  onOpenSummary,
}: ClinicalSummariesHubProps) {
  const handleFhirDownload = async (patientId: string, code: string) => {
    try {
      const resp = await authFetch(`/api/patients/${patientId}/fhir`);
      if (!resp.ok) return;
      const bundle = await resp.json();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${code}_FHIR_R4_Bundle.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // handled silently
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Clinical Summaries</h1>
        <p className="text-sm text-slate-500 mt-1">
          Source-verified chronological summaries generated across uploaded patient records.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-44 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : summaries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <FileCheck2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-800">No clinical summaries generated yet</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Open any patient profile, upload medical documents, and click Generate Summary to run extraction and independent verification.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {summaries.map((s) => (
            <div
              key={s.patientId}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900">{s.patientName}</h3>
                    <p className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                      {s.patientCode} · {s.age} yrs · {s.sex === 'M' ? 'Male' : s.sex === 'F' ? 'Female' : 'Other'}
                    </p>
                  </div>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold tabular-nums whitespace-nowrap">
                    {s.supportedClaims}/{s.totalClaims} Verified
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-xs text-slate-500">Conflicts</div>
                    <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums inline-flex items-center gap-1.5">
                      <GitCompare className="w-4 h-4 text-amber-600" />
                      {s.conflictCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-xs text-slate-500">Missing Alerts</div>
                    <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      {s.alertCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-xs text-slate-500">Suppressed</div>
                    <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                      {s.verificationIssues}
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-[11px] text-slate-400 tabular-nums">
                  Generated {new Date(s.generatedAt).toLocaleString('en-GB')}
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenSummary(s.patientId, 'summary')}
                    className="h-9 px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Open Summary
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  {s.conflictCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenSummary(s.patientId, 'conflicts')}
                      className="h-9 px-3 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium cursor-pointer"
                    >
                      Review Conflicts
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleFhirDownload(s.patientId, s.patientCode)}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  FHIR R4
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
