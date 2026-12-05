import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  X,
  FileCheck2,
  Plus,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  RefreshCw,
  Sparkles,
  ClipboardList,
  Eye,
  FileText,
  Clock,
  Star,
  Users,
  Send,
  HelpCircle,
  Copy,
  ChevronRight,
} from 'lucide-react';
import {
  createGoogleForm,
  getGoogleForm,
  getGoogleFormResponses,
  AV_FORM_TEMPLATES,
  CreatedFormResult,
  FormQuestionItem,
  FormResponseEntry,
  FormTemplate,
} from '../services/formsService';

interface GoogleFormsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTemplateId?: string;
}

const STORAGE_KEY = 'itw_av_google_forms_history';

export const GoogleFormsModal: React.FC<GoogleFormsModalProps> = ({
  isOpen,
  onClose,
  initialTemplateId,
}) => {
  const {
    quotes,
    clients,
    googleCalendarToken,
    connectGoogleCalendar,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'templates' | 'manage' | 'builder'>(
    initialTemplateId ? 'templates' : 'templates'
  );

  // Template selection
  const [selectedTemplate, setSelectedTemplate] = useState<FormTemplate>(() => {
    return (
      AV_FORM_TEMPLATES.find((t) => t.id === initialTemplateId) ||
      AV_FORM_TEMPLATES[0]
    );
  });
  const [customTitle, setCustomTitle] = useState<string>(selectedTemplate.name);
  const [customDesc, setCustomDesc] = useState<string>(selectedTemplate.description);
  const [selectedClientName, setSelectedClientName] = useState<string>('');

  // Builder custom questions
  const [customQuestions, setCustomQuestions] = useState<FormQuestionItem[]>([
    {
      title: 'Primary Contact Person & On-Site Phone Number',
      required: true,
      type: 'SHORT_ANSWER',
    },
    {
      title: 'Event Schedule & Ballroom Load-In Window',
      required: true,
      type: 'PARAGRAPH',
    },
    {
      title: 'Preferred Audio & Microphone Package',
      required: true,
      type: 'MULTIPLE_CHOICE',
      options: ['Podium + 2 Wireless Handhelds', 'Full 8-Channel Wireless Lav Package', 'Concert Band Multi-Track Audio'],
    },
  ]);

  // Loading & feedback states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastCreatedForm, setLastCreatedForm] = useState<CreatedFormResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState<string | null>(null);

  // Forms history
  const [savedForms, setSavedForms] = useState<CreatedFormResult[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  });

  // Response viewing
  const [inspectingForm, setInspectingForm] = useState<CreatedFormResult | null>(null);
  const [inspectingFormMeta, setInspectingFormMeta] = useState<any | null>(null);
  const [inspectingResponses, setInspectingResponses] = useState<FormResponseEntry[]>([]);
  const [isLoadingResponses, setIsLoadingResponses] = useState(false);
  const [deleteConfirmationForm, setDeleteConfirmationForm] = useState<CreatedFormResult | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(savedForms));
  }, [savedForms]);

  if (!isOpen) return null;

  const handleTemplateChange = (tpl: FormTemplate) => {
    setSelectedTemplate(tpl);
    setCustomTitle(tpl.name);
    setCustomDesc(tpl.description);
    setError(null);
  };

  const handleCreateFromTemplate = async () => {
    if (!googleCalendarToken) {
      setError('Please connect your Google Workspace account first to create Google Forms.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const titlePrefix = selectedClientName ? `[${selectedClientName}] ` : '';
    const finalTitle = `${titlePrefix}${customTitle || selectedTemplate.name}`;

    try {
      const result = await createGoogleForm(
        finalTitle,
        customDesc || selectedTemplate.description,
        selectedTemplate.questions,
        googleCalendarToken
      );
      result.templateType = selectedTemplate.name;

      setLastCreatedForm(result);
      setSavedForms((prev) => [result, ...prev]);
    } catch (err: any) {
      console.error('Error generating Google Form:', err);
      setError(err?.message || 'Failed to generate Google Form via API.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateFromBuilder = async () => {
    if (!googleCalendarToken) {
      setError('Please connect your Google Workspace account first to create Google Forms.');
      return;
    }

    if (!customTitle.trim()) {
      setError('Please enter a title for your custom Google Form.');
      return;
    }

    if (customQuestions.length === 0) {
      setError('Please add at least one question to your form.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const result = await createGoogleForm(
        customTitle.trim(),
        customDesc.trim(),
        customQuestions,
        googleCalendarToken
      );
      result.templateType = 'Custom AV Builder';

      setLastCreatedForm(result);
      setSavedForms((prev) => [result, ...prev]);
    } catch (err: any) {
      console.error('Error generating custom Google Form:', err);
      setError(err?.message || 'Failed to generate custom Google Form.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFetchResponses = async (form: CreatedFormResult) => {
    if (!googleCalendarToken) {
      setError('Please connect your Google Workspace account to read form responses.');
      return;
    }

    setInspectingForm(form);
    setIsLoadingResponses(true);
    setError(null);

    try {
      // Fetch metadata for question titles
      const meta = await getGoogleForm(form.formId, googleCalendarToken);
      setInspectingFormMeta(meta);

      // Fetch responses
      const res = await getGoogleFormResponses(form.formId, googleCalendarToken);
      setInspectingResponses(res.responses);

      // Update response count in local history
      setSavedForms((prev) =>
        prev.map((f) =>
          f.formId === form.formId ? { ...f, responsesCount: res.responses.length } : f
        )
      );
    } catch (err: any) {
      console.error('Error fetching form responses:', err);
      setError(err?.message || 'Failed to fetch form responses from Google Forms API.');
    } finally {
      setIsLoadingResponses(false);
    }
  };

  const handleDeleteSavedForm = (form: CreatedFormResult) => {
    // Show explicit user confirmation dialog
    setDeleteConfirmationForm(form);
  };

  const confirmDeleteSavedForm = () => {
    if (!deleteConfirmationForm) return;
    setSavedForms((prev) => prev.filter((f) => f.formId !== deleteConfirmationForm.formId));
    if (inspectingForm?.formId === deleteConfirmationForm.formId) {
      setInspectingForm(null);
      setInspectingResponses([]);
    }
    setDeleteConfirmationForm(null);
  };

  const handleCopyLink = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopySuccess('Link copied to clipboard!');
    setTimeout(() => setCopySuccess(null), 3000);
  };

  const addBuilderQuestion = () => {
    setCustomQuestions((prev) => [
      ...prev,
      {
        title: `Question ${prev.length + 1}`,
        required: false,
        type: 'SHORT_ANSWER',
      },
    ]);
  };

  const removeBuilderQuestion = (index: number) => {
    setCustomQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const updateBuilderQuestion = (index: number, updates: Partial<FormQuestionItem>) => {
    setCustomQuestions((prev) =>
      prev.map((q, i) => (i === index ? { ...q, ...updates } : q))
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl relative">
        {/* Modal Header */}
        <div className="p-5 border-b border-neutral-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>Google Forms Production Automation</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300 border border-purple-500/30">
                  forms.body · forms.responses.readonly
                </span>
              </h2>
              <p className="text-xs text-neutral-400">
                Deploy client technical riders, post-event satisfaction surveys, and read live responses.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Workspace Connection Banner */}
        <div className="px-5 py-3 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                googleCalendarToken ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            <span className="text-neutral-300 font-medium">
              {googleCalendarToken
                ? 'Google Workspace Connected (Google Forms API Ready)'
                : 'Google Workspace Not Connected'}
            </span>
          </div>

          {!googleCalendarToken && (
            <button
              onClick={() => connectGoogleCalendar()}
              className="px-3 py-1 bg-purple-500 hover:bg-purple-400 text-white font-bold rounded-lg text-xs transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Connect Google Account</span>
            </button>
          )}
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-neutral-800 px-5 pt-3 gap-2 shrink-0 bg-neutral-900">
          <button
            onClick={() => {
              setActiveTab('templates');
              setInspectingForm(null);
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors cursor-pointer border-b-2 flex items-center gap-1.5 ${
              activeTab === 'templates' && !inspectingForm
                ? 'border-purple-400 text-purple-300 bg-neutral-800/60'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Turnkey AV Templates</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('manage');
              setInspectingForm(null);
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors cursor-pointer border-b-2 flex items-center gap-1.5 ${
              activeTab === 'manage' && !inspectingForm
                ? 'border-purple-400 text-purple-300 bg-neutral-800/60'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>My Forms & Responses ({savedForms.length})</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('builder');
              setInspectingForm(null);
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors cursor-pointer border-b-2 flex items-center gap-1.5 ${
              activeTab === 'builder' && !inspectingForm
                ? 'border-purple-400 text-purple-300 bg-neutral-800/60'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Custom Form Builder</span>
          </button>
        </div>

        {/* Body Content */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3 bg-rose-950/40 border border-rose-800/60 rounded-xl text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {copySuccess && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{copySuccess}</span>
            </div>
          )}

          {/* TAB 1: TURNKEY TEMPLATES */}
          {activeTab === 'templates' && !inspectingForm && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-2">
                  1. Select an AV Production Form Template
                </label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {AV_FORM_TEMPLATES.map((tpl) => (
                    <div
                      key={tpl.id}
                      onClick={() => handleTemplateChange(tpl)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer text-left space-y-2 ${
                        selectedTemplate.id === tpl.id
                          ? 'bg-purple-950/30 border-purple-500/80 shadow-md ring-1 ring-purple-500/50'
                          : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-purple-300">
                          {tpl.category}
                        </span>
                        <span className="text-[10px] text-neutral-500">
                          {tpl.questions.length} Questions
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white">{tpl.name}</h4>
                      <p className="text-[11px] text-neutral-400 line-clamp-2 leading-relaxed">
                        {tpl.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Form Customization */}
              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3">
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-purple-400" />
                  <span>2. Customize Form Title & Metadata</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                      Associate with Client (Optional)
                    </label>
                    <select
                      value={selectedClientName}
                      onChange={(e) => setSelectedClientName(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-400"
                    >
                      <option value="">-- Generic Form (No Client Prefix) --</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} ({c.company})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                      Google Form Title *
                    </label>
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                    Form Introduction & Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={customDesc}
                    onChange={(e) => setCustomDesc(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-400"
                  />
                </div>
              </div>

              {/* Question Preview List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-neutral-300">
                    Questions Included in this Form ({selectedTemplate.questions.length})
                  </h4>
                  <span className="text-[10px] text-neutral-500">Auto-configured for Google Forms API</span>
                </div>
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {selectedTemplate.questions.map((q, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-neutral-950 border border-neutral-800/80 flex items-start justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-purple-400 font-bold">
                            #{idx + 1}
                          </span>
                          <span className="font-medium text-white">{q.title}</span>
                          {q.required && (
                            <span className="text-[9px] text-rose-400 font-mono">*required</span>
                          )}
                        </div>
                        {q.description && (
                          <div className="text-[11px] text-neutral-500 mt-0.5">{q.description}</div>
                        )}
                        {q.options && q.options.length > 0 && (
                          <div className="text-[10px] text-neutral-400 mt-1 flex flex-wrap gap-1">
                            {q.options.map((opt, oIdx) => (
                              <span
                                key={oIdx}
                                className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800"
                              >
                                {opt}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-900 text-neutral-400 shrink-0">
                        {q.type}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Button */}
              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  onClick={handleCreateFromTemplate}
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-purple-500 hover:from-purple-500 hover:to-purple-400 text-white font-bold rounded-xl text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating Google Form via API...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Generate Google Form</span>
                    </>
                  )}
                </button>
              </div>

              {/* Success Result Card */}
              {lastCreatedForm && (
                <div className="p-4 rounded-xl bg-purple-950/20 border border-purple-500/40 space-y-3 mt-4">
                  <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Google Form Created Successfully!</span>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">{lastCreatedForm.title}</div>
                    <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                      Form ID: {lastCreatedForm.formId}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href={lastCreatedForm.responderUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Open Live Form Link</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={lastCreatedForm.editUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Edit Questions in Google Forms</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      onClick={() => handleCopyLink(lastCreatedForm.responderUri)}
                      className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Client Link</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MANAGE FORMS & LIVE RESPONSES */}
          {activeTab === 'manage' && !inspectingForm && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-white">Your Generated Google Forms</h4>
                  <p className="text-[11px] text-neutral-400">
                    Track client submissions, inspect responses, or open forms in Google Forms.
                  </p>
                </div>
              </div>

              {savedForms.length === 0 ? (
                <div className="p-8 text-center rounded-xl bg-neutral-950 border border-neutral-800 text-neutral-400 space-y-2">
                  <ClipboardList className="w-8 h-8 mx-auto text-neutral-600" />
                  <p className="text-xs font-semibold text-neutral-300">No Google Forms created yet</p>
                  <p className="text-[11px] text-neutral-500">
                    Switch to Turnkey AV Templates to create your first client intake or survey form.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {savedForms.map((form) => (
                    <div
                      key={form.formId}
                      className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{form.title}</span>
                          {form.templateType && (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                              {form.templateType}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-400 flex items-center gap-3">
                          <span className="font-mono text-[10px]">ID: {form.formId.slice(0, 16)}...</span>
                          <span>·</span>
                          <span>{new Date(form.createdAt).toLocaleDateString()}</span>
                          {form.responsesCount !== undefined && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-400 font-semibold">
                                {form.responsesCount} responses logged
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => handleFetchResponses(form)}
                          className="px-3 py-1.5 bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Responses</span>
                        </button>

                        <a
                          href={form.responderUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded-lg transition-colors"
                          title="Open Form Responder URL"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>

                        <button
                          onClick={() => handleDeleteSavedForm(form)}
                          className="p-1.5 bg-neutral-900 hover:bg-rose-950/40 text-neutral-400 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                          title="Delete from list"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* INSPECT RESPONSES VIEW */}
          {inspectingForm && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                <div>
                  <button
                    onClick={() => setInspectingForm(null)}
                    className="text-xs text-purple-400 hover:underline flex items-center gap-1 mb-1"
                  >
                    ← Back to Forms List
                  </button>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>{inspectingForm.title}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/10 text-purple-300">
                      Live Google Responses
                    </span>
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleFetchResponses(inspectingForm)}
                    disabled={isLoadingResponses}
                    className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingResponses ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <a
                    href={inspectingForm.editUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <span>Edit Form</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {isLoadingResponses ? (
                <div className="p-12 text-center text-neutral-400 space-y-2">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto text-purple-400" />
                  <p className="text-xs font-medium">Fetching live responses from Google Forms API...</p>
                </div>
              ) : inspectingResponses.length === 0 ? (
                <div className="p-8 text-center rounded-xl bg-neutral-950 border border-neutral-800 text-neutral-400 space-y-2">
                  <Users className="w-8 h-8 mx-auto text-neutral-600" />
                  <p className="text-xs font-bold text-neutral-300">No Responses Received Yet</p>
                  <p className="text-[11px] text-neutral-500">
                    Share the live link with your client or technician to start collecting submissions.
                  </p>
                  <div className="pt-2">
                    <button
                      onClick={() => handleCopyLink(inspectingForm.responderUri)}
                      className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Client Fillable Link</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="text-xs text-neutral-400">
                    Total Responses: <span className="font-bold text-white">{inspectingResponses.length}</span>
                  </div>

                  <div className="space-y-3">
                    {inspectingResponses.map((resp, rIdx) => (
                      <div
                        key={resp.responseId || rIdx}
                        className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3"
                      >
                        <div className="flex items-center justify-between border-b border-neutral-900 pb-2 text-xs">
                          <span className="font-bold text-purple-300">Submission #{rIdx + 1}</span>
                          <span className="text-[11px] font-mono text-neutral-400">
                            {new Date(resp.lastSubmittedTime || resp.createTime).toLocaleString()}
                          </span>
                        </div>

                        {/* Answers breakdown */}
                        <div className="space-y-2 text-xs">
                          {inspectingFormMeta?.items?.map((item: any, qIdx: number) => {
                            const questionId = item?.questionItem?.question?.questionId;
                            const answerObj = resp.answers?.[questionId];
                            const answerValues =
                              answerObj?.textAnswers?.answers?.map((a: any) => a.value) || [];

                            return (
                              <div key={qIdx} className="bg-neutral-900/60 p-2.5 rounded-lg border border-neutral-800/60">
                                <div className="text-[11px] font-semibold text-neutral-300">
                                  {item.title}
                                </div>
                                <div className="mt-1 text-white font-medium">
                                  {answerValues.length > 0 ? (
                                    answerValues.join(', ')
                                  ) : (
                                    <span className="text-neutral-500 italic text-[11px]">No answer provided</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CUSTOM FORM BUILDER */}
          {activeTab === 'builder' && !inspectingForm && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3">
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                  <span>Custom Google Form Setup</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                      Form Title *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Bradenton Arena AV Rider Questionnaire"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                      Description / Instructions
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Please fill out before Friday 5:00 PM for equipment staging."
                      value={customDesc}
                      onChange={(e) => setCustomDesc(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-400"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Question List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-neutral-300">
                    Form Questions ({customQuestions.length})
                  </h4>
                  <button
                    onClick={addBuilderQuestion}
                    className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 text-purple-300 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Question</span>
                  </button>
                </div>

                {customQuestions.map((q, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-xs text-purple-400 font-bold">
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={q.title}
                        onChange={(e) => updateBuilderQuestion(idx, { title: e.target.value })}
                        placeholder="Question title..."
                        className="flex-1 px-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-400"
                      />
                      <select
                        value={q.type}
                        onChange={(e) =>
                          updateBuilderQuestion(idx, {
                            type: e.target.value as any,
                            options:
                              e.target.value === 'MULTIPLE_CHOICE' || e.target.value === 'CHECKBOXES'
                                ? q.options || ['Option 1', 'Option 2']
                                : undefined,
                          })
                        }
                        className="px-2.5 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-400"
                      >
                        <option value="SHORT_ANSWER">Short Answer</option>
                        <option value="PARAGRAPH">Paragraph</option>
                        <option value="MULTIPLE_CHOICE">Multiple Choice</option>
                        <option value="CHECKBOXES">Checkboxes</option>
                        <option value="SCALE">Linear Scale (1-5)</option>
                      </select>

                      <label className="flex items-center gap-1 text-[11px] text-neutral-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.required || false}
                          onChange={(e) =>
                            updateBuilderQuestion(idx, { required: e.target.checked })
                          }
                          className="rounded border-neutral-700 text-purple-500 focus:ring-purple-400"
                        />
                        <span>Req</span>
                      </label>

                      <button
                        onClick={() => removeBuilderQuestion(idx)}
                        className="p-1.5 text-neutral-500 hover:text-rose-400 rounded transition-colors cursor-pointer"
                        title="Remove question"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Options list for choices */}
                    {(q.type === 'MULTIPLE_CHOICE' || q.type === 'CHECKBOXES') && (
                      <div className="pl-6 space-y-1.5">
                        <label className="text-[10px] uppercase font-mono text-neutral-500">
                          Options (comma-separated):
                        </label>
                        <input
                          type="text"
                          value={(q.options || []).join(', ')}
                          onChange={(e) =>
                            updateBuilderQuestion(idx, {
                              options: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="e.g. Option A, Option B, Option C"
                          className="w-full px-3 py-1 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-neutral-300 focus:outline-none focus:border-purple-400"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Submit Builder */}
              <div className="pt-2 flex items-center justify-end">
                <button
                  onClick={handleCreateFromBuilder}
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-purple-500 hover:from-purple-500 hover:to-purple-400 text-white font-bold rounded-xl text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Generating Custom Google Form...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Publish Custom Google Form</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User Confirmation Dialog for Destructive Operations (Per Guidelines) */}
        {deleteConfirmationForm && (
          <div className="fixed inset-0 z-60 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertCircle className="w-5 h-5" />
                <h3 className="text-sm font-bold text-white">Remove Saved Form?</h3>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                Are you sure you want to remove <span className="text-white font-semibold">{deleteConfirmationForm.title}</span> from your tracked forms list?
              </p>
              <p className="text-[11px] text-neutral-500">
                Note: The actual form in Google Forms will remain accessible via your Google account, but will be removed from In The Wind AV's quick response dashboard.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setDeleteConfirmationForm(null)}
                  className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDeleteSavedForm}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  Confirm Remove
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
