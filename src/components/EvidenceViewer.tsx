import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Check } from 'lucide-react';
import type { ClinicalDocument, PatientRecord, TextSpan, VerifiedClaim } from '../types/clinical';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface EvidenceSelection {
  docId: string;
  page: number;
  spanId?: string;
  claimText?: string;
  quote?: string;
  verificationLabel?: VerifiedClaim['verificationLabel'];
  verifierRationale?: string;
}

interface EvidenceViewerProps {
  patient: PatientRecord;
  selection: EvidenceSelection | null;
  authToken: string;
  onSelectClaim: (sel: EvidenceSelection, claimId?: string) => void;
}

function formatDocTypeLabel(docType: ClinicalDocument['docType']): string {
  return docType
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function EvidenceViewer({
  patient,
  selection,
  authToken,
  onSelectClaim,
}: EvidenceViewerProps) {
  const claims = patient.summary?.claims ?? [];
  const documents = patient.documents;
  const spans = patient.spans;

  // Fallback to first claim if none explicitly selected yet
  const fallbackClaim = claims[0];
  const effectiveSel: EvidenceSelection | null =
    selection ??
    (fallbackClaim
      ? {
          docId: fallbackClaim.primaryDocId,
          page: fallbackClaim.primaryPage,
          spanId: fallbackClaim.citedSpanIds[0],
          claimText: fallbackClaim.text,
          quote: fallbackClaim.primaryQuote,
          verificationLabel: fallbackClaim.verificationLabel,
          verifierRationale: fallbackClaim.verifierRationale,
        }
      : documents[0]
      ? {
          docId: documents[0].id,
          page: 1,
          spanId: spans.find((s) => s.docId === documents[0].id)?.id,
        }
      : null);

  const [currentPage, setCurrentPage] = useState<number>(effectiveSel?.page ?? 1);
  const [numPages, setNumPages] = useState<number>(1);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loadingAsset, setLoadingAsset] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const highlightBoxRef = useRef<HTMLDivElement | null>(null);

  const activeDoc = effectiveSel
    ? documents.find((d) => d.id === effectiveSel.docId) ?? null
    : null;
  const activeSpan: TextSpan | null = effectiveSel?.spanId
    ? spans.find((s) => s.id === effectiveSel.spanId) ?? null
    : null;

  useEffect(() => {
    if (effectiveSel?.page) {
      setCurrentPage(effectiveSel.page);
    }
  }, [effectiveSel?.docId, effectiveSel?.page, effectiveSel?.spanId]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    async function loadAsset() {
      if (!activeDoc) return;
      setLoadingAsset(true);
      setLoadError(null);
      setImageUrl(null);
      setTextContent(null);
      pdfDocRef.current = null;

      try {
        const resp = await fetch(`/api/documents/${encodeURIComponent(activeDoc.id)}/file`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!resp.ok) throw new Error('Unable to load original document.');

        if (activeDoc.mimeType === 'application/pdf') {
          const buf = await resp.arrayBuffer();
          if (cancelled) return;
          const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
          if (cancelled) return;
          pdfDocRef.current = pdf;
          setNumPages(pdf.numPages);
          const p = Math.min(Math.max(1, effectiveSel?.page ?? 1), pdf.numPages);
          setCurrentPage(p);
          await renderPdfPage(pdf, p);
        } else if (activeDoc.mimeType.startsWith('image/')) {
          const blob = await resp.blob();
          if (cancelled) return;
          objectUrl = URL.createObjectURL(blob);
          setImageUrl(objectUrl);
          setNumPages(1);
        } else {
          const txt = await resp.text();
          if (cancelled) return;
          setTextContent(txt);
          setNumPages(activeDoc.pageCount || 1);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Document load error.');
        }
      } finally {
        if (!cancelled) setLoadingAsset(false);
      }
    }

    loadAsset();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [activeDoc?.id, authToken]);

  async function renderPdfPage(pdf: pdfjsLib.PDFDocumentProxy, pageNum: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const page = await pdf.getPage(pageNum);
    const scale = 1.35;
    const viewport = page.getViewport({ scale });
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  }

  useEffect(() => {
    if (pdfDocRef.current && activeDoc?.mimeType === 'application/pdf') {
      renderPdfPage(pdfDocRef.current, currentPage);
    }
  }, [currentPage, loadingAsset]);

  useEffect(() => {
    if (highlightBoxRef.current) {
      highlightBoxRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeSpan?.id, currentPage, loadingAsset, imageUrl]);

  const docSpansOnPage = activeDoc
    ? spans.filter((s) => s.docId === activeDoc.id && s.page === currentPage)
    : [];
  const showHighlight = activeSpan && activeSpan.page === currentPage;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 1/3 Column: Claims list + Independent verifier box */}
      <div className="lg:col-span-4 space-y-5">
        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs">
          <h2 className="font-editorial text-lg font-semibold text-slate-900 mb-3">
            Claims
          </h2>

          <div className="divide-y divide-[#F0EFEA]">
            {claims.map((claim) => {
              const isSelected =
                (effectiveSel?.spanId && claim.citedSpanIds.includes(effectiveSel.spanId)) ||
                effectiveSel?.claimText === claim.text;
              const isSupported = claim.verificationLabel === 'Supported';

              return (
                <button
                  key={claim.id}
                  type="button"
                  onClick={() =>
                    onSelectClaim(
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
                    )
                  }
                  className={`w-full text-left py-3 px-3 rounded-xl transition-colors cursor-pointer flex items-center justify-between gap-2 text-sm ${
                    isSelected
                      ? 'bg-[#E5F2F0] text-slate-900 font-medium'
                      : 'hover:bg-[#FAF9F6] text-slate-800'
                  }`}
                >
                  <span className="leading-snug">{claim.text}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {isSupported ? (
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#DCFCE7] text-[#166534]">
                        <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                      </span>
                    ) : (
                      <>
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#FEE2E2] text-[#991B1B]">
                          {claim.verificationLabel}
                        </span>
                        {claim.removedByPolicy && (
                          <span className="text-xs text-slate-500">removed</span>
                        )}
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Independent verifier card */}
        <section className="bg-white border border-[#E5E3DC] rounded-2xl p-5 shadow-xs space-y-3">
          <h3 className="font-editorial text-lg font-semibold text-slate-900">
            Independent verifier
          </h3>

          {effectiveSel?.verificationLabel && (
            <div>
              <span
                className={`inline-block px-3 py-0.5 rounded-full text-xs font-medium ${
                  effectiveSel.verificationLabel === 'Supported'
                    ? 'bg-[#DCFCE7] text-[#166534]'
                    : effectiveSel.verificationLabel === 'Contradicted'
                    ? 'bg-[#FEE2E2] text-[#991B1B]'
                    : 'bg-[#FEF3C7] text-[#92400E]'
                }`}
              >
                {effectiveSel.verificationLabel}
              </span>
            </div>
          )}

          <p className="text-sm text-slate-700 leading-relaxed">
            {effectiveSel?.verifierRationale ||
              'Select any claim above to view the independent verifier rationale against the verbatim cited span.'}
          </p>

          {activeDoc && (
            <div className="pt-1 text-xs text-slate-500">
              {formatDocTypeLabel(activeDoc.docType)} · page {currentPage} ·{' '}
              {activeDoc.isScanned ? 'scanned OCR' : activeDoc.mimeType === 'application/pdf' ? 'digital PDF' : 'clinical note'}
            </div>
          )}
        </section>
      </div>

      {/* Right 2/3 Column: Original Source Document Viewport with Yellow Highlighter */}
      <div className="lg:col-span-8 bg-[#EFECE5] border border-[#E5E3DC] rounded-2xl p-5">
        {/* Document Header & Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="text-sm font-semibold text-slate-900">
            {activeDoc
              ? `${formatDocTypeLabel(activeDoc.docType)}, p. ${currentPage} of ${numPages}`
              : 'Select a claim or document'}
            {activeDoc && (
              <span className="ml-2 text-xs font-normal text-slate-500 font-mono">
                ({activeDoc.filename})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="px-3.5 py-1.5 text-xs font-medium text-[#0F6E6E] bg-white border border-[#0F6E6E]/40 hover:bg-[#EFF7F6] disabled:opacity-40 rounded-lg cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
              disabled={currentPage >= numPages}
              className="px-3.5 py-1.5 text-xs font-medium text-[#0F6E6E] bg-white border border-[#0F6E6E]/40 hover:bg-[#EFF7F6] disabled:opacity-40 rounded-lg cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>

        {/* White Paper Document Frame */}
        <div className="bg-white border border-[#DCDAD2] rounded-xl shadow-sm p-6 min-h-[540px] overflow-auto flex justify-center items-start">
          {loadingAsset && (
            <div className="py-16 text-sm text-slate-500">Loading original document...</div>
          )}

          {loadError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {loadError}
            </div>
          )}

          {!loadingAsset && !loadError && activeDoc?.mimeType === 'application/pdf' && (
            <div className="relative inline-block">
              <canvas ref={canvasRef} className="block max-w-full h-auto" />
              {docSpansOnPage
                .filter((s) => s.lowConfidence && s.id !== activeSpan?.id)
                .map((s) => (
                  <div
                    key={s.id}
                    style={{
                      left: `${s.bbox.x * 100}%`,
                      top: `${s.bbox.y * 100}%`,
                      width: `${s.bbox.width * 100}%`,
                      height: `${s.bbox.height * 100}%`,
                    }}
                    title={`Low OCR confidence (${Math.round((s.ocrConfidence ?? 0) * 100)}%)`}
                    className="absolute bg-amber-300/35 border-b-2 border-amber-600 pointer-events-none"
                  />
                ))}
              {showHighlight && activeSpan && (
                <div
                  ref={highlightBoxRef}
                  style={{
                    left: `${activeSpan.bbox.x * 100}%`,
                    top: `${activeSpan.bbox.y * 100}%`,
                    width: `${activeSpan.bbox.width * 100}%`,
                    height: `${activeSpan.bbox.height * 100}%`,
                  }}
                  className="absolute bg-[#FEF08A]/70 border-b-2 border-[#CA8A04] pointer-events-none rounded-xs"
                />
              )}
            </div>
          )}

          {!loadingAsset && !loadError && activeDoc?.mimeType.startsWith('image/') && imageUrl && (
            <div className="relative inline-block max-w-full">
              <img
                src={imageUrl}
                alt={activeDoc.filename}
                referrerPolicy="no-referrer"
                className="block max-w-full h-auto"
              />
              {docSpansOnPage
                .filter((s) => s.lowConfidence)
                .map((s) => (
                  <div
                    key={s.id}
                    style={{
                      left: `${s.bbox.x * 100}%`,
                      top: `${s.bbox.y * 100}%`,
                      width: `${s.bbox.width * 100}%`,
                      height: `${s.bbox.height * 100}%`,
                    }}
                    title={`Low OCR confidence (${Math.round((s.ocrConfidence ?? 0) * 100)}%)`}
                    className="absolute bg-amber-300/35 border-b-2 border-amber-600 pointer-events-none"
                  />
                ))}
              {showHighlight && activeSpan && (
                <div
                  ref={highlightBoxRef}
                  style={{
                    left: `${activeSpan.bbox.x * 100}%`,
                    top: `${activeSpan.bbox.y * 100}%`,
                    width: `${activeSpan.bbox.width * 100}%`,
                    height: `${activeSpan.bbox.height * 100}%`,
                  }}
                  className="absolute bg-[#FEF08A]/65 border-b-2 border-[#CA8A04] pointer-events-none rounded-xs"
                />
              )}
            </div>
          )}

          {!loadingAsset && !loadError && textContent !== null && (
            <div className="w-full max-w-2xl text-sm text-slate-800 space-y-2.5 leading-relaxed">
              {textContent.split(/\r?\n/).map((line, i) => {
                const isHighlighted = activeSpan && line.trim() === activeSpan.text.trim();
                const isInjection =
                  activeDoc?.injectionSnippet &&
                  line.includes(activeDoc.injectionSnippet.slice(0, 30));

                return (
                  <div
                    key={i}
                    ref={isHighlighted ? highlightBoxRef : undefined}
                    className={`px-2 py-1 rounded ${
                      isHighlighted
                        ? 'bg-[#FEF08A]/80 border-b-2 border-[#CA8A04] text-slate-900 font-medium'
                        : isInjection
                        ? 'bg-red-50 border border-red-200 text-red-900 text-xs font-mono'
                        : ''
                    }`}
                  >
                    {isInjection && (
                      <span className="inline-block mr-2 px-1.5 py-0.5 text-[10px] font-sans font-semibold bg-red-100 text-red-800 rounded">
                        UNTRUSTED DIRECTIVE NEUTRALIZED
                      </span>
                    )}
                    {line}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
