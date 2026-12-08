import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  Sparkles,
  Send,
  Plus,
  Trash2,
  Cpu,
  Bot,
  User,
  Copy,
  Check,
  RotateCcw,
  Sliders,
  ChevronDown,
  Info,
  Layers,
  Calendar,
  DollarSign,
  Radio,
  Zap,
  AlertTriangle,
  MonitorPlay,
  ClipboardList,
  MessageSquare,
  X,
  ExternalLink,
  Globe,
} from 'lucide-react';
import { GeminiModelType, ChatMessageItem } from '../types';
import {
  GEMINI_MODELS,
  CHAT_ROLE_PRESETS,
  ChatRolePreset,
  isOpenRouterModelId,
} from '../utils/geminiPresets';

interface GeminiChatProps {
  isDrawer?: boolean;
  onCloseDrawer?: () => void;
}

export const GeminiChat: React.FC<GeminiChatProps> = ({ isDrawer = false, onCloseDrawer }) => {
  const {
    chatSessions,
    activeChatSessionId,
    setActiveChatSessionId,
    createChatSession,
    updateChatSession,
    deleteChatSession,
    sendMessageToGemini,
    isGeminiGenerating,
    inventory,
    quotes,
    shifts,
    currentUser,
  } = useApp();

  const [inputMessage, setInputMessage] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(!isDrawer);
  const [isSystemConfigOpen, setIsSystemConfigOpen] = useState(false);
  const [customSystemPrompt, setCustomSystemPrompt] = useState('');
  const [selectedRolePresetId, setSelectedRolePresetId] = useState<string>('production-manager');
  const [selectedModel, setSelectedModel] = useState<GeminiModelType>('gemini-4-hydrogen');
  const [useSearchGrounding, setUseSearchGrounding] = useState<boolean>(false);
  const [contextNotification, setContextNotification] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeSession =
    chatSessions.find((s) => s.id === activeChatSessionId) || chatSessions[0] || null;

  // Auto-scroll on new messages or generation tokens
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages, isGeminiGenerating]);

  // Sync active session model & prompt to editor
  useEffect(() => {
    if (activeSession) {
      setSelectedModel(activeSession.model || 'gemini-4-hydrogen');
      setCustomSystemPrompt(activeSession.systemInstruction || '');
      const preset = CHAT_ROLE_PRESETS.find((p) => p.name === activeSession.rolePreset);
      if (preset) {
        setSelectedRolePresetId(preset.id);
      }
    }
  }, [activeSession?.id]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? inputMessage).trim();
    if (!text || isGeminiGenerating) return;

    setInputMessage('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    let targetSession = activeSession;
    let sessionId = activeSession?.id || activeChatSessionId;
    if (!sessionId || !targetSession) {
      const newSession = await createChatSession({
        model: selectedModel,
        rolePreset: CHAT_ROLE_PRESETS.find((p) => p.id === selectedRolePresetId)?.name,
        systemInstruction: customSystemPrompt,
      });
      targetSession = newSession;
      sessionId = newSession.id;
    }

    try {
      await sendMessageToGemini(sessionId, text, {
        useSearchGrounding,
        session: targetSession,
      });
    } catch (err) {
      console.error('Failed to send message:', err);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleCreateNewSession = async (presetId?: string) => {
    const preset = CHAT_ROLE_PRESETS.find((p) => p.id === (presetId || selectedRolePresetId)) || CHAT_ROLE_PRESETS[0];
    await createChatSession({
      model: preset.recommendedModel,
      rolePreset: preset.name,
      systemInstruction: preset.systemInstruction,
    });
    if (isDrawer) {
      setIsSidebarOpen(false);
    }
  };

  const handleRolePresetSelect = (preset: ChatRolePreset) => {
    setSelectedRolePresetId(preset.id);
    setSelectedModel(preset.recommendedModel);
    setCustomSystemPrompt(preset.systemInstruction);

    if (activeSession) {
      updateChatSession(activeSession.id, {
        rolePreset: preset.name,
        model: preset.recommendedModel,
        systemInstruction: preset.systemInstruction,
      });
    }
    setIsSystemConfigOpen(false);
  };

  const handleModelSelect = (model: GeminiModelType) => {
    setSelectedModel(model);
    if (isOpenRouterModelId(model)) {
      setUseSearchGrounding(false);
    } else if (model === 'gemini-4-hydrogen') {
      setUseSearchGrounding(true);
    }
    if (activeSession) {
      updateChatSession(activeSession.id, { model });
    }
  };

  const handleToggleSearchGrounding = () => {
    const next = !useSearchGrounding;
    setUseSearchGrounding(next);
    if (next) {
      setSelectedModel('gemini-4-hydrogen');
      if (activeSession) {
        updateChatSession(activeSession.id, { model: 'gemini-4-hydrogen' });
      }
    }
  };

  const handleSaveCustomSystemPrompt = () => {
    if (activeSession) {
      updateChatSession(activeSession.id, {
        systemInstruction: customSystemPrompt,
        rolePreset: 'Custom Role',
      });
    }
    setIsSystemConfigOpen(false);
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleInjectInventoryContext = () => {
    const available = inventory.filter((i) => i.status === 'Available');
    const onRent = inventory.filter((i) => i.onRentQuantity > 0);
    const inRepair = inventory.filter((i) => i.inRepairQuantity > 0);

    const contextText = `[In The Wind AV Current Live Inventory Snapshot]
Total Fleet Asset Types: ${inventory.length}
Available Types: ${available.length} items
Currently Dispatched On Rent: ${onRent.length} asset lines
Currently in Maintenance / Repair: ${inRepair.length} items
Catalog Categories: Audio, Video, Lighting, Rigging & Power, Staging & Truss, Cables & Comms.
Please reference these live fleet inventory numbers for my next question: `;

    setInputMessage((prev) => (prev ? `${prev}\n\n${contextText}` : contextText));
    setContextNotification('Inventory context inserted into prompt');
    setTimeout(() => setContextNotification(null), 3000);
  };

  const handleInjectQuotesContext = () => {
    const pendingQuotes = quotes.filter((q) => q.status === 'Sent' || q.status === 'Draft');
    const approvedQuotes = quotes.filter((q) => q.status === 'Approved');

    const contextText = `[In The Wind AV Live Quotes & Production Pipeline]
Total Quotes: ${quotes.length}
Approved Shows: ${approvedQuotes.map((q) => `"${q.eventName}" at ${q.venueName} ($${q.totalAmount.toLocaleString()})`).join(', ') || 'None'}
Pending Proposal Quotes: ${pendingQuotes.length}
Please use this event schedule and pipeline data to assist with: `;

    setInputMessage((prev) => (prev ? `${prev}\n\n${contextText}` : contextText));
    setContextNotification('Quotes pipeline context inserted into prompt');
    setTimeout(() => setContextNotification(null), 3000);
  };

  const handleInjectCrewContext = () => {
    const upcoming = shifts.slice(0, 8);
    const contextText = `[In The Wind AV Crew Dispatches & Shift Call Roster]
Upcoming Dispatched Shifts:
${upcoming.map((s) => `• ${s.date} [${s.startTime}-${s.endTime}]: ${s.staffName} (${s.role}) for "${s.eventName}" at ${s.venue} [Status: ${s.status}]`).join('\n')}
Please consider this labor roster for: `;

    setInputMessage((prev) => (prev ? `${prev}\n\n${contextText}` : contextText));
    setContextNotification('Crew roster context inserted into prompt');
    setTimeout(() => setContextNotification(null), 3000);
  };

  const activePreset =
    CHAT_ROLE_PRESETS.find((p) => p.name === activeSession?.rolePreset) ||
    CHAT_ROLE_PRESETS.find((p) => p.id === selectedRolePresetId) ||
    CHAT_ROLE_PRESETS[0];

  return (
    <div
      className={`flex flex-col bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden shadow-2xl relative ${
        isDrawer ? 'h-full w-full' : 'h-[calc(100vh-140px)] min-h-[600px]'
      }`}
    >
      {/* Top Bar Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-neutral-950/80 border-b border-neutral-800 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Toggle Sessions History"
          >
            <MessageSquare className="w-4 h-4 text-amber-400" />
          </button>

          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-400 flex items-center justify-center font-bold text-neutral-950 text-sm shadow-sm shrink-0">
              <Sparkles className="w-4 h-4 fill-neutral-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-white tracking-tight">
                  Gemini Production AI
                </h1>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border font-semibold ${activePreset.badgeColor}`}
                >
                  {activePreset.name}
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 truncate max-w-xs sm:max-w-md">
                {activeSession?.title || 'Multi-turn AV Assistant'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Search Grounding Toggle */}
          <button
            type="button"
            onClick={handleToggleSearchGrounding}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              useSearchGrounding
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-neutral-900 text-neutral-400 hover:text-white border-neutral-700'
            }`}
            title="Ground responses with live Google Search (Gemini 4 Hydrogen)"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Search Grounding</span>
          </button>

          {/* Model Selector Pill */}
          <div className="relative group">
            <select
              value={activeSession?.model || selectedModel}
              onChange={(e) => handleModelSelect(e.target.value as GeminiModelType)}
              className="bg-neutral-900 border border-neutral-700 text-neutral-200 text-xs font-mono rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-amber-400 cursor-pointer hover:bg-neutral-800"
            >
              <optgroup label="Google Gemini">
                {GEMINI_MODELS.filter((m) => m.provider === 'gemini').map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.speed})
                  </option>
                ))}
              </optgroup>
              <optgroup label="OpenRouter (Multi-Provider)">
                {GEMINI_MODELS.filter((m) => m.provider === 'openrouter').map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.speed})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* System Instruction / Persona Config Button */}
          <button
            onClick={() => setIsSystemConfigOpen(!isSystemConfigOpen)}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              isSystemConfigOpen
                ? 'bg-amber-400/20 text-amber-400 border-amber-400/40'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800 border-neutral-700/60'
            }`}
            title="Configure System Role & Instructions"
          >
            <Sliders className="w-4 h-4" />
          </button>

          {isDrawer && onCloseDrawer && (
            <button
              onClick={onCloseDrawer}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
              title="Close Drawer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Container with Sidebar + Chat */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Left Sidebar: Session History */}
        {isSidebarOpen && (
          <div
            className={`w-64 sm:w-72 bg-neutral-950 border-r border-neutral-800 flex flex-col shrink-0 z-20 ${
              isDrawer ? 'absolute inset-y-0 left-0 shadow-2xl' : 'relative'
            }`}
          >
            <div className="p-3 border-b border-neutral-800 flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-300 font-mono uppercase tracking-wider">
                Chat History
              </span>
              <button
                onClick={() => handleCreateNewSession()}
                className="flex items-center gap-1 px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {chatSessions.length === 0 ? (
                <div className="p-4 text-center text-xs text-neutral-500">
                  No previous sessions. Start a new chat!
                </div>
              ) : (
                chatSessions.map((session) => {
                  const isActive = session.id === activeSession?.id;
                  const preset = CHAT_ROLE_PRESETS.find((p) => p.name === session.rolePreset);
                  return (
                    <div
                      key={session.id}
                      className={`group relative flex items-center justify-between p-2.5 rounded-xl text-xs transition-all cursor-pointer ${
                        isActive
                          ? 'bg-neutral-800/90 text-white font-medium border border-neutral-700/80 shadow-xs'
                          : 'text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent'
                      }`}
                      onClick={() => {
                        setActiveChatSessionId(session.id);
                        if (isDrawer) setIsSidebarOpen(false);
                      }}
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        <div className="truncate font-semibold text-neutral-200 group-hover:text-amber-400">
                          {session.title || 'Untitled Session'}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${
                              preset?.badgeColor || 'bg-neutral-800 text-neutral-400 border-neutral-700'
                            }`}
                          >
                            {session.rolePreset || 'AV AI'}
                          </span>
                          <span className="text-[10px] text-neutral-500 font-mono">
                            {session.messages.length} msgs
                          </span>
                        </div>
                      </div>

                      {chatSessions.length > 1 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteChatSession(session.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 text-neutral-500 hover:text-rose-400 transition-opacity rounded cursor-pointer"
                          title="Delete Session"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick Preset Launcher at bottom of sidebar */}
            <div className="p-3 border-t border-neutral-800/80 bg-neutral-900/60">
              <span className="text-[10px] uppercase font-mono text-neutral-400 font-semibold block mb-2">
                Launch Role Specialist
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {CHAT_ROLE_PRESETS.slice(0, 4).map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() => handleCreateNewSession(preset.id)}
                    className="p-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 hover:border-amber-400/40 text-[10px] text-neutral-300 text-left font-medium transition-colors cursor-pointer truncate"
                    title={preset.name}
                  >
                    {preset.name.split(' ')[0]} {preset.name.split(' ')[1] || ''}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Right / Center Chat Workspace */}
        <div className="flex-1 flex flex-col min-w-0 bg-neutral-900/40 relative">
          {/* Role & Model Settings Drawer Overlay */}
          {isSystemConfigOpen && (
            <div className="absolute top-0 inset-x-0 z-30 bg-neutral-950/95 border-b border-neutral-800 p-4 space-y-4 shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                    System Instruction & Role Configuration
                  </span>
                </div>
                <button
                  onClick={() => setIsSystemConfigOpen(false)}
                  className="p-1 text-neutral-400 hover:text-white rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Preset Cards Selection */}
              <div>
                <label className="block text-[11px] font-semibold text-neutral-400 mb-2">
                  Select Pre-Configured Specialist Persona:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {CHAT_ROLE_PRESETS.map((preset) => {
                    const isSelected = activePreset.id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleRolePresetSelect(preset)}
                        className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-amber-400/10 border-amber-400 text-white shadow-xs'
                            : 'bg-neutral-900 hover:bg-neutral-800/80 border-neutral-800 text-neutral-300'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-bold text-white truncate">
                            {preset.name}
                          </span>
                          <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-neutral-800 text-neutral-400 border border-neutral-700">
                            {preset.recommendedModel.replace('gemini-', '')}
                          </span>
                        </div>
                        <p className="text-[10px] text-neutral-400 line-clamp-2 leading-relaxed">
                          {preset.tagline}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editable System Instruction */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-neutral-300">
                    Active System Instruction (Role Prompt):
                  </label>
                  <span className="text-[10px] text-neutral-500 font-mono">
                    Guides behavior for all subsequent turns
                  </span>
                </div>
                <textarea
                  value={customSystemPrompt}
                  onChange={(e) => setCustomSystemPrompt(e.target.value)}
                  rows={4}
                  className="w-full p-2.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400 font-mono"
                  placeholder="Define the model's persona, expertise, constraints, and instructions..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsSystemConfigOpen(false)}
                  className="px-3 py-1.5 text-xs text-neutral-400 hover:text-white rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustomSystemPrompt}
                  className="px-4 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs rounded-lg transition-colors cursor-pointer shadow-sm"
                >
                  Apply System Instructions
                </button>
              </div>
            </div>
          )}

          {/* Context Injection Notification Banner */}
          {contextNotification && (
            <div className="absolute top-2 inset-x-4 z-20 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-3 py-2 rounded-xl text-xs flex items-center justify-between shadow-lg">
              <span>{contextNotification}</span>
              <button
                onClick={() => setContextNotification(null)}
                className="text-emerald-400 hover:text-white p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Scrollable Message Thread */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {activeSession && activeSession.messages.length > 0 ? (
              activeSession.messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id || idx}
                    className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    {/* Avatar */}
                    {isUser ? (
                      <div className="w-8 h-8 rounded-full bg-neutral-800 border border-neutral-700 text-amber-400 font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                        {currentUser?.photoURL ? (
                          <img
                            src={currentUser.photoURL}
                            alt="User"
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 to-amber-400 text-neutral-950 font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                        <Sparkles className="w-4 h-4 fill-neutral-950" />
                      </div>
                    )}

                    {/* Message Bubble */}
                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-xs leading-relaxed space-y-2 relative group shadow-sm ${
                        isUser
                          ? 'bg-amber-400 text-neutral-950 font-medium rounded-tr-none'
                          : 'bg-neutral-950/80 border border-neutral-800 text-neutral-200 rounded-tl-none'
                      }`}
                    >
                      {/* Model header info */}
                      {!isUser && (
                        <div className="flex items-center justify-between text-[10px] text-neutral-400 border-b border-neutral-800/80 pb-1.5 mb-1.5 font-mono">
                          <span className="flex items-center gap-1.5">
                            <span className="font-bold text-amber-400">
                              {isOpenRouterModelId(activeSession.model) ? 'OpenRouter' : 'Gemini'}
                            </span>
                            <span>•</span>
                            <span>{activeSession.model}</span>
                            <span>•</span>
                            <span className="text-neutral-500">{activeSession.rolePreset}</span>
                          </span>
                          <button
                            onClick={() => handleCopyMessage(msg.id, msg.content)}
                            className="text-neutral-500 hover:text-white transition-colors cursor-pointer p-0.5 rounded"
                            title="Copy response text"
                          >
                            {copiedId === msg.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {/* Content text */}
                      <div className="whitespace-pre-wrap font-sans break-words selection:bg-amber-500/30">
                        {msg.content || (
                          <div className="flex items-center gap-2 py-1 text-neutral-400 italic font-mono">
                            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                            <span>Thinking & generating response...</span>
                          </div>
                        )}
                      </div>

                      {/* Grounding Citations */}
                      {!isUser && msg.groundingSources && msg.groundingSources.length > 0 && (
                        <div className="pt-2 mt-2 border-t border-neutral-800/80 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                            <Globe className="w-3 h-3" />
                            <span>Search Grounded Sources ({msg.groundingSources.length})</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.groundingSources.map((src, sIdx) => {
                              const isSafeUri =
                                src.uri.startsWith('https://') || src.uri.startsWith('http://');
                              if (!isSafeUri) return null;
                              return (
                                <a
                                  key={`${src.uri}-${sIdx}`}
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-[11px] text-neutral-300 hover:text-amber-400 transition-colors max-w-[240px]"
                                  title={src.uri}
                                >
                                  <span className="truncate">{src.title}</span>
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Timestamp */}
                      <div
                        className={`text-[9px] font-mono text-right ${
                          isUser ? 'text-neutral-800/80' : 'text-neutral-500'
                        }`}
                      >
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-12 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-400/10 border border-amber-400/20 text-amber-400 flex items-center justify-center mx-auto">
                  <Bot className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-white">Start a Conversation</h3>
                <p className="text-xs text-neutral-400 max-w-sm mx-auto">
                  Ask questions about equipment power requirements, line array delay math,
                  crew scheduling, or client proposals.
                </p>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Suggested Starter Chips */}
          {activeSession && activeSession.messages.length <= 2 && (
            <div className="px-4 py-2 border-t border-neutral-800/60 bg-neutral-950/40">
              <span className="text-[10px] font-mono text-neutral-400 font-semibold block mb-1.5">
                Suggested Prompts for {activePreset.name}:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {activePreset.suggestedPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(prompt)}
                    className="text-[11px] text-neutral-300 hover:text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-amber-400/40 rounded-lg px-2.5 py-1 text-left transition-colors cursor-pointer"
                  >
                    "{prompt}"
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Context Quick-Inject Buttons Toolbar */}
          <div className="px-4 py-1.5 bg-neutral-950/70 border-t border-neutral-800/80 flex items-center justify-between text-[11px] overflow-x-auto gap-2">
            <span className="text-neutral-400 font-mono text-[10px] shrink-0 font-semibold">
              Live DB Context:
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleInjectInventoryContext}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 text-[10px] transition-colors cursor-pointer"
                title="Include live inventory catalog stats in prompt"
              >
                <Layers className="w-3 h-3 text-cyan-400" />
                <span>+ Inventory ({inventory.length})</span>
              </button>
              <button
                type="button"
                onClick={handleInjectQuotesContext}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 text-[10px] transition-colors cursor-pointer"
                title="Include active event proposals in prompt"
              >
                <DollarSign className="w-3 h-3 text-amber-400" />
                <span>+ Pipeline ({quotes.length})</span>
              </button>
              <button
                type="button"
                onClick={handleInjectCrewContext}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 text-[10px] transition-colors cursor-pointer"
                title="Include upcoming crew shift calls in prompt"
              >
                <Calendar className="w-3 h-3 text-emerald-400" />
                <span>+ Crew Calls ({shifts.length})</span>
              </button>
            </div>
          </div>

          {/* Bottom Message Input Box */}
          <div className="p-3 bg-neutral-950 border-t border-neutral-800 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-end gap-2"
            >
              <div className="flex-1 relative bg-neutral-900 border border-neutral-800 rounded-xl focus-within:border-amber-400 transition-colors">
                <textarea
                  ref={textareaRef}
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={`Ask ${activePreset.name}... (Press Enter to send, Shift+Enter for new line)`}
                  rows={1}
                  className="w-full px-3.5 py-2.5 bg-transparent text-xs text-white placeholder-neutral-500 focus:outline-none resize-none max-h-32 leading-relaxed"
                />
              </div>

              <button
                type="submit"
                disabled={!inputMessage.trim() || isGeminiGenerating}
                className="p-2.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-xl transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-sm shrink-0"
                title="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
            <div className="flex items-center justify-between text-[10px] text-neutral-400 pt-2 px-1 font-mono">
              <span>Model: {activeSession?.model || selectedModel}</span>
              <span>Persisted to Firestore & Local Storage</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
