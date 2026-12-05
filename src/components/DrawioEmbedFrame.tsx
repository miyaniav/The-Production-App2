import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Save,
  Download,
  Maximize2,
  Minimize2,
  Loader2,
  CheckCircle2,
  FileCode2,
  Image as ImageIcon,
  Sun,
  Moon,
  Workflow,
  Link2,
  Eye,
  Pencil,
  X,
} from 'lucide-react';

interface DrawioEmbedFrameProps {
  /** Unique identifier of the currently loaded diagram so switching diagrams reloads the iframe canvas */
  diagramKey: string;
  /** Initial XML (<mxfile>...</mxfile>) to load into Draw.io */
  initialXml: string;
  /** Document title shown in Draw.io & used for downloaded filenames */
  title?: string;
  /** Called whenever Draw.io autosaves XML edits */
  onChangeXml?: (xml: string) => void;
  /** Called when user explicitly saves (Cmd/Ctrl+S or toolbar Save button), receiving both XML and crisp SVG preview */
  onSave?: (xml: string, svgDataUrl?: string) => void;
  /** Called if user clicks Exit in Draw.io */
  onExit?: () => void;
  /** CSS height class for the iframe container in full inline editor mode */
  heightClass?: string;
  /** Optional custom label for the primary save button */
  saveButtonLabel?: string;
  /** Compact mode hides redundant header chrome when embedded tightly */
  compact?: boolean;
}

const DEFAULT_BLANK_MXFILE =
  '<mxfile host="app.diagrams.net"><diagram id="page-1" name="Page-1"><mxGraphModel dx="1000" dy="600" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';

export const DrawioEmbedFrame: React.FC<DrawioEmbedFrameProps> = ({
  diagramKey,
  initialXml,
  title = 'AV Production Diagram',
  onChangeXml,
  onSave,
  onExit,
  heightClass = 'h-[640px]',
  saveButtonLabel = 'Save Diagram',
  compact = false,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [embedMode, setEmbedMode] = useState<'viewer' | 'editor'>('viewer');
  const [externalUrlInput, setExternalUrlInput] = useState<string>('');
  const [activeExternalUrl, setActiveExternalUrl] = useState<string>('');
  const [isReady, setIsReady] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [uiTheme, setUiTheme] = useState<'dark' | 'kennedy'>('dark');
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Refs to avoid stale closures in window message handler
  const latestXmlRef = useRef<string>(initialXml || DEFAULT_BLANK_MXFILE);
  const loadedKeyRef = useRef<string>(diagramKey);
  const pendingActionRef = useRef<'save' | 'download-svg' | 'download-png' | null>(null);
  const onChangeXmlRef = useRef(onChangeXml);
  const onSaveRef = useRef(onSave);
  const onExitRef = useRef(onExit);
  const titleRef = useRef(title);

  onChangeXmlRef.current = onChangeXml;
  onSaveRef.current = onSave;
  onExitRef.current = onExit;
  titleRef.current = title;

  const postToDrawio = useCallback((payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.postMessage(JSON.stringify(payload), '*');
    }
  }, []);

  // Reload diagram when diagramKey changes
  useEffect(() => {
    if (diagramKey !== loadedKeyRef.current) {
      loadedKeyRef.current = diagramKey;
      latestXmlRef.current = initialXml || DEFAULT_BLANK_MXFILE;
      setIsDirty(false);
      if (embedMode === 'editor' && isReady) {
        postToDrawio({
          action: 'load',
          xml: latestXmlRef.current,
          autosave: 1,
          title,
        });
      } else if (embedMode === 'viewer') {
        setIsReady(false);
      }
    }
  }, [diagramKey, initialXml, title, isReady, embedMode, postToDrawio]);

  // Listen to Draw.io JSON postMessage events (used in inline editor mode)
  useEffect(() => {
    if (embedMode !== 'editor') return;

    const handleMessage = (evt: MessageEvent) => {
      if (!iframeRef.current || evt.source !== iframeRef.current.contentWindow) {
        return;
      }
      if (typeof evt.data !== 'string' || evt.data.length === 0) return;

      let msg: any;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }

      if (!msg || !msg.event) return;

      if (msg.event === 'configure') {
        postToDrawio({
          action: 'configure',
          config: {
            defaultVertexStyle: {
              fontFamily: 'Inter, Helvetica, Arial, sans-serif',
            },
          },
        });
      } else if (msg.event === 'init') {
        setIsReady(true);
        postToDrawio({
          action: 'load',
          xml: latestXmlRef.current,
          autosave: 1,
          title: titleRef.current,
        });
      } else if (msg.event === 'autosave') {
        if (msg.xml) {
          latestXmlRef.current = msg.xml;
          setIsDirty(true);
          onChangeXmlRef.current?.(msg.xml);
        }
      } else if (msg.event === 'save') {
        if (msg.xml) {
          latestXmlRef.current = msg.xml;
        }
        pendingActionRef.current = 'save';
        setIsSaving(true);
        postToDrawio({
          action: 'export',
          format: 'svg',
          xml: msg.xml || latestXmlRef.current,
          spinKey: 'export',
        });
      } else if (msg.event === 'export') {
        const exportedData: string | undefined = msg.data;
        const exportedXml: string = msg.xml || latestXmlRef.current;
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        setIsSaving(false);

        if (action === 'download-svg' && exportedData) {
          triggerDownload(exportedData, `${slugify(titleRef.current)}.svg`);
        } else if (action === 'download-png' && exportedData) {
          triggerDownload(exportedData, `${slugify(titleRef.current)}.png`);
        } else {
          latestXmlRef.current = exportedXml;
          setIsDirty(false);
          setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          onSaveRef.current?.(exportedXml, exportedData);
        }
      } else if (msg.event === 'exit') {
        onExitRef.current?.();
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [embedMode, postToDrawio]);

  const handleSaveClick = () => {
    if (embedMode !== 'editor' || !isReady) return;
    pendingActionRef.current = 'save';
    setIsSaving(true);
    postToDrawio({
      action: 'export',
      format: 'svg',
      spin: 'Saving diagram...',
    });
  };

  const handleDownloadDrawioXml = () => {
    const blob = new Blob([latestXmlRef.current], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `${slugify(title)}.drawio`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadExport = (format: 'svg' | 'png') => {
    if (embedMode !== 'editor' || !isReady) return;
    pendingActionRef.current = format === 'svg' ? 'download-svg' : 'download-png';
    postToDrawio({
      action: 'export',
      format,
      spin: `Exporting ${format.toUpperCase()}...`,
    });
  };

  const handleThemeSwitch = (nextTheme: 'dark' | 'kennedy') => {
    if (nextTheme === uiTheme) return;
    setIsReady(false);
    setUiTheme(nextTheme);
  };

  const handleModeSwitch = (nextMode: 'viewer' | 'editor') => {
    if (nextMode === embedMode) return;
    setIsReady(false);
    setEmbedMode(nextMode);
  };

  const handleApplyExternalUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = externalUrlInput.trim();
    setIsReady(false);
    setActiveExternalUrl(trimmed);
  };

  const handleClearExternalUrl = () => {
    setExternalUrlInput('');
    setIsReady(false);
    setActiveExternalUrl('');
  };

  const iframeSrc = useMemo(() => {
    if (embedMode === 'viewer') {
      const hashFragment = activeExternalUrl
        ? `#U${encodeURIComponent(activeExternalUrl)}`
        : `#R${encodeURIComponent(initialXml || latestXmlRef.current || DEFAULT_BLANK_MXFILE)}`;
      return `https://viewer.diagrams.net/?edit=_blank&layers=1&nav=1${hashFragment}`;
    }

    return `https://embed.diagrams.net/?embed=1&proto=json&spin=1&libraries=1&saveAndExit=0&noExitBtn=1&ui=${uiTheme}`;
  }, [embedMode, activeExternalUrl, initialXml, uiTheme]);

  return (
    <div
      className={`flex flex-col bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden shadow-xl ${
        isFullscreen ? 'fixed inset-3 z-50 h-auto' : ''
      }`}
    >
      {/* Top Integration Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-neutral-900 border-b border-neutral-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="p-1.5 rounded-lg bg-amber-400/10 border border-amber-400/20 text-amber-400 shrink-0">
            <Workflow className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white truncate">{title}</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700 shrink-0">
                {embedMode === 'viewer' ? 'viewer.diagrams.net' : 'embed.diagrams.net'}
              </span>
            </div>
            {!compact && (
              <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                {embedMode === 'viewer' ? (
                  <span className="flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-3 h-3" />
                    {activeExternalUrl
                      ? 'Editable Viewer · External #U URL'
                      : 'Editable Viewer · Layers & Nav Enabled'}
                  </span>
                ) : !isReady ? (
                  <span className="flex items-center gap-1 text-amber-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Initializing diagrams.net editor...
                  </span>
                ) : isSaving ? (
                  <span className="flex items-center gap-1 text-amber-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Syncing XML &amp; SVG preview...
                  </span>
                ) : isDirty ? (
                  <span className="text-amber-300">Auto-synced XML · Click Save to update SVG preview</span>
                ) : (
                  <span className="flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-3 h-3" />
                    {lastSavedAt ? `Synced at ${lastSavedAt}` : 'diagrams.net Editor Ready'}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Viewer vs Inline Editor Mode Switch */}
          <div className="flex items-center bg-neutral-950 p-0.5 rounded-lg border border-neutral-800 text-[11px]">
            <button
              type="button"
              onClick={() => handleModeSwitch('viewer')}
              className={`flex items-center gap-1 px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                embedMode === 'viewer'
                  ? 'bg-neutral-800 text-amber-400'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
              title="Use viewer.diagrams.net with edit=_blank, layers, and nav"
            >
              <Eye className="w-3 h-3" />
              <span>Viewer</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('editor')}
              className={`flex items-center gap-1 px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                embedMode === 'editor'
                  ? 'bg-neutral-800 text-amber-400'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
              title="Open inline diagrams.net editor with live XML/SVG sync"
            >
              <Pencil className="w-3 h-3" />
              <span>Inline Editor</span>
            </button>
          </div>

          {/* Optional External Diagram URL (#U) Input in Viewer Mode */}
          {embedMode === 'viewer' && !compact && (
            <form onSubmit={handleApplyExternalUrl} className="flex items-center gap-1">
              <div className="relative flex items-center">
                <Link2 className="w-3 h-3 text-neutral-500 absolute left-2 pointer-events-none" />
                <input
                  type="url"
                  value={externalUrlInput}
                  onChange={(e) => setExternalUrlInput(e.target.value)}
                  placeholder="https://... (#U diagram URL)"
                  className="w-44 sm:w-52 pl-6 pr-6 py-1 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px] text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400 font-mono"
                />
                {externalUrlInput && (
                  <button
                    type="button"
                    onClick={handleClearExternalUrl}
                    title="Clear external URL"
                    className="absolute right-1.5 text-neutral-500 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="px-2 py-1 text-[11px] font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg border border-neutral-700 transition-colors cursor-pointer"
              >
                Load URL
              </button>
            </form>
          )}

          {embedMode === 'editor' && (
            <button
              type="button"
              onClick={() => handleThemeSwitch(uiTheme === 'dark' ? 'kennedy' : 'dark')}
              title="Toggle Draw.io Dark / Light Canvas UI"
              className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg border border-neutral-700 transition-colors cursor-pointer"
            >
              {uiTheme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light UI</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-blue-400" />
                  <span className="hidden sm:inline">Dark UI</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadDrawioXml}
            title="Download editable .drawio file"
            className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg border border-neutral-700 transition-colors cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">.drawio</span>
          </button>

          {embedMode === 'editor' && (
            <>
              <button
                type="button"
                onClick={() => handleDownloadExport('svg')}
                disabled={!isReady}
                title="Export SVG vector graphic"
                className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg border border-neutral-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">SVG</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadExport('png')}
                disabled={!isReady}
                title="Export PNG image"
                className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg border border-neutral-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                <span className="hidden sm:inline">PNG</span>
              </button>

              {onSave && (
                <button
                  type="button"
                  onClick={handleSaveClick}
                  disabled={!isReady || isSaving}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{saveButtonLabel}</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            title={isFullscreen ? 'Exit Fullscreen' : 'Expand Fullscreen'}
            className="p-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg border border-neutral-700 transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Diagrams.net Iframe Viewport */}
      <div
        className={`relative w-full bg-neutral-950 ${
          isFullscreen ? 'flex-1' : embedMode === 'viewer' ? 'h-[400px]' : heightClass
        }`}
      >
        {!isReady && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-neutral-950/90 text-neutral-300 gap-2 pointer-events-none">
            <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
            <p className="text-xs font-semibold">
              {embedMode === 'viewer'
                ? 'Loading viewer.diagrams.net...'
                : 'Loading diagrams.net Editor...'}
            </p>
          </div>
        )}
        <iframe
          key={`${embedMode}-${uiTheme}-${embedMode === 'viewer' ? `${diagramKey}-${activeExternalUrl}` : 'editor'}`}
          ref={iframeRef}
          src={iframeSrc}
          title={`Diagrams.net - ${title}`}
          onLoad={() => {
            if (embedMode === 'viewer') {
              setIsReady(true);
            }
          }}
          style={{
            width: '100%',
            height: isFullscreen ? '100%' : embedMode === 'viewer' ? '400px' : '100%',
            border: 0,
          }}
          className="block"
          allow="clipboard-read; clipboard-write"
        />
      </div>
    </div>
  );
};

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'av-diagram'
  );
}

function triggerDownload(dataUrlOrBlobUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrlOrBlobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
