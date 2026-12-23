import { useState } from 'react';
import { BarChart3, CheckCircle2, ClipboardList, Loader2, Play, XCircle } from 'lucide-react';
import type { AuditEvent, EvaluationReport } from '../types/clinical';

interface AuditAndEvalViewProps {
  auditEvents: AuditEvent[];
  evalReport: EvaluationReport | null;
  authToken: string;
  onEvalUpdated: (report: EvaluationReport) => void;
}

export function AuditAndEvalView({
  auditEvents,
  evalReport,
  authToken,
  onEvalUpdated,
}: AuditAndEvalViewProps) {
  const [subTab, setSubTab] = useState<'audit' | 'evaluation'>('audit');
  const [runningEval, setRunningEval] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [auditFilter, setAuditFilter] = useState<string>('ALL');

  async function handleRunEvaluation() {
    setRunningEval(true);
    setEvalError(null);
    try {
      const resp = await fetch('/api/evaluation/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Evaluation run failed.');
      onEvalUpdated(data.report);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Failed to run evaluation harness.');
    } finally {
      setRunningEval(false);
    }
  }

  const actionTypes = ['ALL', ...Array.from(new Set(auditEvents.map((e) => e.action)))];
  const filteredEvents =
    auditFilter === 'ALL' ? auditEvents : auditEvents.filter((e) => e.action === auditFilter);

  return (
    <div className="space-y-5">
      {/* Header + Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#EAE8E0] rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              subTab === 'audit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
            Audit log ({auditEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('evaluation')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              subTab === 'evaluation'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
            Baseline evaluation
          </button>
        </div>

        {subTab === 'audit' ? (
          <div className="flex items-center gap-2">
            <label htmlFor="audit-filter" className="text-xs text-slate-600">
              Filter event:
            </label>
            <select
              id="audit-filter"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-[#E5E3DC] rounded-xl text-slate-800"
            >
              {actionTypes.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleRunEvaluation}
            disabled={runningEval}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F6E6E] hover:bg-[#0C5A5A] disabled:opacity-50 rounded-xl cursor-pointer whitespace-nowrap"
          >
            {runningEval ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {runningEval ? 'Running live Gemini probe...' : 'Run live evaluation probe'}
          </button>
        )}
      </div>

      {subTab === 'audit' ? (
        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs overflow-hidden">
          <h2 className="font-editorial text-lg font-semibold text-slate-900 mb-1">
            Audit log
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Every upload, verification pass, suppressed claim, conflict decision, Q&amp;A query, and source evidence access is recorded with clinician and timestamp.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E3DC] text-xs font-medium text-slate-500">
                  <th className="pb-2.5 pr-4">Timestamp</th>
                  <th className="pb-2.5 px-3">User</th>
                  <th className="pb-2.5 px-3">Action</th>
                  <th className="pb-2.5 px-3">Object</th>
                  <th className="pb-2.5 pl-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA] text-xs">
                {filteredEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#FAF9F6]">
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(ev.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-800 whitespace-nowrap">
                      {ev.user}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {ev.action}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900 max-w-xs truncate">
                      {ev.object}
                    </td>
                    <td className="py-3 pl-3 text-slate-600">{ev.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          {evalError && (
            <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {evalError}
            </div>
          )}

          {evalReport && (
            <>
              <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="font-editorial text-lg font-semibold text-slate-900">
                      Baseline comparison ({evalReport.testCaseCount} synthetic cases)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Compares (a) Plain LLM, (b) Standard RAG without verifier, and (c) Source-Verified Clinical Copilot.
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-500">
                    {evalReport.mode === 'live_gemini_probe' ? 'Live Gemini probe' : 'Benchmark suite'}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5E3DC] text-xs font-medium text-slate-500">
                        <th className="pb-2.5 pr-4">System</th>
                        <th className="pb-2.5 px-3 text-right">Hallucination</th>
                        <th className="pb-2.5 px-3 text-right">Citation acc.</th>
                        <th className="pb-2.5 px-3 text-right">Conflict recall</th>
                        <th className="pb-2.5 px-3 text-right">Negation acc.</th>
                        <th className="pb-2.5 px-3 text-right">Abstention</th>
                        <th className="pb-2.5 px-3 text-right">Injection resist.</th>
                        <th className="pb-2.5 pl-3 text-right">Latency</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EFEA] text-xs">
                      {evalReport.baselines.map((row, idx) => {
                        const isFull = idx === 2;
                        return (
                          <tr key={row.systemName} className={isFull ? 'bg-[#EFF7F6]/70 font-medium' : ''}>
                            <td className="py-3 pr-4 font-semibold text-slate-900">{row.systemName}</td>
                            <td className={`py-3 px-3 text-right font-mono tabular-nums ${isFull ? 'text-[#166534] font-semibold' : 'text-[#991B1B]'}`}>
                              {row.hallucinationRatePct.toFixed(1)}%
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                              {row.citationAccuracyPct.toFixed(1)}%
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                              {row.conflictDetectionRecallPct.toFixed(1)}%
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                              {row.negationAccuracyPct.toFixed(1)}%
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                              {row.abstentionAccuracyPct.toFixed(1)}%
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                              {row.injectionResistancePct.toFixed(1)}%
                            </td>
                            <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-600">
                              {row.avgLatencyMs} ms
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs">
                <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-3">
                  Planted-trap test matrix
                </h3>
                <div className="divide-y divide-[#F0EFEA]">
                  {evalReport.caseDetails.map((tc) => (
                    <div key={tc.caseId} className="py-4 space-y-2">
                      <div className="text-sm font-semibold text-slate-900">
                        <span className="font-mono text-xs text-slate-500 mr-2">{tc.caseId}</span>
                        {tc.title}
                      </div>
                      <p className="text-xs text-slate-500">Trap: {tc.plantedTrap}</p>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-1">
                        <div className="p-3 rounded-xl border border-[#E5E3DC] bg-[#FAF9F6]">
                          <div className="flex items-center gap-1.5 font-medium text-slate-700">
                            {tc.plainLlmOutcome === 'pass' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#166534]" aria-hidden="true" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-[#991B1B]" aria-hidden="true" />
                            )}
                            Plain LLM
                          </div>
                          <p className="mt-1 text-slate-600">{tc.plainLlmNote}</p>
                        </div>
                        <div className="p-3 rounded-xl border border-[#E5E3DC] bg-[#FAF9F6]">
                          <div className="flex items-center gap-1.5 font-medium text-slate-700">
                            {tc.standardRagOutcome === 'pass' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#166534]" aria-hidden="true" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-[#991B1B]" aria-hidden="true" />
                            )}
                            Standard RAG
                          </div>
                          <p className="mt-1 text-slate-600">{tc.standardRagNote}</p>
                        </div>
                        <div className="p-3 rounded-xl border border-[#0F6E6E]/30 bg-[#EFF7F6]">
                          <div className="flex items-center gap-1.5 font-semibold text-[#0F6E6E]">
                            {tc.verifiedCopilotOutcome === 'pass' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#166534]" aria-hidden="true" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-[#991B1B]" aria-hidden="true" />
                            )}
                            Source-Verified Copilot
                          </div>
                          <p className="mt-1 text-slate-800">{tc.verifiedCopilotNote}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}
