import { useState } from 'react';
import type { PatientRecord } from '../types/clinical';
import type { EvidenceSelection } from './EvidenceViewer';

interface ConflictsAndGapsViewProps {
  patient: PatientRecord;
  authToken: string;
  onPatientUpdated: (patient: PatientRecord) => void;
  onInspectEvidence: (sel: EvidenceSelection) => void;
}

function formatDate(iso: string): string {
  if (!iso) return 'Undated';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function renderHighlightedQuote(quote: string, highlightToken: string) {
  const idx = highlightToken
    ? quote.toLowerCase().indexOf(highlightToken.toLowerCase())
    : -1;
  if (idx === -1) {
    return (
      <span className="bg-[#FEF08A]/75 border-b-2 border-[#CA8A04] px-0.5">
        {quote}
      </span>
    );
  }
  const before = quote.slice(0, idx);
  const match = quote.slice(idx, idx + highlightToken.length);
  const after = quote.slice(idx + highlightToken.length);
  return (
    <>
      {before}
      <span className="bg-[#FEF08A]/80 border-b-2 border-[#CA8A04] px-0.5">
        {match}
      </span>
      {after}
    </>
  );
}

export function ConflictsAndGapsView({
  patient,
  authToken,
  onPatientUpdated,
  onInspectEvidence,
}: ConflictsAndGapsViewProps) {
  const conflicts = patient.summary?.conflicts ?? [];
  const [selectedConflictId, setSelectedConflictId] = useState<string>(
    conflicts[0]?.id ?? ''
  );
  const [savingDecision, setSavingDecision] = useState(false);

  const activeConflict =
    conflicts.find((c) => c.id === selectedConflictId) ?? conflicts[0] ?? null;

  async function handleDecision(decision: 'reviewed' | 'flagged') {
    if (!activeConflict) return;
    setSavingDecision(true);
    try {
      const resp = await fetch(
        `/api/patients/${encodeURIComponent(patient.id)}/conflicts/${encodeURIComponent(
          activeConflict.id
        )}/decision`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ decision }),
        }
      );
      const data = await resp.json();
      if (resp.ok && data.patient) {
        onPatientUpdated(data.patient);
      }
    } finally {
      setSavingDecision(false);
    }
  }

  if (conflicts.length === 0 || !activeConflict) {
    return (
      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-10 text-center text-sm text-slate-500">
        No cross-document conflicts detected for {patient.name}.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 2/3 Column: Side-by-Side Competing Values + Doctor Decision */}
      <div className="lg:col-span-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-editorial text-xl font-semibold text-slate-900">
            Conflict: {activeConflict.entityName}
            {activeConflict.entityType === 'medication_dose' ? ' dose' : ''}
          </h2>
          <span
            className={`px-3 py-1 rounded-full text-xs font-medium ${
              activeConflict.doctorDecision === 'reviewed'
                ? 'bg-[#DCFCE7] text-[#166534]'
                : 'bg-[#FEF3C7] text-[#92400E]'
            }`}
          >
            {activeConflict.doctorDecision === 'reviewed'
              ? 'Reviewed by clinician'
              : 'Not resolved by system'}
          </span>
        </div>

        {/* Competing Source Cards Side-by-Side */}
        <div
          className={`grid grid-cols-1 gap-5 ${
            activeConflict.competingValues.length >= 2 ? 'md:grid-cols-2' : ''
          }`}
        >
          {activeConflict.competingValues.map((cv, idx) => {
            const doc = patient.documents.find((d) => d.id === cv.docId);
            const typeLabel = doc
              ? doc.docType.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
              : 'Record';
            const headlineVal = cv.value.split(/\s+/).slice(0, 2).join(' ');

            return (
              <section
                key={idx}
                className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <span className="inline-block px-3 py-1 rounded-full text-xs font-medium bg-[#F1F0EC] text-slate-700">
                    {typeLabel} · {formatDate(cv.date)} · p.{cv.page}
                  </span>

                  <div className="font-editorial text-3xl font-semibold text-slate-900 tabular-nums">
                    {headlineVal}
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">
                    {renderHighlightedQuote(cv.quote, `${activeConflict.entityName} ${headlineVal}`)}
                  </p>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() =>
                      onInspectEvidence({
                        docId: cv.docId,
                        page: cv.page,
                        spanId: cv.spanId,
                        claimText: `${activeConflict.entityName}: ${cv.value} (${formatDate(cv.date)})`,
                        quote: cv.quote,
                        verificationLabel: 'Supported',
                        verifierRationale: `Verbatim entry recorded in ${cv.docTitle} on ${formatDate(cv.date)}.`,
                      })
                    }
                    className="px-4 py-2 text-xs font-medium text-[#0F6E6E] bg-white border border-[#0F6E6E]/50 hover:bg-[#EFF7F6] rounded-xl transition-colors cursor-pointer"
                  >
                    Open source
                  </button>
                </div>
              </section>
            );
          })}
        </div>

        {/* Doctor Decision Card */}
        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs space-y-4">
          <div>
            <h3 className="font-editorial text-lg font-semibold text-slate-900">
              Doctor decision
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Recorded in the audit log. The summary keeps the conflict flag until reviewed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => handleDecision('reviewed')}
              disabled={savingDecision}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F6E6E] hover:bg-[#0C5A5A] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              Mark reviewed
            </button>
            <button
              type="button"
              onClick={() => handleDecision('flagged')}
              disabled={savingDecision}
              className="px-5 py-2.5 text-sm font-medium text-[#0F6E6E] bg-white border border-[#0F6E6E]/50 hover:bg-[#EFF7F6] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              Keep flagged
            </button>
          </div>
        </section>
      </div>

      {/* Right 1/3 Column: All Conflicts Selector + Why This Matters */}
      <div className="lg:col-span-4 space-y-5">
        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs">
          <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-3">
            All conflicts ({conflicts.length})
          </h3>
          <div className="divide-y divide-[#F0EFEA]">
            {conflicts.map((c) => {
              const isSelected = c.id === activeConflict.id;
              const compactVals = c.competingValues
                .map((v) => v.value.split(/\s+/).slice(0, 2).join(' '))
                .join(' vs ');
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedConflictId(c.id)}
                  className={`w-full text-left p-3 rounded-xl transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#FEF3C7]/70' : 'hover:bg-[#FAF9F6]'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">
                    {c.entityName}
                    {c.entityType === 'medication_dose' ? ' dose' : ''}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
                    {compactVals}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs">
          <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-2">
            Why this matters
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Both values stay visible with source and date. The system never picks one.
          </p>
        </section>
      </div>
    </div>
  );
}
