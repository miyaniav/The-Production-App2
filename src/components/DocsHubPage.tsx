import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { USER_GUIDE_CHAPTERS, ENVIRONMENT_VARS_DOC } from '../data/userGuideData';
import {
  API_ENDPOINT_GUIDES,
  ApiEndpointGuide,
  buildOpenApi31Spec,
} from '../data/openApiSpec';
import { USER_ROLE_DEFINITIONS, UserRole } from '../types/roles';
import { APP_ROUTES, navigateToPath } from '../utils/router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Play,
  Search,
  X,
} from 'lucide-react';

export type DocsMode = 'guide' | 'api';

interface DocsHubPageProps {
  initialMode?: DocsMode;
}

const ROLE_ORDER: UserRole[] = [
  'Admin',
  'Production Manager',
  'Warehouse Lead',
  'Lead Engineer',
  'Technician',
  'Finance & Billing',
];

const METHOD_TEXT_COLORS: Record<string, string> = {
  GET: 'text-emerald-400',
  POST: 'text-[#ff4d00]',
  PUT: 'text-amber-300',
  PATCH: 'text-sky-400',
  DELETE: 'text-rose-400',
};

export const DocsHubPage: React.FC<DocsHubPageProps> = ({ initialMode = 'guide' }) => {
  const { currentUser, activeOrgId, activeOrg } = useApp();

  const [mode, setMode] = useState<DocsMode>(initialMode);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(USER_GUIDE_CHAPTERS[0].id);
  const [selectedApiTag, setSelectedApiTag] = useState<string>('All');
  const [snippetLang, setSnippetLang] = useState<'curl' | 'ts'>('curl');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [probeStates, setProbeStates] = useState<
    Record<string, { loading: boolean; status?: number; body?: string; error?: string }>
  >({});

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const handleModeSwitch = (nextMode: DocsMode) => {
    setMode(nextMode);
    setSearchQuery('');
    navigateToPath(nextMode === 'api' ? APP_ROUTES['docs-api'] : APP_ROUTES['docs-user-guide']);
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Clipboard API fallback not needed in HTTPS browser preview
    }
  };

  const handleDownloadOpenApi = () => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : undefined;
    const spec = buildOpenApi31Spec(origin);
    const blob = new Blob([JSON.stringify(spec, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'stagegrid-av-openapi-3.1.json';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handleProbePublicEndpoint = async (endpoint: ApiEndpointGuide) => {
    if (!endpoint.publicTryIt) return;
    setProbeStates((prev) => ({
      ...prev,
      [endpoint.id]: { loading: true },
    }));
    try {
      const res = await fetch(endpoint.path);
      const raw = await res.text();
      let formatted = raw;
      try {
        const parsed = JSON.parse(raw);
        formatted = JSON.stringify(parsed, null, 2);
      } catch {
        // leave plain text
      }
      if (formatted.length > 3600) {
        formatted = `${formatted.slice(0, 3600)}\n... [truncated for preview; download OpenAPI spec for full schema]`;
      }
      setProbeStates((prev) => ({
        ...prev,
        [endpoint.id]: {
          loading: false,
          status: res.status,
          body: formatted,
        },
      }));
    } catch (err: any) {
      setProbeStates((prev) => ({
        ...prev,
        [endpoint.id]: {
          loading: false,
          error: err?.message || 'Unable to reach endpoint.',
        },
      }));
    }
  };

  const apiTags = useMemo(
    () => ['All', ...Array.from(new Set(API_ENDPOINT_GUIDES.map((e) => e.tag)))],
    []
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredChapters = useMemo(() => {
    if (!normalizedQuery) return USER_GUIDE_CHAPTERS;
    return USER_GUIDE_CHAPTERS.filter((chapter) => {
      if (
        chapter.title.toLowerCase().includes(normalizedQuery) ||
        chapter.lead.toLowerCase().includes(normalizedQuery) ||
        chapter.audience.toLowerCase().includes(normalizedQuery)
      ) {
        return true;
      }
      return chapter.sections.some(
        (sec) =>
          sec.heading.toLowerCase().includes(normalizedQuery) ||
          sec.summary.toLowerCase().includes(normalizedQuery) ||
          (sec.steps || []).some((s) => s.toLowerCase().includes(normalizedQuery)) ||
          (sec.details || []).some(
            (d) =>
              d.label.toLowerCase().includes(normalizedQuery) ||
              d.value.toLowerCase().includes(normalizedQuery)
          )
      );
    });
  }, [normalizedQuery]);

  const filteredEndpoints = useMemo(() => {
    return API_ENDPOINT_GUIDES.filter((ep) => {
      if (selectedApiTag !== 'All' && ep.tag !== selectedApiTag) return false;
      if (!normalizedQuery) return true;
      return (
        ep.path.toLowerCase().includes(normalizedQuery) ||
        ep.summary.toLowerCase().includes(normalizedQuery) ||
        ep.description.toLowerCase().includes(normalizedQuery) ||
        ep.tag.toLowerCase().includes(normalizedQuery) ||
        ep.method.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [selectedApiTag, normalizedQuery]);

  const activeChapter = useMemo(() => {
    if (filteredChapters.length === 0) return null;
    return (
      filteredChapters.find((c) => c.id === selectedChapterId) || filteredChapters[0]
    );
  }, [filteredChapters, selectedChapterId]);

  const returnTarget =
    currentUser && activeOrgId
      ? { label: `Open ${activeOrg?.name || 'Workspace'}`, path: APP_ROUTES.dashboard }
      : { label: 'Sign In', path: APP_ROUTES.login };

  return (
    <div className="min-h-screen bg-[#111113] text-neutral-100 flex flex-col font-sans selection:bg-[#ff4d00]/25 selection:text-orange-200">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES.home)}
            className="font-display text-xl font-semibold tracking-tight uppercase text-white hover:text-[#ff4d00] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            STAGEGRID AV
          </button>

          <nav
            aria-label="Documentation Navigation"
            className="hidden md:flex items-center gap-6 text-xs font-medium text-neutral-300"
          >
            <button
              type="button"
              onClick={() => handleModeSwitch('guide')}
              className={`pb-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'guide'
                  ? 'text-white border-b border-[#ff4d00]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              User Guide
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('api')}
              className={`pb-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'api'
                  ? 'text-white border-b border-[#ff4d00]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              API Reference
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.home)}
              className="text-neutral-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(returnTarget.path)}
              className="text-neutral-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {returnTarget.label}
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleDownloadOpenApi}
              className="px-4 py-2 bg-[#ff4d00] hover:bg-[#ff621f] text-white text-xs font-semibold rounded-[4px] transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>OpenAPI 3.1 JSON</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Frame: Left 260px Index Sidebar + Content Reader */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex flex-col lg:flex-row min-w-0">
        {/* Sidebar Navigation */}
        <aside className="lg:w-[272px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#18181b]/40 p-4 sm:p-6 space-y-6">
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => navigateToPath(returnTarget.path)}
              className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{currentUser && activeOrgId ? 'Back to Workspace' : 'Back to Sign In'}</span>
            </button>

            <div className="grid grid-cols-2 gap-1 p-1 bg-[#111113] border border-white/[0.08] rounded-md">
              <button
                type="button"
                onClick={() => handleModeSwitch('guide')}
                className={`py-2 px-2.5 text-xs font-medium rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'guide'
                    ? 'bg-[#18181b] text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                User Guide
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('api')}
                className={`py-2 px-2.5 text-xs font-medium rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'api'
                    ? 'bg-[#18181b] text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                REST API
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  mode === 'guide' ? 'Search workflows & roles...' : 'Search /api paths & tags...'
                }
                aria-label="Search documentation"
                className="w-full pl-8 pr-8 py-2 bg-[#111113] border border-white/[0.08] focus:border-[#ff4d00] rounded-md text-xs text-white placeholder-neutral-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                  className="absolute right-2.5 top-2.5 text-neutral-500 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {mode === 'guide' ? (
            <nav aria-label="User Guide Chapters" className="space-y-1">
              <div className="text-xs font-medium text-neutral-400 pb-2">
                Chapters · <span className="font-mono tabular-nums">{filteredChapters.length}</span>
              </div>
              {filteredChapters.map((ch) => {
                const isActive = activeChapter?.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSelectedChapterId(ch.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-md text-xs transition-colors cursor-pointer flex items-start gap-2.5 ${
                      isActive
                        ? 'bg-[#18181b] text-white border border-white/[0.1]'
                        : 'text-neutral-400 hover:text-white hover:bg-[#18181b]/50 border border-transparent'
                    }`}
                  >
                    <span
                      className={`font-mono tabular-nums shrink-0 ${
                        isActive ? 'text-[#ff4d00]' : 'text-neutral-500'
                      }`}
                    >
                      {ch.number}.
                    </span>
                    <span className="leading-snug">{ch.title}</span>
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav aria-label="API Endpoint Groups" className="space-y-1">
              <div className="text-xs font-medium text-neutral-400 pb-2">
                API Groups ·{' '}
                <span className="font-mono tabular-nums">{API_ENDPOINT_GUIDES.length} routes</span>
              </div>
              {apiTags.map((tag) => {
                const isSelected = selectedApiTag === tag;
                const count =
                  tag === 'All'
                    ? API_ENDPOINT_GUIDES.length
                    : API_ENDPOINT_GUIDES.filter((e) => e.tag === tag).length;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedApiTag(tag)}
                    className={`w-full text-left px-3 py-2 rounded-md text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-[#18181b] text-white border border-white/[0.1]'
                        : 'text-neutral-400 hover:text-white hover:bg-[#18181b]/50 border border-transparent'
                    }`}
                  >
                    <span className="truncate">{tag === 'All' ? 'All Endpoints' : tag}</span>
                    <span className="font-mono text-[11px] tabular-nums text-neutral-500">
                      {count}
                    </span>
                  </button>
                );
              })}
            </nav>
          )}
        </aside>

        {/* Main Documentation Reader */}
        <main className="flex-1 min-w-0 px-4 sm:px-8 lg:px-12 py-8 sm:py-10 space-y-10">
          {mode === 'guide' ? (
            filteredChapters.length === 0 ? (
              <div className="border border-white/[0.08] bg-[#18181b]/50 rounded-lg p-10 text-center space-y-3 max-w-xl">
                <h2 className="text-base font-semibold text-white">No matching guide chapters</h2>
                <p className="text-sm text-neutral-400">
                  No User Guide topics matched "{searchQuery}". Clear your search or browse the REST API reference.
                </p>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="px-4 py-2 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.1] rounded-md text-xs font-medium text-white cursor-pointer"
                  >
                    Clear Search
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('api')}
                    className="px-4 py-2 bg-[#ff4d00] hover:bg-[#ff621f] rounded-md text-xs font-semibold text-white cursor-pointer"
                  >
                    Browse API Reference
                  </button>
                </div>
              </div>
            ) : activeChapter ? (
              <article className="max-w-4xl space-y-10">
                {/* Chapter Hero Header */}
                <header className="space-y-4 pb-8 border-b border-white/[0.08]">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                    <span className="font-mono text-[#ff4d00] tabular-nums">
                      Chapter {activeChapter.number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeChapter.audience}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeChapter.readTime}</span>
                  </div>

                  <h1 className="font-display text-3xl sm:text-4xl font-semibold uppercase tracking-tight text-white text-balance">
                    {activeChapter.title}
                  </h1>

                  <p className="text-[15px] text-neutral-300 leading-relaxed max-w-3xl">
                    {activeChapter.lead}
                  </p>

                  {activeChapter.quickRoute && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => navigateToPath(APP_ROUTES[activeChapter.quickRoute!.route])}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.12] rounded-md text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        <span>{activeChapter.quickRoute.label}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#ff4d00]" />
                      </button>
                    </div>
                  )}
                </header>

                {/* Chapter Sections */}
                <div className="space-y-10 divide-y divide-white/[0.08]">
                  {activeChapter.sections.map((section, idx) => (
                    <section
                      key={section.id}
                      id={section.id}
                      className={idx === 0 ? 'space-y-4' : 'pt-10 space-y-4'}
                    >
                      <h2 className="text-lg font-semibold text-white">{section.heading}</h2>
                      <p className="text-sm text-neutral-300 leading-relaxed max-w-3xl">
                        {section.summary}
                      </p>

                      {section.steps && section.steps.length > 0 && (
                        <ol className="space-y-2.5 pt-2 max-w-3xl">
                          {section.steps.map((step, stepIdx) => (
                            <li
                              key={step}
                              className="flex items-start gap-3 text-sm text-neutral-300 leading-relaxed"
                            >
                              <span className="font-mono text-xs text-[#ff4d00] tabular-nums pt-0.5 shrink-0">
                                {String(stepIdx + 1).padStart(2, '0')}.
                              </span>
                              <span>{step}</span>
                            </li>
                          ))}
                        </ol>
                      )}

                      {section.details && section.details.length > 0 && (
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 pt-2 border-t border-white/[0.06]">
                          {section.details.map((item) => (
                            <div key={item.label} className="space-y-1">
                              <dt className="text-xs font-semibold text-white">{item.label}</dt>
                              <dd className="text-xs text-neutral-400 leading-relaxed">
                                {item.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </section>
                  ))}

                  {/* Live RBAC Capability Matrix in Chapter 02 */}
                  {activeChapter.id === 'rbac-teams' && (
                    <section className="pt-10 space-y-4">
                      <div className="space-y-1">
                        <h2 className="text-lg font-semibold text-white">
                          Permission Matrix Snapshot
                        </h2>
                        <p className="text-xs text-neutral-400">
                          Synchronized directly with workspace RBAC definitions across all 6 roles.
                        </p>
                      </div>
                      <div className="overflow-x-auto border border-white/[0.08] rounded-lg">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-[#18181b] text-neutral-300 border-b border-white/[0.08]">
                            <tr>
                              <th className="py-2.5 px-3 font-semibold">Role</th>
                              <th className="py-2.5 px-3 font-semibold">Department</th>
                              <th className="py-2.5 px-3 font-semibold text-center">Quotes</th>
                              <th className="py-2.5 px-3 font-semibold text-center">Invoices</th>
                              <th className="py-2.5 px-3 font-semibold text-center">Inventory Edit</th>
                              <th className="py-2.5 px-3 font-semibold text-center">Audit Logs</th>
                              <th className="py-2.5 px-3 font-semibold text-center">Manage Team</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.06] text-neutral-300">
                            {ROLE_ORDER.map((roleKey) => {
                              const def = USER_ROLE_DEFINITIONS[roleKey];
                              const p = def.permissions;
                              return (
                                <tr key={roleKey} className="hover:bg-[#18181b]/60">
                                  <td className="py-2.5 px-3 font-medium text-white whitespace-nowrap">
                                    {def.badgeLabel}
                                  </td>
                                  <td className="py-2.5 px-3 text-neutral-400 whitespace-nowrap">
                                    {def.department}
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-mono">
                                    {p.canCreateEditQuotes ? 'Write' : p.canAccessQuotes ? 'Read' : '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-mono">
                                    {p.canRecordPayments ? 'Pay/Write' : p.canAccessInvoices ? 'Read' : '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-mono">
                                    {p.canCreateEditInventory ? 'Yes' : 'Read'}
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-mono">
                                    {p.canExportAuditLogs ? 'Export' : p.canAccessAuditLogs ? 'Read' : '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-mono">
                                    {p.canManageUserRoles ? 'Yes' : '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {/* Server Environment Variables Checklist in Chapter 07 */}
                  {activeChapter.id === 'integrations' && (
                    <section className="pt-10 space-y-4">
                      <div className="space-y-1">
                        <h2 className="text-lg font-semibold text-white">
                          Server Environment Variable Checklist
                        </h2>
                        <p className="text-xs text-neutral-400">
                          Configure secret values exclusively in Settings Secrets or server environment variables—never in client bundles.
                        </p>
                      </div>
                      <div className="overflow-x-auto border border-white/[0.08] rounded-lg">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-[#18181b] text-neutral-300 border-b border-white/[0.08]">
                            <tr>
                              <th className="py-2.5 px-3 font-semibold">Variable Name</th>
                              <th className="py-2.5 px-3 font-semibold">Category</th>
                              <th className="py-2.5 px-3 font-semibold">Required</th>
                              <th className="py-2.5 px-3 font-semibold">Purpose</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.06] text-neutral-300">
                            {ENVIRONMENT_VARS_DOC.map((env) => (
                              <tr key={env.name} className="hover:bg-[#18181b]/60">
                                <td className="py-2.5 px-3 font-mono text-amber-300 whitespace-nowrap">
                                  {env.name}
                                </td>
                                <td className="py-2.5 px-3 text-neutral-400 whitespace-nowrap">
                                  {env.category}
                                </td>
                                <td className="py-2.5 px-3 text-neutral-300 whitespace-nowrap">
                                  {env.required}
                                </td>
                                <td className="py-2.5 px-3 text-neutral-400">{env.purpose}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                </div>

                {/* Chapter Sequential Footer Navigation */}
                <footer className="pt-8 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
                  <div className="text-xs text-neutral-500">
                    StageGrid AV User Documentation
                  </div>
                  <div className="flex items-center gap-3">
                    {(() => {
                      const idx = USER_GUIDE_CHAPTERS.findIndex((c) => c.id === activeChapter.id);
                      const nextChapter =
                        idx >= 0 && idx + 1 < USER_GUIDE_CHAPTERS.length
                          ? USER_GUIDE_CHAPTERS[idx + 1]
                          : null;
                      return nextChapter ? (
                        <button
                          type="button"
                          onClick={() => setSelectedChapterId(nextChapter.id)}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.1] rounded-md text-xs font-medium text-white cursor-pointer"
                        >
                          <span>
                            Next: {nextChapter.number}. {nextChapter.title}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#ff4d00]" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleModeSwitch('api')}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-[#ff4d00] hover:bg-[#ff621f] rounded-md text-xs font-semibold text-white cursor-pointer"
                        >
                          <span>Continue to REST API Reference</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      );
                    })()}
                  </div>
                </footer>
              </article>
            ) : null
          ) : (
            /* API Reference & OpenAPI 3.1 Mode */
            <div className="max-w-5xl space-y-10">
              <header className="space-y-4 pb-8 border-b border-white/[0.08]">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                      <span className="font-mono text-[#ff4d00]">OpenAPI 3.1.0</span>
                      <span aria-hidden="true">·</span>
                      <span>REST JSON Reference</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {API_ENDPOINT_GUIDES.length} Endpoints
                      </span>
                    </div>
                    <h1 className="font-display text-3xl sm:text-4xl font-semibold uppercase tracking-tight text-white text-balance">
                      StageGrid AV REST API Reference
                    </h1>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'openapi-full',
                          JSON.stringify(buildOpenApi31Spec(window.location.origin), null, 2)
                        )
                      }
                      className="px-3.5 py-2 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.1] rounded-[4px] text-xs font-medium text-neutral-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedId === 'openapi-full' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                      <span>{copiedId === 'openapi-full' ? 'Spec Copied' : 'Copy OpenAPI JSON'}</span>
                    </button>
                    <a
                      href="/api/docs/openapi.json"
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.1] rounded-[4px] text-xs font-medium text-neutral-200 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <span>View Raw Spec</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#ff4d00]" />
                    </a>
                  </div>
                </div>

                <p className="text-sm text-neutral-300 leading-relaxed max-w-3xl">
                  Authenticate protected endpoints using a Firebase Auth ID token sent as{' '}
                  <code className="font-mono text-xs text-amber-300">
                    Authorization: Bearer &lt;idToken&gt;
                  </code>
                  . Organization-scoped routes accept <code className="font-mono text-xs text-amber-300">orgId</code> via path, query parameter, or JSON body and enforce active tenant role membership server-side.
                </p>

                {/* Code Language Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <div className="flex items-center gap-1 p-1 bg-[#18181b] border border-white/[0.08] rounded-md">
                    <button
                      type="button"
                      onClick={() => setSnippetLang('curl')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors cursor-pointer ${
                        snippetLang === 'curl'
                          ? 'bg-neutral-800 text-white'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      curl Examples
                    </button>
                    <button
                      type="button"
                      onClick={() => setSnippetLang('ts')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors cursor-pointer ${
                        snippetLang === 'ts'
                          ? 'bg-neutral-800 text-white'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      TypeScript fetch
                    </button>
                  </div>

                  <span className="text-xs font-mono text-neutral-500 tabular-nums">
                    Showing {filteredEndpoints.length} of {API_ENDPOINT_GUIDES.length} routes
                  </span>
                </div>
              </header>

              {/* Endpoints List */}
              {filteredEndpoints.length === 0 ? (
                <div className="border border-white/[0.08] bg-[#18181b]/50 rounded-lg p-10 text-center space-y-3">
                  <h2 className="text-base font-semibold text-white">No endpoints matched</h2>
                  <p className="text-sm text-neutral-400">
                    Clear your filter to view all {API_ENDPOINT_GUIDES.length} REST endpoints across organizations, Stripe billing, Gemini AI, and ADI Global.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedApiTag('All');
                    }}
                    className="px-4 py-2 bg-[#ff4d00] hover:bg-[#ff621f] rounded-md text-xs font-semibold text-white cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="space-y-10 divide-y divide-white/[0.08]">
                  {filteredEndpoints.map((ep, idx) => {
                    const probe = probeStates[ep.id];
                    const codeSample = snippetLang === 'curl' ? ep.curlExample : ep.tsExample;

                    return (
                      <section
                        key={ep.id}
                        id={ep.id}
                        className={idx === 0 ? 'space-y-5' : 'pt-10 space-y-5'}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-2 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                              <span>{ep.tag}</span>
                              <span aria-hidden="true">·</span>
                              <span>{ep.authDetail}</span>
                              {ep.rateLimit && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-neutral-300 tabular-nums">
                                    Rate Limit: {ep.rateLimit}
                                  </span>
                                </>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                              <span
                                className={`font-mono text-xs font-bold tracking-wider uppercase ${
                                  METHOD_TEXT_COLORS[ep.method] || 'text-white'
                                }`}
                              >
                                {ep.method}
                              </span>
                              <code className="font-mono text-base sm:text-lg font-semibold text-white break-all">
                                {ep.path}
                              </code>
                            </div>

                            <h2 className="text-sm font-medium text-neutral-200">{ep.summary}</h2>
                          </div>

                          {ep.publicTryIt && (
                            <button
                              type="button"
                              onClick={() => handleProbePublicEndpoint(ep)}
                              disabled={probe?.loading}
                              className="px-3.5 py-2 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.12] rounded-[4px] text-xs font-semibold text-white transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                            >
                              <Play className="w-3 h-3 text-emerald-400" />
                              <span>{probe?.loading ? 'Testing...' : 'Test Live Endpoint'}</span>
                            </button>
                          )}
                        </div>

                        <p className="text-sm text-neutral-300 leading-relaxed max-w-3xl">
                          {ep.description}
                        </p>

                        {/* Parameters Table */}
                        {((ep.pathParams && ep.pathParams.length > 0) ||
                          (ep.queryParams && ep.queryParams.length > 0)) && (
                          <div className="overflow-x-auto border border-white/[0.08] rounded-lg">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead className="bg-[#18181b] text-neutral-300 border-b border-white/[0.08]">
                                <tr>
                                  <th className="py-2 px-3 font-semibold">Parameter</th>
                                  <th className="py-2 px-3 font-semibold">Location</th>
                                  <th className="py-2 px-3 font-semibold">Type</th>
                                  <th className="py-2 px-3 font-semibold">Description</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/[0.06]">
                                {(ep.pathParams || []).map((p) => (
                                  <tr key={`path-${p.name}`}>
                                    <td className="py-2 px-3 font-mono text-white whitespace-nowrap">
                                      {p.name}{' '}
                                      {p.required && (
                                        <span className="text-[#ff4d00]">*</span>
                                      )}
                                    </td>
                                    <td className="py-2 px-3 text-neutral-400">path</td>
                                    <td className="py-2 px-3 font-mono text-neutral-400">{p.type}</td>
                                    <td className="py-2 px-3 text-neutral-300">{p.description}</td>
                                  </tr>
                                ))}
                                {(ep.queryParams || []).map((q) => (
                                  <tr key={`query-${q.name}`}>
                                    <td className="py-2 px-3 font-mono text-white whitespace-nowrap">
                                      {q.name}{' '}
                                      {q.required && (
                                        <span className="text-[#ff4d00]">*</span>
                                      )}
                                    </td>
                                    <td className="py-2 px-3 text-neutral-400">query</td>
                                    <td className="py-2 px-3 font-mono text-neutral-400">{q.type}</td>
                                    <td className="py-2 px-3 text-neutral-300">{q.description}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Request Example & Snippet Split */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div className="border border-white/[0.08] bg-[#18181b] rounded-lg overflow-hidden flex flex-col">
                            <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center justify-between text-xs text-neutral-400">
                              <span className="font-mono">
                                {snippetLang === 'curl' ? 'Shell / curl' : 'TypeScript fetch'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy(`${ep.id}-code`, codeSample)}
                                className="inline-flex items-center gap-1 text-neutral-300 hover:text-white cursor-pointer"
                              >
                                {copiedId === `${ep.id}-code` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedId === `${ep.id}-code` ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                            <pre className="p-3.5 text-xs font-mono text-neutral-200 overflow-x-auto leading-relaxed">
                              <code>{codeSample}</code>
                            </pre>
                          </div>

                          <div className="border border-white/[0.08] bg-[#18181b] rounded-lg overflow-hidden flex flex-col">
                            <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center justify-between text-xs text-neutral-400">
                              <span className="font-mono">
                                {ep.requestBodyExample
                                  ? 'Request JSON & Sample 200 Response'
                                  : 'Sample 200 JSON Response'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(`${ep.id}-resp`, ep.responseExample)
                                }
                                className="inline-flex items-center gap-1 text-neutral-300 hover:text-white cursor-pointer"
                              >
                                {copiedId === `${ep.id}-resp` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedId === `${ep.id}-resp` ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                            <div className="p-3.5 space-y-3 overflow-x-auto">
                              {ep.requestBodyExample && (
                                <div>
                                  <div className="text-[11px] font-mono text-neutral-500 mb-1">
                                    Request Body
                                  </div>
                                  <pre className="text-xs font-mono text-amber-200/90 leading-relaxed">
                                    <code>{ep.requestBodyExample}</code>
                                  </pre>
                                </div>
                              )}
                              <div>
                                {ep.requestBodyExample && (
                                  <div className="text-[11px] font-mono text-neutral-500 mb-1 pt-2 border-t border-white/[0.06]">
                                    Response (200)
                                  </div>
                                )}
                                <pre className="text-xs font-mono text-emerald-300/90 leading-relaxed">
                                  <code>{ep.responseExample}</code>
                                </pre>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Live Probe Result (for public read-only routes) */}
                        {probe && (probe.body || probe.error) && (
                          <div className="border border-white/[0.1] bg-[#18181b] rounded-lg overflow-hidden">
                            <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center justify-between text-xs">
                              <span className="font-mono text-neutral-300">
                                Live Server Response{' '}
                                {probe.status !== undefined && (
                                  <span className="text-emerald-400 tabular-nums">
                                    · HTTP {probe.status}
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setProbeStates((prev) => {
                                    const copy = { ...prev };
                                    delete copy[ep.id];
                                    return copy;
                                  })
                                }
                                className="text-neutral-400 hover:text-white cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                            <pre className="p-3.5 text-xs font-mono text-neutral-200 overflow-x-auto max-h-72 leading-relaxed">
                              <code>{probe.error || probe.body}</code>
                            </pre>
                          </div>
                        )}

                        {/* Status Codes */}
                        <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-neutral-400">
                          {ep.statusCodes.map((sc) => (
                            <div key={sc.code} className="flex items-center gap-2">
                              <span
                                className={`font-mono font-semibold tabular-nums ${
                                  sc.code >= 200 && sc.code < 300
                                    ? 'text-emerald-400'
                                    : sc.code >= 500
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                {sc.code}
                              </span>
                              <span>{sc.meaning}</span>
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
