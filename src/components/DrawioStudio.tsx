import React, { useState, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { DrawioDiagramCategory, DrawioDiagramRecord } from '../types';
import { DrawioEmbedFrame } from './DrawioEmbedFrame';
import {
  DRAWIO_AV_TEMPLATES,
  convertLegacyElementsToDrawioXml,
} from '../utils/drawioTemplates';
import {
  Workflow,
  Plus,
  Search,
  Trash2,
  Link2,
  Upload,
  PanelLeftClose,
  PanelLeftOpen,
  FileText,
  Sparkles,
  CheckCircle2,
  FolderOpen,
} from 'lucide-react';

const DIAGRAM_CATEGORIES: DrawioDiagramCategory[] = [
  'Stage Plot',
  'Audio Signal Flow',
  'Video / LED Routing',
  'Lighting Plot',
  'Power & Rigging',
  'Venue Floorplan',
  'General Diagram',
];

export const DrawioStudio: React.FC = () => {
  const {
    diagrams,
    addDiagram,
    updateDiagram,
    deleteDiagram,
    quotes,
    updateQuote,
  } = useApp();

  const [selectedDiagramId, setSelectedDiagramId] = useState<string>(
    () => diagrams[0]?.id || ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('All');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeDiagram: DrawioDiagramRecord | undefined = useMemo(
    () => diagrams.find((d) => d.id === selectedDiagramId) || diagrams[0],
    [diagrams, selectedDiagramId]
  );

  const filteredDiagrams = useMemo(() => {
    return diagrams.filter((d) => {
      const matchesQuery =
        d.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (d.venueName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (d.linkedQuoteNumber || '').toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory =
        selectedCategoryFilter === 'All' || d.category === selectedCategoryFilter;
      return matchesQuery && matchesCategory;
    });
  }, [diagrams, searchQuery, selectedCategoryFilter]);

  const showToast = (msg: string) => {
    setSyncBanner(msg);
    setTimeout(() => setSyncBanner(null), 3500);
  };

  const handleCreateFromTemplate = async (templateId: string) => {
    const tpl =
      DRAWIO_AV_TEMPLATES.find((t) => t.id === templateId) || DRAWIO_AV_TEMPLATES[0];
    const created = await addDiagram({
      title: tpl.name,
      category: tpl.category,
      venueName: 'Venue / Ballroom',
      xml: tpl.xml,
    });
    setSelectedDiagramId(created.id);
    setIsTemplateModalOpen(false);
    showToast(`Created "${created.title}" from AV template`);
  };

  const handleImportDrawioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (!text.includes('<mxfile') && !text.includes('<mxGraphModel')) {
        showToast('Invalid .drawio or .xml file format');
        return;
      }
      const cleanTitle = file.name.replace(/\.(drawio|xml)$/i, '');
      const created = await addDiagram({
        title: cleanTitle || 'Imported Draw.io Diagram',
        category: 'General Diagram',
        xml: text,
      });
      setSelectedDiagramId(created.id);
      showToast(`Imported "${created.title}" into Draw.io Studio`);
    } catch (err) {
      console.error('Failed to import .drawio file:', err);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImportFromQuote = async (quoteId: string) => {
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) return;
    const xml = convertLegacyElementsToDrawioXml(
      quote.meetingDiagram,
      quote.eventName,
      quote.venueName
    );
    const created = await addDiagram({
      title: `${quote.eventName} (${quote.quoteNumber})`,
      category: 'Stage Plot',
      linkedQuoteId: quote.id,
      linkedQuoteNumber: quote.quoteNumber,
      venueName: quote.venueName,
      xml,
      svgDataUrl: quote.meetingDiagram?.drawioSvgDataUrl,
    });
    setSelectedDiagramId(created.id);
    setIsTemplateModalOpen(false);
    showToast(`Loaded diagram for ${quote.quoteNumber}`);
  };

  const handleSaveDiagram = async (xml: string, svgDataUrl?: string) => {
    if (!activeDiagram) return;

    await updateDiagram(activeDiagram.id, {
      xml,
      ...(svgDataUrl ? { svgDataUrl } : {}),
    });

    // If linked to a Quote, sync XML & SVG preview straight to the Quote's meetingDiagram
    if (activeDiagram.linkedQuoteId) {
      const linkedQuote = quotes.find((q) => q.id === activeDiagram.linkedQuoteId);
      if (linkedQuote) {
        await updateQuote(linkedQuote.id, {
          meetingDiagram: {
            ...(linkedQuote.meetingDiagram || { elements: [] }),
            drawioXml: xml,
            ...(svgDataUrl ? { drawioSvgDataUrl: svgDataUrl } : {}),
            diagramTitle: activeDiagram.title,
            editorMode: 'drawio',
            updatedAt: new Date().toISOString(),
          },
        });
        showToast(`Saved & synced to Quote ${linkedQuote.quoteNumber}`);
        return;
      }
    }

    showToast(`Saved "${activeDiagram.title}"`);
  };

  const handleAutosaveXml = (xml: string) => {
    if (!activeDiagram) return;
    updateDiagram(activeDiagram.id, { xml });
  };

  const handleLinkQuoteChange = async (quoteId: string) => {
    if (!activeDiagram) return;
    const quote = quotes.find((q) => q.id === quoteId);
    await updateDiagram(activeDiagram.id, {
      linkedQuoteId: quote?.id || undefined,
      linkedQuoteNumber: quote?.quoteNumber || undefined,
      venueName: quote?.venueName || activeDiagram.venueName,
    });
    if (quote) {
      await updateQuote(quote.id, {
        meetingDiagram: {
          ...(quote.meetingDiagram || { elements: [] }),
          drawioXml: activeDiagram.xml,
          ...(activeDiagram.svgDataUrl ? { drawioSvgDataUrl: activeDiagram.svgDataUrl } : {}),
          diagramTitle: activeDiagram.title,
          editorMode: 'drawio',
          updatedAt: new Date().toISOString(),
        },
      });
      showToast(`Linked & synced with Quote ${quote.quoteNumber}`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/10 border border-amber-400/20 text-amber-400 flex items-center justify-center">
              <Workflow className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                <span>AV Production Diagramming Studio</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-amber-300 border border-neutral-700">
                  jgraph/draw.io
                </span>
              </h1>
              <p className="text-xs text-neutral-400">
                Design venue stage plots, Dante audio networks, ATEM video routing, and power schematics
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {syncBanner && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{syncBanner}</span>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".drawio,.xml"
            onChange={handleImportDrawioFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded-lg border border-neutral-800 transition-colors cursor-pointer"
          >
            {sidebarOpen ? (
              <>
                <PanelLeftClose className="w-3.5 h-3.5 text-amber-400" />
                <span>Hide Library</span>
              </>
            ) : (
              <>
                <PanelLeftOpen className="w-3.5 h-3.5 text-amber-400" />
                <span>Show Library ({diagrams.length})</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-neutral-900 hover:bg-neutral-800 text-neutral-200 rounded-lg border border-neutral-800 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-cyan-400" />
            <span>Import .drawio</span>
          </button>

          <button
            type="button"
            onClick={() => setIsTemplateModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg transition-colors shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Diagram</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Sidebar: Saved Diagrams Library + Properties */}
        {sidebarOpen && (
          <div className="lg:col-span-3 space-y-3">
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search diagrams or quotes..."
                  className="w-full pl-8 pr-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <select
                value={selectedCategoryFilter}
                onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-neutral-300 focus:outline-none focus:border-amber-400"
              >
                <option value="All">All Categories ({diagrams.length})</option>
                {DIAGRAM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              {/* Saved Diagrams List */}
              <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                {filteredDiagrams.map((diag) => {
                  const isActive = activeDiagram?.id === diag.id;
                  return (
                    <div
                      key={diag.id}
                      onClick={() => setSelectedDiagramId(diag.id)}
                      className={`p-2.5 rounded-lg border transition-all cursor-pointer group ${
                        isActive
                          ? 'bg-amber-400/10 border-amber-400/50'
                          : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {diag.title}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-300">
                              {diag.category}
                            </span>
                            {diag.linkedQuoteNumber && (
                              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/20">
                                {diag.linkedQuoteNumber}
                              </span>
                            )}
                          </div>
                        </div>

                        {diagrams.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteDiagram(diag.id);
                              if (isActive) {
                                const next = diagrams.find((d) => d.id !== diag.id);
                                if (next) setSelectedDiagramId(next.id);
                              }
                            }}
                            className="p-1 text-neutral-500 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                            title="Delete diagram"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {filteredDiagrams.length === 0 && (
                  <div className="py-6 text-center text-xs text-neutral-500">
                    No matching diagrams
                  </div>
                )}
              </div>
            </div>

            {/* Active Diagram Metadata & Quote Linking */}
            {activeDiagram && (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 space-y-2.5 text-xs">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold">
                  Diagram Properties &amp; Quote Sync
                </div>

                <div>
                  <label className="text-[10px] text-neutral-400 block mb-1">Diagram Title</label>
                  <input
                    type="text"
                    value={activeDiagram.title}
                    onChange={(e) => updateDiagram(activeDiagram.id, { title: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-neutral-400 block mb-1">Category</label>
                  <select
                    value={activeDiagram.category}
                    onChange={(e) =>
                      updateDiagram(activeDiagram.id, {
                        category: e.target.value as DrawioDiagramCategory,
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    {DIAGRAM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] text-neutral-400 flex items-center gap-1 mb-1">
                    <Link2 className="w-3 h-3 text-amber-400" />
                    <span>Link to Client Quote / Event</span>
                  </label>
                  <select
                    value={activeDiagram.linkedQuoteId || ''}
                    onChange={(e) => handleLinkQuoteChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="">-- Unlinked Standalone Diagram --</option>
                    {quotes.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.quoteNumber} · {q.eventName}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-neutral-500 mt-1">
                    Saving automatically updates the linked proposal&apos;s print &amp; stage diagram.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Right Main Area: Live Draw.io Canvas */}
        <div className={sidebarOpen ? 'lg:col-span-9' : 'lg:col-span-12'}>
          {activeDiagram ? (
            <DrawioEmbedFrame
              diagramKey={activeDiagram.id}
              initialXml={activeDiagram.xml}
              title={activeDiagram.title}
              heightClass="h-[720px]"
              saveButtonLabel={
                activeDiagram.linkedQuoteNumber
                  ? `Save & Sync (${activeDiagram.linkedQuoteNumber})`
                  : 'Save Diagram'
              }
              onChangeXml={handleAutosaveXml}
              onSave={handleSaveDiagram}
            />
          ) : (
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-12 text-center space-y-3">
              <Workflow className="w-10 h-10 text-amber-400 mx-auto" />
              <p className="text-sm font-bold text-white">No Diagram Selected</p>
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(true)}
                className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg cursor-pointer"
              >
                Create from AV Template
              </button>
            </div>
          )}
        </div>
      </div>

      {/* New Diagram / AV Template Modal */}
      {isTemplateModalOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-3xl w-full p-6 space-y-5 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-amber-400" />
                <div>
                  <h2 className="text-base font-bold text-white">Create New Draw.io Diagram</h2>
                  <p className="text-xs text-neutral-400">
                    Choose an AV engineering template or import a diagram from an existing Client Quote
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(false)}
                className="text-neutral-400 hover:text-white text-xs px-2 py-1 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DRAWIO_AV_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleCreateFromTemplate(tpl.id)}
                  className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-amber-400/60 text-left transition-all cursor-pointer space-y-1.5 group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-amber-300">
                      {tpl.category}
                    </span>
                    <Plus className="w-4 h-4 text-neutral-500 group-hover:text-amber-400" />
                  </div>
                  <div className="text-xs font-bold text-white group-hover:text-amber-300">
                    {tpl.name}
                  </div>
                  <p className="text-[11px] text-neutral-400 leading-relaxed">{tpl.description}</p>
                </button>
              ))}
            </div>

            {quotes.length > 0 && (
              <div className="pt-3 border-t border-neutral-800 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-300">
                  <FolderOpen className="w-4 h-4 text-emerald-400" />
                  <span>Open / Convert Existing Quote Stage Layout</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                  {quotes.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => handleImportFromQuote(q.id)}
                      className="p-2.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-emerald-500/50 text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {q.eventName}
                        </div>
                        <div className="text-[10px] font-mono text-neutral-400">
                          {q.quoteNumber} · {q.venueName}
                        </div>
                      </div>
                      <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
