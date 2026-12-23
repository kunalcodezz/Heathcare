import { useState } from 'react';
import { ArrowRight, Download, FileCode2, TrendingUp } from 'lucide-react';
import type { PatientRecord } from '../types/clinical';
import type { EvidenceSelection } from './EvidenceViewer';

interface TrendsAndChangesViewProps {
  patient: PatientRecord;
  authToken: string;
  onInspectEvidence: (sel: EvidenceSelection) => void;
  onFhirExported: () => void;
}

export function TrendsAndChangesView({
  patient,
  authToken,
  onInspectEvidence,
  onFhirExported,
}: TrendsAndChangesViewProps) {
  const [fhirJson, setFhirJson] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const summary = patient.summary;
  if (!summary) return null;

  const numericLabs = summary.labs
    .filter((l) => !l.orderedOnly && l.numericValue !== undefined)
    .sort((a, b) => a.date.localeCompare(b.date));

  const glucosePoints = numericLabs.filter((l) => l.normalizedTest === 'fasting glucose');
  const bpPoints = numericLabs.filter((l) => l.normalizedTest === 'blood pressure');

  async function handleExportFhir() {
    setExporting(true);
    setExportError(null);
    try {
      const resp = await fetch(`/api/patients/${encodeURIComponent(patient.id)}/fhir`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to export FHIR bundle.');
      setFhirJson(JSON.stringify(data, null, 2));
      onFhirExported();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'FHIR export failed.');
    } finally {
      setExporting(false);
    }
  }

  function downloadFhir() {
    if (!fhirJson) return;
    const blob = new Blob([fhirJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${patient.syntheticId}_FHIR_R4_Bundle.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* What Changed Since Last Visit (FR-9.2) */}
      <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs">
        <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-1">
          What changed since last visit
        </h3>
        <p className="text-xs text-slate-500 mb-3">
          Newly added, modified, or ordered items at the latest encounter
        </p>

        {summary.whatChanged.length === 0 ? (
          <p className="text-xs text-slate-500">No differential visit changes detected.</p>
        ) : (
          <div className="divide-y divide-[#F0EFEA]">
            {summary.whatChanged.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() =>
                  onInspectEvidence({
                    docId: item.docId,
                    page: item.page,
                    spanId: item.spanId,
                    claimText: `${item.label}: ${item.previousState} -> ${item.currentState}`,
                    quote: item.currentState,
                    verificationLabel: 'Supported',
                    verifierRationale: 'Extracted from latest encounter comparison.',
                  })
                }
                className="w-full text-left py-3 hover:bg-[#FAF9F6] rounded px-1 cursor-pointer flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900">{item.label}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-500">{item.previousState}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span className="font-medium text-[#0F6E6E]">{item.currentState}</span>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-xs text-slate-500">
                  {item.date} · p.{item.page}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Lab Trend Charts (FR-9.3) */}
      <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#0F6E6E]" aria-hidden="true" />
          <h3 className="font-editorial text-lg font-semibold text-slate-900">
            Lab &amp; vital trends
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-[#E5E3DC] rounded-xl p-4">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-slate-800">Fasting Glucose (mg/dL)</span>
              <span className="font-mono text-slate-500">Ref: 70–99</span>
            </div>
            {glucosePoints.length >= 1 ? (
              <svg viewBox="0 0 320 120" className="w-full h-32">
                <line x1="28" y1="78" x2="300" y2="78" stroke="#CBD5E1" strokeDasharray="4 4" />
                <text x="4" y="81" fontSize="9" fill="#64748B" fontFamily="monospace">99</text>
                {glucosePoints.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#991B1B"
                    strokeWidth="2"
                    points={glucosePoints
                      .map((pt, i) => {
                        const x = 48 + i * (220 / Math.max(1, glucosePoints.length - 1));
                        const y = Math.max(18, Math.min(100, 110 - ((pt.numericValue ?? 100) - 50) * 0.65));
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                )}
                {glucosePoints.map((pt, i) => {
                  const x = glucosePoints.length === 1 ? 160 : 48 + i * (220 / (glucosePoints.length - 1));
                  const y = Math.max(18, Math.min(100, 110 - ((pt.numericValue ?? 100) - 50) * 0.65));
                  return (
                    <g key={pt.id}>
                      <circle cx={x} cy={y} r="4.5" fill="#991B1B" />
                      <text x={x} y={y - 9} textAnchor="middle" fontSize="10" fontWeight="600" fill="#991B1B" fontFamily="monospace">
                        {pt.value}
                      </text>
                      <text x={x} y="114" textAnchor="middle" fontSize="9" fill="#64748B" fontFamily="monospace">
                        {pt.date}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <p className="text-xs text-slate-500 py-6 text-center">No fasting glucose readings.</p>
            )}
          </div>

          <div className="border border-[#E5E3DC] rounded-xl p-4">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-slate-800">Systolic BP (mmHg)</span>
              <span className="font-mono text-slate-500">Target: &lt; 120</span>
            </div>
            {bpPoints.length >= 1 ? (
              <svg viewBox="0 0 320 120" className="w-full h-32">
                <line x1="28" y1="74" x2="300" y2="74" stroke="#CBD5E1" strokeDasharray="4 4" />
                <text x="4" y="77" fontSize="9" fill="#64748B" fontFamily="monospace">120</text>
                {bpPoints.map((pt, i) => {
                  const x = bpPoints.length === 1 ? 160 : 48 + i * (220 / (bpPoints.length - 1));
                  const y = Math.max(18, Math.min(100, 110 - ((pt.numericValue ?? 120) - 80) * 0.9));
                  return (
                    <g key={pt.id}>
                      <circle cx={x} cy={y} r="4.5" fill="#B45309" />
                      <text x={x} y={y - 9} textAnchor="middle" fontSize="10" fontWeight="600" fill="#92400E" fontFamily="monospace">
                        {pt.value}
                      </text>
                      <text x={x} y="114" textAnchor="middle" fontSize="9" fill="#64748B" fontFamily="monospace">
                        {pt.date}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <p className="text-xs text-slate-500 py-6 text-center">No BP readings documented.</p>
            )}
          </div>
        </div>
      </section>

      {/* FHIR R4 Export (FR-11.1..11.3) */}
      <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-editorial text-lg font-semibold text-slate-900">
              FHIR R4 &amp; ABDM export
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Exports Condition (ICD-10 / SNOMED CT), MedicationStatement (RxNorm), and Observation resources.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportFhir}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F6E6E] hover:bg-[#0C5A5A] rounded-xl cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              {exporting ? 'Generating...' : 'Generate FHIR R4 bundle'}
            </button>
            {fhirJson && (
              <button
                type="button"
                onClick={downloadFhir}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0F6E6E] bg-white border border-[#0F6E6E]/40 hover:bg-[#EFF7F6] rounded-xl cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download JSON
              </button>
            )}
          </div>
        </div>
        {exportError && <p className="mt-2 text-xs text-red-700">{exportError}</p>}
        {fhirJson && (
          <pre className="mt-4 p-4 rounded-xl bg-[#0B162C] text-slate-100 text-xs font-mono overflow-auto max-h-64 leading-relaxed">
            {fhirJson}
          </pre>
        )}
      </section>
    </div>
  );
}
