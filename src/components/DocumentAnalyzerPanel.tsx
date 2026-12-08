import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FileUp,
  Loader2,
  MessageSquare,
  Presentation,
  Send,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import { authFetch } from '../utils/apiClient';

interface StructuredEntity {
  category: string;
  label: string;
  value: string;
}

interface MetricFigure {
  metricName: string;
  value: string;
  context: string;
}

interface ActionItem {
  task: string;
  owner: string;
  priority: string;
}

interface DocumentAnalysisPayload {
  documentTitle: string;
  documentCategory: string;
  executiveSummary: string;
  keyPoints: string[];
  structuredEntities: StructuredEntity[];
  metricsAndFigures: MetricFigure[];
  actionItems: ActionItem[];
}

interface QaTurn {
  id: string;
  role: 'user' | 'model';
  content: string;
}

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
};

function resolveClientMime(file: File): string {
  const explicit = file.type?.trim().toLowerCase();
  if (explicit && Object.values(MIME_BY_EXT).includes(explicit)) return explicit;
  const extMatch = file.name.toLowerCase().match(/(\.[a-z0-9]+)$/);
  return (extMatch && MIME_BY_EXT[extMatch[1]]) || explicit || 'application/octet-stream';
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file bytes.'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DocumentAnalyzerPanel: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    fileBase64: string;
    fileUri?: string | null;
  } | null>(null);
  const [focusPrompt, setFocusPrompt] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<DocumentAnalysisPayload | null>(null);
  const [uploadMethod, setUploadMethod] = useState<'inlineData' | 'filesApi' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [qaHistory, setQaHistory] = useState<QaTurn[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [isAsking, setIsAsking] = useState(false);

  const ingestFile = async (file: File) => {
    const resolvedMime = resolveClientMime(file);
    if (!Object.values(MIME_BY_EXT).includes(resolvedMime)) {
      setErrorMsg(
        'Please upload a PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, TXT, or Markdown file.'
      );
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('File exceeds the 25 MB maximum upload limit.');
      return;
    }

    try {
      const fileBase64 = await readAsDataUrl(file);
      setSelectedFile({
        fileName: file.name,
        mimeType: resolvedMime,
        sizeBytes: file.size,
        fileBase64,
        fileUri: null,
      });
      setAnalysis(null);
      setUploadMethod(null);
      setQaHistory([]);
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to read selected file.');
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await ingestFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await ingestFile(file);
  };

  const handleAnalyze = async () => {
    if (!selectedFile || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const res = await authFetch('/api/gemini/analyze-document', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'analyze',
          fileName: selectedFile.fileName,
          mimeType: selectedFile.mimeType,
          fileBase64: selectedFile.fileUri ? undefined : selectedFile.fileBase64,
          fileUri: selectedFile.fileUri || undefined,
          focusPrompt,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Analysis returned HTTP ${res.status}`);
      }

      setAnalysis(data.analysis as DocumentAnalysisPayload);
      setUploadMethod(data.uploadMethod || 'inlineData');
      if (data.fileUri) {
        setSelectedFile((prev) => (prev ? { ...prev, fileUri: data.fileUri } : prev));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to analyze document.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAskQuestion = async (e?: React.FormEvent, presetQuestion?: string) => {
    if (e) e.preventDefault();
    const qText = (presetQuestion ?? questionInput).trim();
    if (!selectedFile || !qText || isAsking) return;

    const userTurn: QaTurn = {
      id: `q-${Date.now()}`,
      role: 'user',
      content: qText,
    };
    const nextHistory = [...qaHistory, userTurn];
    setQaHistory(nextHistory);
    setQuestionInput('');
    setIsAsking(true);
    setErrorMsg(null);

    try {
      const res = await authFetch('/api/gemini/analyze-document', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'qa',
          fileName: selectedFile.fileName,
          mimeType: selectedFile.mimeType,
          fileBase64: selectedFile.fileUri ? undefined : selectedFile.fileBase64,
          fileUri: selectedFile.fileUri || undefined,
          question: qText,
          history: qaHistory.slice(-6).map((t) => ({ role: t.role, content: t.content })),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Q&A returned HTTP ${res.status}`);
      }

      if (data.fileUri) {
        setSelectedFile((prev) => (prev ? { ...prev, fileUri: data.fileUri } : prev));
      }

      setQaHistory((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'model',
          content: data.answer || 'No answer returned.',
        },
      ]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to answer document question.');
    } finally {
      setIsAsking(false);
    }
  };

  const renderFileTypeIcon = (mime: string) => {
    if (mime.includes('spreadsheet')) return <FileSpreadsheet className="w-5 h-5 text-emerald-400" />;
    if (mime.includes('presentation')) return <Presentation className="w-5 h-5 text-amber-400" />;
    return <FileText className="w-5 h-5 text-sky-400" />;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-neutral-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-white tracking-tight">
                Analyze Docs &amp; Files
              </h1>
              <span className="px-2 py-0.5 rounded border border-amber-400/30 bg-amber-400/10 text-amber-300 text-[11px] font-mono">
                gemini-4-hydrogen
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-1">
              Upload PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) files to summarize, extract structured data, and ask grounded questions.
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 bg-rose-950/35 border border-rose-800/60 rounded-xl text-xs text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Upload + Controls */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
            isDragging
              ? 'border-amber-400 bg-amber-400/5'
              : 'border-neutral-800 bg-neutral-950/70 hover:border-neutral-700'
          }`}
        >
          {selectedFile ? (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-left">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center shrink-0">
                  {renderFileTypeIcon(selectedFile.mimeType)}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {selectedFile.fileName}
                  </div>
                  <div className="text-[11px] font-mono text-neutral-400 truncate">
                    {selectedFile.mimeType} · {formatBytes(selectedFile.sizeBytes)}
                    {uploadMethod ? ` · via ${uploadMethod}` : ''}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-lg text-xs text-neutral-200 cursor-pointer">
                  Replace File
                  <input
                    type="file"
                    accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.json"
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setAnalysis(null);
                    setQaHistory([]);
                  }}
                  className="p-1.5 text-neutral-400 hover:text-rose-400 cursor-pointer"
                  title="Clear file"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-neutral-900 border border-neutral-800 text-amber-400 flex items-center justify-center mx-auto">
                <FileUp className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">
                  Drag and drop a document here, or choose a file
                </div>
                <div className="text-[11px] text-neutral-400 mt-1 font-mono">
                  Supports .pdf, .docx, .xlsx, .pptx (plus .csv, .txt, .md up to 25 MB)
                </div>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg cursor-pointer transition-colors">
                <FileUp className="w-3.5 h-3.5" />
                <span>Select File</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.json"
                  onChange={handleFileInputChange}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={focusPrompt}
            onChange={(e) => setFocusPrompt(e.target.value)}
            placeholder="Optional extraction focus (e.g. rigging loads, budget line items, deliverables, or dates)..."
            className="flex-1 bg-neutral-950 border border-neutral-800 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={!selectedFile || isAnalyzing}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing File...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Extract &amp; Summarize</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Results & Grounded Q&A */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Structured Analysis Column */}
        <div className="xl:col-span-7 space-y-5">
          {!analysis ? (
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-12 text-center space-y-2">
              <Table2 className="w-8 h-8 text-neutral-700 mx-auto" />
              <div className="text-xs font-medium text-neutral-300">
                No structured extraction yet
              </div>
              <p className="text-[11px] text-neutral-500 max-w-sm mx-auto">
                Upload a PDF, Word, Excel, or PowerPoint document and click Extract &amp; Summarize, or jump directly to asking grounded questions on the right.
              </p>
            </div>
          ) : (
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-800 pb-4">
                <div>
                  <span className="px-2 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-[10px] font-mono uppercase">
                    {analysis.documentCategory}
                  </span>
                  <h2 className="text-base font-bold text-white mt-2">
                    {analysis.documentTitle}
                  </h2>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase text-neutral-400">
                  Executive Summary
                </div>
                <p className="text-xs text-neutral-200 leading-relaxed bg-neutral-950 border border-neutral-800 rounded-lg p-3.5">
                  {analysis.executiveSummary}
                </p>
              </div>

              {analysis.keyPoints?.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase text-neutral-400">
                    Key Points
                  </div>
                  <ul className="space-y-1.5">
                    {analysis.keyPoints.map((pt, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs text-neutral-200 bg-neutral-950 border border-neutral-800/80 rounded-lg px-3 py-2"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.metricsAndFigures?.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase text-neutral-400">
                    Extracted Metrics &amp; Figures
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {analysis.metricsAndFigures.map((m, idx) => (
                      <div
                        key={idx}
                        className="bg-neutral-950 border border-neutral-800 rounded-lg p-3"
                      >
                        <div className="text-[11px] text-neutral-400">{m.metricName}</div>
                        <div className="text-sm font-bold text-amber-400 font-mono mt-0.5 tabular-nums">
                          {m.value}
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-1">{m.context}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {analysis.structuredEntities?.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase text-neutral-400">
                    Structured Data Entities
                  </div>
                  <div className="border border-neutral-800 rounded-lg overflow-hidden divide-y divide-neutral-800">
                    {analysis.structuredEntities.map((ent, idx) => (
                      <div
                        key={idx}
                        className="px-3 py-2 bg-neutral-950 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-sky-400 uppercase">
                            [{ent.category}]
                          </span>
                          <span className="font-medium text-neutral-300">{ent.label}</span>
                        </div>
                        <span className="font-mono text-white">{ent.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {analysis.actionItems?.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase text-neutral-400">
                    Action Items
                  </div>
                  <div className="space-y-1.5">
                    {analysis.actionItems.map((act, idx) => (
                      <div
                        key={idx}
                        className="bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="text-neutral-200">{act.task}</span>
                        <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono">
                          <span className="text-neutral-400">{act.owner}</span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-400/10 border border-amber-400/30 text-amber-300">
                            {act.priority}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Grounded File Q&A Column */}
        <div className="xl:col-span-5">
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col h-[560px]">
            <div className="px-4 py-3 border-b border-neutral-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-bold text-white">Ask File Questions</span>
              </div>
              <span className="text-[10px] font-mono text-neutral-400">
                Grounded in upload
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {qaHistory.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-3 px-4">
                  <p className="text-xs text-neutral-400">
                    {selectedFile
                      ? `Ask specific questions about "${selectedFile.fileName}".`
                      : 'Upload a file to unlock grounded document Q&A.'}
                  </p>
                  {selectedFile && (
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {[
                        'Summarize all key deliverables and dates.',
                        'List all pricing totals, fees, or budget caps.',
                        'What technical risks or missing requirements exist?',
                      ].map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void handleAskQuestion(undefined, prompt)}
                          className="px-2.5 py-1.5 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-[11px] text-neutral-300 cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                qaHistory.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      turn.role === 'user'
                        ? 'bg-amber-400/15 border border-amber-400/30 text-amber-100 ml-6'
                        : 'bg-neutral-950 border border-neutral-800 text-neutral-200 mr-4'
                    }`}
                  >
                    <div className="text-[10px] font-mono uppercase text-neutral-400 mb-1">
                      {turn.role === 'user' ? 'You' : 'Gemini Document Analyst'}
                    </div>
                    {turn.content}
                  </div>
                ))
              )}

              {isAsking && (
                <div className="bg-neutral-950 border border-neutral-800 rounded-lg px-3.5 py-2.5 text-xs text-neutral-400 flex items-center gap-2 mr-4">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  <span>Reading file and grounding response...</span>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => void handleAskQuestion(e)}
              className="p-3 border-t border-neutral-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                disabled={!selectedFile || isAsking}
                placeholder={
                  selectedFile
                    ? 'Ask a question grounded in this file...'
                    : 'Upload a file first...'
                }
                className="flex-1 bg-neutral-950 border border-neutral-800 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!selectedFile || !questionInput.trim() || isAsking}
                className="p-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg cursor-pointer disabled:opacity-50"
                title="Ask Question"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
