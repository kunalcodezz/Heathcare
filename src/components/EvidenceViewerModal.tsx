import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { ClinicalDocument, TextSpan, VerificationLabel } from '../types/clinical';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface EvidenceTarget {
  docId: string;
  page?: number;
  spanId?: string;
  claimText?: string;
  quote?: string;
  verificationLabel?: VerificationLabel;
  verifierRationale?: string;
}

interface EvidenceViewerModalProps {
  target: EvidenceTarget;
  documents: ClinicalDocument[];
  spans: TextSpan[];
  onClose: () => void;
}

export function EvidenceViewerModal({
  target,
  documents,
  spans,
  onClose,
}: EvidenceViewerModalProps) {
  const doc = documents.find((d) => d.id === target.docId);
  const docSpans = spans.filter((s) => s.docId === target.docId);
  const matchedSpan = target.spanId
    ? docSpans.find((s) => s.id === target.spanId)
    : target.quote
    ? docSpans.find((s) => s.text.toLowerCase().includes(target.quote!.toLowerCase().slice(0, 24)))
    : undefined;

  const initialPage = target.page ?? matchedSpan?.page ?? 1;
  const [pageNum, setPageNum] = useState(Math.max(1, initialPage));
  const [totalPages, setTotalPages] = useState(doc?.pageCount ?? 1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasDims, setCanvasDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    setPageNum(Math.max(1, target.page ?? matchedSpan?.page ?? 1));
  }, [target.docId, target.page, matchedSpan?.page]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function loadFile() {
      if (!doc) {
        setError('Source document could not be found.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      setImageUrl(null);
      setTextContent(null);
      setPdfDoc(null);

      try {
        const resp = await authFetch(`/api/documents/${doc.id}/file`);
        if (!resp.ok) {
          throw new Error('Could not load original document file.');
        }
        const blob = await resp.blob();
        if (!active) return;

        if (doc.mimeType === 'application/pdf' || doc.filename.toLowerCase().endsWith('.pdf')) {
          const buf = await blob.arrayBuffer();
          const task = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
          loadingTask = task;
          const pdf = await task.promise;
          if (!active) {
            await task.destroy();
            return;
          }
          setPdfDoc(pdf);
          setTotalPages(pdf.numPages);
          setPageNum((p) => Math.min(Math.max(1, p), pdf.numPages));
        } else if (doc.mimeType.startsWith('image/')) {
          objectUrl = URL.createObjectURL(blob);
          setImageUrl(objectUrl);
          setTotalPages(1);
          setPageNum(1);
        } else {
          const txt = await blob.text();
          setTextContent(txt);
          setTotalPages(1);
          setPageNum(1);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to preview document.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadFile();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (loadingTask) {
        loadingTask.destroy().catch(() => {});
      }
    };
  }, [doc]);

  useEffect(() => {
    let cancelled = false;
    async function renderPage() {
      if (!pdfDoc || !canvasRef.current) return;
      try {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.35 });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx || cancelled) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        setCanvasDims({ w: viewport.width, h: viewport.height });
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to render PDF page.');
        }
      }
    }
    renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum]);

  const activePageSpans = docSpans.filter((s) => s.page === pageNum);
  const highlightSpan =
    matchedSpan && matchedSpan.page === pageNum
      ? matchedSpan
      : target.quote
      ? activePageSpans.find((s) => s.text.toLowerCase().includes(target.quote!.toLowerCase().slice(0, 20)))
      : undefined;

  const verificationBadge = () => {
    const label = target.verificationLabel;
    if (!label) return null;
    if (label === 'Supported') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Supported
        </span>
      );
    }
    if (label === 'Contradicted') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          <XCircle className="w-3.5 h-3.5" />
          Contradicted
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
        <AlertTriangle className="w-3.5 h-3.5" />
        Not Found
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-6xl h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 truncate">
                Evidence Viewer · {doc?.filename ?? 'Document'}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {doc?.documentDate ? `Document date: ${doc.documentDate}` : 'Date not recorded'}
              {' · '}
              Page {pageNum} of {totalPages}
              {doc?.isScanned && doc.ocrQualityAvg !== undefined
                ? ` · Scanned OCR avg ${Math.round(doc.ocrQualityAvg * 100)}%`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {totalPages > 1 && (
              <div className="inline-flex items-center gap-1 border border-slate-200 rounded-lg p-0.5 bg-slate-50">
                <button
                  type="button"
                  disabled={pageNum <= 1}
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-md hover:bg-white disabled:opacity-40 cursor-pointer"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-4 h-4 text-slate-700" />
                </button>
                <span className="px-2 text-xs font-mono text-slate-700 tabular-nums">
                  {pageNum}/{totalPages}
                </span>
                <button
                  type="button"
                  disabled={pageNum >= totalPages}
                  onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-md hover:bg-white disabled:opacity-40 cursor-pointer"
                  aria-label="Next page"
                >
                  <ChevronRight className="w-4 h-4 text-slate-700" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label="Close evidence viewer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Claim & Verification Panel */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 p-5 overflow-y-auto bg-slate-50/50 space-y-5">
            {target.verificationLabel && (
              <div>
                <p className="text-xs font-medium text-slate-500 mb-2">Independent Verification</p>
                {verificationBadge()}
                {target.verifierRationale && (
                  <p className="mt-2.5 text-xs text-slate-700 leading-relaxed">
                    {target.verifierRationale}
                  </p>
                )}
              </div>
            )}

            {target.claimText && (
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <p className="text-xs font-medium text-slate-500 mb-1">Summary Statement</p>
                <p className="text-sm font-medium text-slate-900 leading-relaxed">{target.claimText}</p>
              </div>
            )}

            {(highlightSpan?.text || target.quote) && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                <p className="text-xs font-medium text-amber-800 mb-1">Highlighted Source Passage</p>
                <p className="text-xs font-mono text-amber-950 leading-relaxed">
                  &ldquo;{highlightSpan?.text ?? target.quote}&rdquo;
                </p>
                {highlightSpan?.lowConfidence && (
                  <p className="mt-2 text-[11px] font-medium text-amber-900 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    Low OCR confidence ({Math.round((highlightSpan.ocrConfidence ?? 0.65) * 100)}%) — verify manually against scan
                  </p>
                )}
              </div>
            )}

            {doc?.injectionDetected && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
                <div className="font-semibold flex items-center gap-1.5 mb-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
                  Prompt-injection directive neutralized
                </div>
                <p className="text-[11px] leading-relaxed">
                  Embedded instruction text was treated strictly as untrusted data and excluded from summarization and Q&A.
                </p>
              </div>
            )}
          </div>

          {/* Right: Original Document Canvas / Image / Text */}
          <div className="lg:col-span-8 bg-slate-200/70 overflow-auto p-6 flex items-start justify-center">
            {loading ? (
              <div className="py-20 text-sm text-slate-600">Loading original unmodified document…</div>
            ) : error ? (
              <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 max-w-md">
                {error}
              </div>
            ) : pdfDoc ? (
              <div className="relative bg-white shadow-md rounded-sm overflow-hidden">
                <canvas ref={canvasRef} className="block max-w-full h-auto" />
                {highlightSpan && canvasDims.w > 0 && (
                  <div
                    className="absolute pointer-events-none rounded-[2px] border border-amber-500/90 bg-yellow-300/40"
                    style={{
                      left: `${highlightSpan.bbox.x * 100}%`,
                      top: `${highlightSpan.bbox.y * 100}%`,
                      width: `${Math.max(highlightSpan.bbox.width, 0.25) * 100}%`,
                      height: `${Math.max(highlightSpan.bbox.height, 0.032) * 100}%`,
                    }}
                  />
                )}
              </div>
            ) : imageUrl ? (
              <div className="relative bg-white shadow-md rounded-sm overflow-hidden max-w-full">
                <img src={imageUrl} alt={doc?.filename ?? 'Scanned document'} className="block max-w-full h-auto" />
                {highlightSpan && (
                  <div
                    className="absolute pointer-events-none rounded-[2px] border-2 border-amber-500 bg-yellow-300/35"
                    style={{
                      left: `${highlightSpan.bbox.x * 100}%`,
                      top: `${highlightSpan.bbox.y * 100}%`,
                      width: `${Math.max(highlightSpan.bbox.width, 0.25) * 100}%`,
                      height: `${Math.max(highlightSpan.bbox.height, 0.04) * 100}%`,
                    }}
                  />
                )}
              </div>
            ) : (
              <div className="w-full max-w-2xl bg-white shadow-md rounded-lg p-8 font-mono text-xs leading-6 text-slate-800 whitespace-pre-wrap">
                {(textContent ?? doc?.rawText ?? '').split(/\r?\n/).map((line, i) => {
                  const isHit = Boolean(
                    highlightSpan && line.toLowerCase().includes(highlightSpan.text.toLowerCase().slice(0, 20))
                  );
                  return (
                    <div
                      key={i}
                      className={isHit ? 'bg-yellow-200 border-b border-amber-500 px-1.5 -mx-1.5 rounded-xs' : ''}
                    >
                      {line || ' '}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
