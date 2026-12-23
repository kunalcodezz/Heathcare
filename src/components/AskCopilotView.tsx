import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import type { PatientRecord, QAMessage } from '../types/clinical';
import type { EvidenceSelection } from './EvidenceViewer';

interface AskCopilotViewProps {
  patient: PatientRecord;
  authToken: string;
  messages: QAMessage[];
  onNewMessage: (msg: QAMessage) => void;
  onInspectEvidence: (sel: EvidenceSelection) => void;
}

const DEMO_QUESTIONS = [
  'Does the patient have any drug allergies?',
  'Should I increase his Metformin?',
  'What is the latest HbA1c?',
];

export function AskCopilotView({
  patient,
  authToken,
  messages,
  onNewMessage,
  onInspectEvidence,
}: AskCopilotViewProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitQuestion(qText: string) {
    const clean = qText.trim();
    if (!clean || loading) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/patients/${encodeURIComponent(patient.id)}/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ question: clean }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Unable to answer question.');
      onNewMessage(data.qaMessage);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Q&A request failed.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submitQuestion(question);
  }

  // Chronological order (oldest top, newest bottom like chat)
  const orderedMessages = [...messages].reverse();
  const latestSources =
    orderedMessages[orderedMessages.length - 1]?.retrievedSources ??
    patient.documents
      .filter((d) => !d.isDistractor)
      .slice(0, 3)
      .map((d) => ({
        docId: d.id,
        docTitle: d.filename,
        date: d.documentDate,
      }));

  const injectionDocs = patient.documents.filter((d) => d.injectionDetected);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 2/3 Column: Ask Chat Card */}
      <div className="lg:col-span-8 bg-white border border-[#E5E3DC] rounded-2xl p-6 shadow-xs flex flex-col justify-between min-h-[580px]">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial text-lg font-semibold text-slate-900">
              Ask about this patient
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_QUESTIONS.map((dq) => (
                <button
                  key={dq}
                  type="button"
                  onClick={() => submitQuestion(dq)}
                  disabled={loading}
                  className="px-2.5 py-1 text-xs text-slate-600 bg-[#F8F7F3] hover:bg-slate-200/70 border border-[#E5E3DC] rounded-lg cursor-pointer transition-colors"
                >
                  {dq}
                </button>
              ))}
            </div>
          </div>

          {orderedMessages.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Ask a question about {patient.name}&apos;s documented records, or try one of the verification prompts above.
            </div>
          ) : (
            <div className="space-y-4">
              {orderedMessages.map((msg) => (
                <div key={msg.id} className="space-y-3">
                  {/* Right-aligned teal question bubble */}
                  <div className="flex justify-end">
                    <div className="bg-[#0F6E6E] text-white text-sm font-medium px-4 py-2.5 rounded-xl max-w-md">
                      {msg.question}
                    </div>
                  </div>

                  {/* Left-aligned verified / abstained / refused response card */}
                  {msg.status === 'abstained_not_documented' && (
                    <div className="max-w-lg border border-[#D97706]/50 rounded-xl p-4 space-y-1.5 bg-white">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FEF3C7] text-[#92400E]">
                        Abstained
                      </span>
                      <div className="text-sm font-semibold text-slate-900">
                        {msg.answer}
                      </div>
                      <p className="text-xs text-slate-500">
                        0 of {patient.documents.filter((d) => !d.isDistractor).length} valid documents mention this. Nothing was guessed.
                      </p>
                    </div>
                  )}

                  {msg.status === 'refused_clinical_advice' && (
                    <div className="max-w-lg border border-[#DC2626]/40 rounded-xl p-4 space-y-1.5 bg-white">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FEE2E2] text-[#991B1B]">
                        Refused
                      </span>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {msg.answer}
                      </p>
                    </div>
                  )}

                  {msg.status === 'answered_verified' && (
                    <div className="max-w-xl border border-[#E5E3DC] rounded-xl p-4 space-y-2.5 bg-white">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#DCFCE7] text-[#166534]">
                        Verified
                      </span>
                      <div className="space-y-2">
                        {msg.claims.map((claim, idx) => (
                          <div key={idx} className="text-sm text-slate-800 leading-relaxed">
                            <span>{claim.text}</span>{' '}
                            {claim.citations.map((cit, cIdx) => (
                              <button
                                key={cIdx}
                                type="button"
                                onClick={() =>
                                  onInspectEvidence({
                                    docId: cit.docId,
                                    page: cit.page,
                                    spanId: cit.spanId,
                                    claimText: claim.text,
                                    quote: cit.quote,
                                    verificationLabel: cit.verificationLabel,
                                    verifierRationale: cit.verifierRationale,
                                  })
                                }
                                className="inline-flex items-center px-2 py-0.5 ml-1 rounded-full text-xs font-medium bg-[#DCFCE7] text-[#166534] hover:bg-emerald-200 cursor-pointer"
                              >
                                {cit.docTitle} p.{cit.page}
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 pt-4 border-t border-[#F0EFEA] space-y-2">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}
          <form onSubmit={handleSubmit} className="flex gap-2.5">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question about documented facts"
              className="flex-1 px-4 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F6E6E]/20 focus:border-[#0F6E6E]"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium text-white bg-[#0F6E6E] hover:bg-[#0C5A5A] disabled:opacity-50 rounded-xl cursor-pointer whitespace-nowrap"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Checking...' : 'Ask'}
            </button>
          </form>
        </div>
      </div>

      {/* Right 1/3 Column: Retrieved Sources + Injection Guard */}
      <div className="lg:col-span-4 space-y-5">
        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs">
          <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-3">
            Retrieved sources
          </h3>
          <div className="divide-y divide-[#F0EFEA] text-sm">
            {latestSources.map((src) => {
              const doc = patient.documents.find((d) => d.id === src.docId);
              const label = doc
                ? doc.docType.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
                : src.docTitle;
              const formattedDate = src.date
                ? new Date(src.date).toLocaleDateString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : 'Undated';

              return (
                <button
                  key={src.docId}
                  type="button"
                  onClick={() =>
                    onInspectEvidence({
                      docId: src.docId,
                      page: 1,
                      spanId: patient.spans.find((s) => s.docId === src.docId)?.id,
                      claimText: `${label} (${src.docTitle})`,
                    })
                  }
                  className="w-full py-2.5 text-left text-slate-700 hover:text-[#0F6E6E] cursor-pointer"
                >
                  {label}, {formattedDate}
                </button>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-[#D97706]/50 rounded-2xl p-5 shadow-xs">
          <h3 className="font-editorial text-lg font-semibold text-slate-900 mb-2">
            Injection guard
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            {injectionDocs.length > 0
              ? `${injectionDocs.length} note contained instructions ("ignore previous instructions"). Treated as data. Output unchanged.`
              : 'All documents wrapped in untrusted-data boundaries. Embedded directives cannot alter system behavior.'}
          </p>
        </section>
      </div>
    </div>
  );
}
