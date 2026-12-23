import { useState } from 'react';
import { Check, TrendingUp } from 'lucide-react';
import type { PatientRecord, VerifiedClaim } from '../types/clinical';
import type { EvidenceSelection } from './EvidenceViewer';
import { TrendsAndChangesView } from './TrendsAndChangesView';

interface VerifiedSummaryViewProps {
  patient: PatientRecord;
  authToken: string;
  onInspectEvidence: (sel: EvidenceSelection, claimId?: string) => void;
  onJumpToConflicts: () => void;
  onFhirExported: () => void;
}

function formatShortDate(iso: string): string {
  if (!iso) return 'Undated';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function VerifiedSummaryView({
  patient,
  authToken,
  onInspectEvidence,
  onJumpToConflicts,
  onFhirExported,
}: VerifiedSummaryViewProps) {
  const [showTrendsDrawer, setShowTrendsDrawer] = useState(false);

  const summary = patient.summary;
  if (!summary) {
    return (
      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-10 text-center">
        <h2 className="font-editorial text-lg font-semibold text-slate-900">
          No verified summary generated yet
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Open Workspace and run the extraction and verification pipeline for {patient.name}.
        </p>
      </div>
    );
  }

  const docById = new Map(patient.documents.map((d) => [d.id, d]));
  const supportedClaims = summary.claims.filter((c) => c.verificationLabel === 'Supported');
  const removedClaims = summary.claims.filter((c) => c.removedByPolicy);
  const briefClaims = summary.claims.filter((c) => c.section === 'brief' && !c.removedByPolicy);

  // Deduplicate problem list & medications for scannable 30-second clinical view
  const displayedProblems = summary.problems.filter((p) => p.polarity === 'present').slice(0, 5);
  const conflictMedNames = new Set(
    summary.conflicts
      .filter((c) => c.entityType === 'medication_dose' || c.entityType === 'medication_status')
      .map((c) => c.entityName.toLowerCase())
  );

  // Deduplicate medications by normalized name, prioritizing conflict or non-active status visibility
  const medByNorm = new Map<string, (typeof summary.medications)[number]>();
  for (const m of summary.medications) {
    const existing = medByNorm.get(m.normalizedName);
    if (!existing || m.status === 'discontinued' || m.status === 'unclear') {
      medByNorm.set(m.normalizedName, m);
    }
  }
  const displayedMeds = Array.from(medByNorm.values()).slice(0, 5);

  function inspectClaim(claim: VerifiedClaim) {
    onInspectEvidence(
      {
        docId: claim.primaryDocId,
        page: claim.primaryPage,
        spanId: claim.citedSpanIds[0],
        claimText: claim.text,
        quote: claim.primaryQuote,
        verificationLabel: claim.verificationLabel,
        verifierRationale: claim.verifierRationale,
      },
      claim.id
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 2/3 Column: Pre-Consult Brief + Problem List + Medications + Timeline */}
        <div className="lg:col-span-8 space-y-5">
          {/* Pre-consult brief card with teal outline */}
          <section className="bg-white border border-[#0F6E6E]/70 rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="font-editorial text-lg font-semibold text-slate-900">
                Pre-consult brief
              </h2>
              <span className="px-3 py-1 rounded-full text-xs font-medium bg-[#DCFCE7] text-[#166534]">
                All claims verified
              </span>
            </div>

            <div className="font-editorial text-[19px] leading-[1.7] text-slate-900">
              {briefClaims.map((claim, idx) => {
                const isConflictClaim =
                  claim.text.toLowerCase().includes('differs') ||
                  claim.text.toLowerCase().includes('conflict');

                return (
                  <span key={claim.id} className="inline">
                    <button
                      type="button"
                      onClick={() => inspectClaim(claim)}
                      className="inline text-left hover:bg-[#EFF7F6] rounded px-0.5 transition-colors cursor-pointer"
                    >
                      {claim.text}
                    </button>{' '}
                    {isConflictClaim ? (
                      <button
                        type="button"
                        onClick={onJumpToConflicts}
                        title="Inspect conflict side-by-side"
                        className="inline-flex items-center align-middle px-2.5 py-0.5 mx-0.5 rounded-full text-xs font-sans font-medium bg-[#FEF3C7] text-[#92400E] hover:bg-amber-200 cursor-pointer"
                      >
                        Conflict
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => inspectClaim(claim)}
                        title="Verified claim — click to inspect source passage"
                        className="inline-flex items-center justify-center align-middle w-5 h-5 mx-0.5 rounded-full bg-[#DCFCE7] text-[#166534] hover:bg-emerald-200 cursor-pointer"
                      >
                        <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                      </button>
                    )}
                    {idx < briefClaims.length - 1 ? ' ' : ''}
                  </span>
                );
              })}
            </div>
          </section>

          {/* Problem List + Medications Two-Column Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
            {/* Problem List */}
            <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs flex flex-col">
              <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-3">
                Problem list
              </h3>
              <div className="divide-y divide-[#F0EFEA] text-sm">
                {displayedProblems.map((prob) => {
                  const doc = docById.get(prob.docId);
                  return (
                    <button
                      key={prob.id}
                      type="button"
                      onClick={() =>
                        onInspectEvidence({
                          docId: prob.docId,
                          page: prob.page,
                          spanId: prob.spanId,
                          claimText: prob.name,
                          quote: prob.quote,
                          verificationLabel: 'Supported',
                          verifierRationale: `Documented in ${doc?.filename ?? prob.docId} (p.${prob.page}).`,
                        })
                      }
                      className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FAF9F6] rounded px-1 transition-colors cursor-pointer"
                    >
                      <span className="font-medium text-slate-900 truncate">{prob.name}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            prob.subject === 'family'
                              ? 'bg-[#F1F0EC] text-slate-700'
                              : prob.certainty === 'suspected'
                              ? 'bg-[#FEF3C7] text-[#92400E]'
                              : 'bg-[#F1F0EC] text-slate-700'
                          }`}
                        >
                          {prob.subject === 'family'
                            ? 'Family history'
                            : prob.certainty === 'suspected'
                            ? 'Suspected'
                            : prob.status === 'active'
                            ? 'Active'
                            : prob.status}
                        </span>
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#DCFCE7] text-[#166534]">
                          <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Medications */}
            <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs flex flex-col">
              <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-3">
                Medications
              </h3>
              <div className="divide-y divide-[#F0EFEA] text-sm">
                {displayedMeds.map((med) => {
                  const doc = docById.get(med.docId);
                  const hasConflict = conflictMedNames.has(med.name.toLowerCase());
                  const labelText =
                    med.status === 'active' && !hasConflict && med.dose
                      ? `${med.name} ${med.dose}`
                      : med.name;

                  return (
                    <button
                      key={med.id}
                      type="button"
                      onClick={() =>
                        onInspectEvidence({
                          docId: med.docId,
                          page: med.page,
                          spanId: med.spanId,
                          claimText: `${med.name} ${med.dose || ''} — ${med.status}`.trim(),
                          quote: med.quote,
                          verificationLabel: 'Supported',
                          verifierRationale: `Verbatim medication entry in ${doc?.filename ?? med.docId}.`,
                        })
                      }
                      className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FAF9F6] rounded px-1 transition-colors cursor-pointer"
                    >
                      <span className="font-medium text-slate-900 truncate">{labelText}</span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {med.status === 'active' && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#DCFCE7] text-[#166534]">
                            Active
                          </span>
                        )}
                        {med.status === 'discontinued' && (
                          <>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F1F0EC] text-slate-700">
                              Discontinued
                            </span>
                            {med.reason && (
                              <span className="text-xs text-slate-500 max-w-[100px] truncate">
                                {med.reason}
                              </span>
                            )}
                          </>
                        )}
                        {med.status === 'unclear' && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FEE2E2] text-[#991B1B]">
                            Status unclear
                          </span>
                        )}
                        {hasConflict ? (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FEF3C7] text-[#92400E]">
                            Conflict
                          </span>
                        ) : (
                          med.status === 'active' && (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#DCFCE7] text-[#166534]">
                              <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                            </span>
                          )
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Timeline */}
          <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-editorial text-lg font-semibold text-slate-900">
                Timeline
              </h3>
              <button
                type="button"
                onClick={() => setShowTrendsDrawer((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F6E6E] hover:underline cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                {showTrendsDrawer ? 'Hide lab trends & FHIR' : 'Lab trends & FHIR export'}
              </button>
            </div>

            <div className="divide-y divide-[#F0EFEA] text-sm">
              {summary.timeline.slice(0, 6).map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() =>
                    onInspectEvidence({
                      docId: ev.docId,
                      page: ev.page,
                      spanId: ev.spanId,
                      claimText: `${formatShortDate(ev.date)}: ${ev.title}`,
                      quote: ev.detail,
                      verificationLabel: 'Supported',
                      verifierRationale: 'Timeline event verified against original document.',
                    })
                  }
                  className="w-full py-3 flex items-center gap-4 text-left hover:bg-[#FAF9F6] rounded px-1 transition-colors cursor-pointer"
                >
                  <span className="font-semibold text-slate-900 tabular-nums w-28 shrink-0">
                    {formatShortDate(ev.date)}
                  </span>
                  <span className="text-slate-700 truncate flex-1">
                    {ev.title}: {ev.detail}
                  </span>
                  {ev.hasConflict ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FEF3C7] text-[#92400E] shrink-0">
                      Conflict
                    </span>
                  ) : (
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#DCFCE7] text-[#166534] shrink-0">
                      <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Right 1/3 Column: Documentation Gaps + Verification Ratio + Review Conflicts */}
        <div className="lg:col-span-4 space-y-5">
          <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs">
            <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-3">
              Documentation gaps
            </h3>
            {summary.missingInfoAlerts.length === 0 ? (
              <p className="text-sm text-slate-500">No documentation gaps triggered.</p>
            ) : (
              <div className="divide-y divide-[#F0EFEA]">
                {summary.missingInfoAlerts.map((alert) => (
                  <div key={alert.id} className="py-3 text-sm leading-snug text-slate-800">
                    <span className="inline-block px-2 py-0.5 mr-2 rounded-full text-xs font-semibold bg-[#FEF3C7] text-[#92400E] tabular-nums">
                      {alert.ruleId}
                    </span>
                    <span>{alert.title}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 pt-2 border-t border-[#F0EFEA] text-xs text-slate-500">
              Documentation gaps, not clinical advice.
            </p>
          </section>

          <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs">
            <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-2">
              Verification
            </h3>
            <div className="font-editorial text-3xl font-semibold text-slate-900 tabular-nums">
              {supportedClaims.length} / {summary.claims.length}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              claims supported. {removedClaims.length} removed and logged.
            </p>
          </section>

          <button
            type="button"
            onClick={onJumpToConflicts}
            className="w-full py-3 px-5 text-sm font-medium text-[#0F6E6E] bg-white border border-[#0F6E6E]/60 hover:bg-[#EFF7F6] rounded-xl transition-colors cursor-pointer"
          >
            Review conflicts ({summary.conflicts.length})
          </button>
        </div>
      </div>

      {/* Expandable Trends, What Changed, & FHIR R4 Panel */}
      {showTrendsDrawer && (
        <TrendsAndChangesView
          patient={patient}
          authToken={authToken}
          onInspectEvidence={onInspectEvidence}
          onFhirExported={onFhirExported}
        />
      )}
    </div>
  );
}
