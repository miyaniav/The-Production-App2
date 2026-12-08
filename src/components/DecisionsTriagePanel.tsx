import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  Layers,
  ListChecks,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../utils/apiClient';

type DecisionQuestionType = 'noul' | 'choice' | 'score';

interface EditableQuestion {
  key: string;
  type: DecisionQuestionType;
  instructions: string;
  trueDescription?: string;
  falseDescription?: string;
  choiceOptions?: Array<{ key: string; description: string }>;
  scoreLevels?: string[];
}

interface DecisionPreset {
  id: string;
  label: string;
  description: string;
  sampleInput: string;
  questions: EditableQuestion[];
}

interface NoulAnswer {
  type: 'noul';
  noul: number;
  confidence: number;
}

interface ChoiceAnswer {
  type: 'choice';
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

interface ScoreAnswer {
  type: 'score';
  score: number;
  legend: Record<string, string>;
  probabilities: Record<string, number>;
  confidence: number;
}

type DecisionAnswer = NoulAnswer | ChoiceAnswer | ScoreAnswer;

interface DecisionApiResponse {
  model: string;
  answers: Record<string, DecisionAnswer>;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_tokens?: number;
  } | null;
}

const DECISION_PRESETS: DecisionPreset[] = [
  {
    id: 'rfp-triage',
    label: 'RFP / Bid Qualification',
    description: 'Score bid viability, technical complexity tier, and margin confidence.',
    sampleInput: JSON.stringify(
      {
        inquiry: {
          client: 'Meridian Global Summit',
          venue: 'Moscone West Ballroom',
          attendance: 1800,
          dates: '2026-10-12 to 2026-10-14 (12-hour turnaround from load-in to doors)',
          requirements:
            '24ft x 10ft 2.6mm LED wall, dual 12ch UHF wireless RF racks, Dante audio distribution to 6 breakout rooms, 3-camera SDI switching + redundant livestream.',
          budgetCeilingUsd: 68500,
          paymentTerms: 'Net 45 with 25% deposit upon PO',
        },
      },
      null,
      2
    ),
    questions: [
      {
        key: 'go_bid',
        type: 'noul',
        instructions:
          'Should an enterprise AV production company submit a full proposal for this opportunity?',
        trueDescription: 'Scope matches standard AV rental/staging capabilities with viable budget.',
        falseDescription: 'Out of scope, unviable budget, or extreme unmitigated risk.',
      },
      {
        key: 'complexity_tier',
        type: 'choice',
        instructions: 'Which production complexity tier best classifies this event?',
        choiceOptions: [
          { key: 'arena_turnkey', description: 'Large-scale multi-system turnkey mainstage + breakouts.' },
          { key: 'corporate_general_session', description: 'Mid-size ballroom LED, audio, and switching.' },
          { key: 'standard_breakout', description: 'Small meeting room AV package.' },
          { key: 'dry_hire_only', description: 'Equipment rental only without show crew.' },
        ],
      },
      {
        key: 'schedule_risk',
        type: 'score',
        instructions: 'Rate the load-in and schedule execution risk for this event.',
        scoreLevels: [
          'Low risk: ample load-in and tech rehearsal buffer.',
          'Moderate risk: standard turnaround requiring tight crew scheduling.',
          'High risk: compressed load-in/strike with heavy multi-discipline rigging.',
          'Critical risk: unrealistic timeline likely to cause show delays.',
        ],
      },
    ],
  },
  {
    id: 'crew-readiness',
    label: 'Crew Dispatch Readiness',
    description: 'Classify technician discipline, safety readiness, and lead seniority.',
    sampleInput:
      'Applicant: Jordan Vance | Experience: 8 years touring & corporate A1 | Certifications: Dante Level 3, Shure Wireless Workbench, OSHA 30 | Notes: Experienced mixing 48-ch DiGiCo Quantum consoles, RF coordination for 24+ channels, available full week at $750/day.',
    questions: [
      {
        key: 'dispatch_ready',
        type: 'noul',
        instructions: 'Is this technician qualified and safety-certified for immediate show dispatch?',
        trueDescription: 'Verified relevant AV experience and active safety/technical credentials.',
        falseDescription: 'Lacks verifiable AV experience or critical safety readiness.',
      },
      {
        key: 'primary_discipline',
        type: 'choice',
        instructions: 'Which primary production discipline does this candidate fit best?',
        choiceOptions: [
          { key: 'audio_rf', description: 'A1/A2 mixing, PA tuning, Dante, or RF coordination.' },
          { key: 'video_led', description: 'V1 switching, LED wall processing, projection, or streaming.' },
          { key: 'lighting_rigging', description: 'LD, grandMA console, DMX, or ETCP rigging.' },
          { key: 'general_utility', description: 'General AV setup, strikes, and stagehand support.' },
        ],
      },
      {
        key: 'seniority_level',
        type: 'score',
        instructions: 'Rate the technician seniority and autonomy level.',
        scoreLevels: [
          'Entry utility tech requiring direct lead supervision.',
          'Mid-level operator reliable on standard show setups.',
          'Senior lead operator capable of running complex rooms independently.',
          'Department lead / master systems engineer for flagship mainstages.',
        ],
      },
    ],
  },
  {
    id: 'gear-inspection',
    label: 'Gear Maintenance Triage',
    description: 'Gate rental safety, classify repair routing, and score urgency.',
    sampleInput:
      'Ticket #MNT-409: Line Array Amplifier Rack #4 returned from outdoor festival. Ch 3 NL4 speakON latch cracked; slight condensation dust on intake filter; DSP self-test passes and thermal load holds nominal after 30m burn-in.',
    questions: [
      {
        key: 'safe_for_rental',
        type: 'noul',
        instructions: 'Is this equipment safe and reliable for immediate client show deployment as-is?',
        trueDescription: 'Cosmetic wear only; electrical, mechanical, and signal paths fully intact.',
        falseDescription: 'Hardware latch/connector fault or moisture risk requires bench service first.',
      },
      {
        key: 'service_route',
        type: 'choice',
        instructions: 'Which warehouse maintenance workflow should handle this unit?',
        choiceOptions: [
          { key: 'qc_pass', description: 'Clean filter and return directly to ready shelf.' },
          { key: 'connector_bench', description: 'In-house shop connector/panel swap and PAT test.' },
          { key: 'oem_rma', description: 'Factory RMA calibration or board-level repair.' },
          { key: 'decommission', description: 'Unsafe or beyond economical repair.' },
        ],
      },
      {
        key: 'turnaround_urgency',
        type: 'score',
        instructions: 'Rate how urgently this unit must be pulled from rental circulation.',
        scoreLevels: [
          'Routine: monitor during next scheduled PM cycle.',
          'Standard bench queue: service before next rental dispatch.',
          'Priority hold: quarantine immediately to prevent show failure.',
          'Critical safety lock: immediate electrical/rigging hazard.',
        ],
      },
    ],
  },
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const DecisionsTriagePanel: React.FC = () => {
  const { quotes, applications, maintenanceRecords } = useApp();

  const [selectedPresetId, setSelectedPresetId] = useState<string>(DECISION_PRESETS[0].id);
  const [inputText, setInputText] = useState<string>(DECISION_PRESETS[0].sampleInput);
  const [questions, setQuestions] = useState<EditableQuestion[]>(DECISION_PRESETS[0].questions);
  const [attachment, setAttachment] = useState<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    dataBase64: string;
  } | null>(null);

  const [isEvaluating, setIsEvaluating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionApiResponse | null>(null);

  const handleSelectPreset = (presetId: string) => {
    const preset = DECISION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setInputText(preset.sampleInput);
    setQuestions(preset.questions.map((q) => ({ ...q })));
    setResult(null);
    setErrorMsg(null);
  };

  const handleLoadWorkspaceQuote = () => {
    const q = quotes[0];
    if (!q) return;
    setInputText(
      JSON.stringify(
        {
          quoteNumber: q.quoteNumber,
          client: q.clientCompany,
          eventName: q.eventName,
          venue: q.venueName,
          dates: `${q.loadInDate} -> ${q.showStartDate}..${q.showEndDate} -> strike ${q.strikeDate}`,
          equipmentLines: q.equipmentItems.length,
          laborLines: q.laborItems.length,
          totalAmountUsd: q.totalAmount,
          status: q.status,
        },
        null,
        2
      )
    );
    setResult(null);
  };

  const handleLoadWorkspaceCandidate = () => {
    const app = applications[0];
    if (!app) return;
    setInputText(
      `Candidate: ${app.fullName} (${app.cityState}) | Primary Role: ${app.primaryRole} | Experience: ${app.yearsExperience} yrs | Rate: $${app.requestedDayRate}/day | Certs: ${app.certifications.join(', ')} | Notes: ${app.portfolioOrResumeSummary}`
    );
    setResult(null);
  };

  const handleLoadWorkspaceMaintenance = () => {
    const m = maintenanceRecords[0];
    if (!m) return;
    setInputText(
      `Maintenance Record ${m.id} | Item: ${m.inventoryItemName} (${m.sku}) | Type: ${m.type} | Status: ${m.status} | Logged: ${m.dateLogged} | Issue: ${m.issueDescription}`
    );
    setResult(null);
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowed = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
    const mime = file.type.toLowerCase();
    if (!allowed.has(mime)) {
      setErrorMsg('Decision attachments support PDF, PNG, JPEG, or WEBP files.');
      return;
    }

    try {
      const dataBase64 = await readFileAsBase64(file);
      setAttachment({
        fileName: file.name,
        mimeType: mime,
        sizeBytes: file.size,
        dataBase64,
      });
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load attachment.');
    }
  };

  const handleAddQuestion = (type: DecisionQuestionType) => {
    const idx = questions.length + 1;
    if (type === 'noul') {
      setQuestions((prev) => [
        ...prev,
        {
          key: `check_${idx}`,
          type: 'noul',
          instructions: 'Does the input satisfy this requirement?',
          trueDescription: 'Yes, requirement satisfied.',
          falseDescription: 'No, requirement missing or unmet.',
        },
      ]);
    } else if (type === 'choice') {
      setQuestions((prev) => [
        ...prev,
        {
          key: `category_${idx}`,
          type: 'choice',
          instructions: 'Which category best matches this input?',
          choiceOptions: [
            { key: 'priority_high', description: 'Immediate attention required.' },
            { key: 'priority_standard', description: 'Standard processing queue.' },
            { key: 'other', description: 'Does not fit primary categories.' },
          ],
        },
      ]);
    } else {
      setQuestions((prev) => [
        ...prev,
        {
          key: `rubric_${idx}`,
          type: 'score',
          instructions: 'Score overall quality or fit from lowest to highest.',
          scoreLevels: [
            'Poor fit / high gaps',
            'Acceptable / baseline fit',
            'Strong / recommended fit',
          ],
        },
      ]);
    }
  };

  const handleRemoveQuestion = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRunEvaluation = async () => {
    if (isEvaluating) return;
    if (!inputText.trim() && !attachment) {
      setErrorMsg('Enter text/JSON input or attach a PDF/image to evaluate.');
      return;
    }
    if (questions.length === 0) {
      setErrorMsg('Add at least one evaluation question.');
      return;
    }

    setIsEvaluating(true);
    setErrorMsg(null);

    try {
      const payloadQuestions: Record<string, any> = {};
      for (const q of questions) {
        const cleanKey = q.key.trim().replace(/[^A-Za-z0-9_-]/g, '_');
        if (!cleanKey) continue;
        if (q.type === 'noul') {
          payloadQuestions[cleanKey] = {
            type: 'noul',
            instructions: q.instructions,
            criteria: {
              ...(q.trueDescription ? { true_description: q.trueDescription } : {}),
              ...(q.falseDescription ? { false_description: q.falseDescription } : {}),
            },
          };
        } else if (q.type === 'choice') {
          const criteria: Record<string, string> = {};
          for (const opt of q.choiceOptions || []) {
            const optKey = opt.key.trim().replace(/[^A-Za-z0-9_-]/g, '_');
            if (optKey) criteria[optKey] = opt.description || '';
          }
          payloadQuestions[cleanKey] = {
            type: 'choice',
            instructions: q.instructions,
            criteria,
          };
        } else {
          payloadQuestions[cleanKey] = {
            type: 'score',
            instructions: q.instructions,
            criteria: (q.scoreLevels || []).map((s) => s.trim()).filter(Boolean),
          };
        }
      }

      const res = await authFetch('/api/gemini/decide', {
        method: 'POST',
        body: JSON.stringify({
          inputText,
          attachment: attachment
            ? {
                fileName: attachment.fileName,
                mimeType: attachment.mimeType,
                dataBase64: attachment.dataBase64,
              }
            : undefined,
          questions: payloadQuestions,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Decisions API returned HTTP ${res.status}`);
      }

      setResult(data as DecisionApiResponse);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to evaluate decisions.');
      setResult(null);
    } finally {
      setIsEvaluating(false);
    }
  };

  const questionMetaMap = useMemo(() => {
    const map = new Map<string, EditableQuestion>();
    for (const q of questions) {
      map.set(q.key.trim().replace(/[^A-Za-z0-9_-]/g, '_'), q);
    }
    return map;
  }, [questions]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-neutral-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-white tracking-tight">
                Sort, Score &amp; Decide
              </h1>
              <span className="px-2 py-0.5 rounded border border-amber-400/30 bg-amber-400/10 text-amber-300 text-[11px] font-mono">
                gemini-decision-1
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-1">
              Calibrated Yes/No gates, single-select categorization, and ordered rubric scoring with zero output tokens.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {DECISION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                selectedPresetId === preset.id
                  ? 'bg-amber-400 text-neutral-950 border-amber-300 font-bold'
                  : 'bg-neutral-900 text-neutral-300 border-neutral-800 hover:bg-neutral-800'
              }`}
            >
              {preset.label}
            </button>
          ))}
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Input + Criteria Builder */}
        <div className="xl:col-span-7 space-y-5">
          {/* Input Card */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Evaluation Input</h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {quotes.length > 0 && (
                  <button
                    type="button"
                    onClick={handleLoadWorkspaceQuote}
                    className="px-2.5 py-1 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-md text-neutral-300 cursor-pointer"
                  >
                    Load Quote
                  </button>
                )}
                {applications.length > 0 && (
                  <button
                    type="button"
                    onClick={handleLoadWorkspaceCandidate}
                    className="px-2.5 py-1 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-md text-neutral-300 cursor-pointer"
                  >
                    Load Candidate
                  </button>
                )}
                {maintenanceRecords.length > 0 && (
                  <button
                    type="button"
                    onClick={handleLoadWorkspaceMaintenance}
                    className="px-2.5 py-1 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-md text-neutral-300 cursor-pointer"
                  >
                    Load Ticket
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              rows={6}
              placeholder="Paste RFP scope, technician credentials, equipment inspection notes, or structured JSON..."
              className="w-full bg-neutral-950 border border-neutral-800 focus:border-amber-400 rounded-lg p-3 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:outline-none resize-y"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs text-neutral-300 cursor-pointer">
                  <FileUp className="w-3.5 h-3.5 text-amber-400" />
                  <span>Attach PDF / Photo</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                    onChange={handleAttachmentUpload}
                    className="hidden"
                  />
                </label>

                {attachment && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-neutral-800 border border-neutral-700 rounded-md text-[11px] font-mono text-neutral-200">
                    <span className="truncate max-w-[160px]">{attachment.fileName}</span>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      className="text-neutral-400 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleRunEvaluation}
                disabled={isEvaluating}
                className="inline-flex items-center gap-2 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {isEvaluating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Evaluating...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Run Decision Engine</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Questions & Rubric Builder */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 pb-3">
              <div>
                <h2 className="text-sm font-bold text-white">Decision Questions &amp; Rubrics</h2>
                <p className="text-[11px] text-neutral-400">
                  Evaluated independently in parallel against shared input context
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddQuestion('noul')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded text-[11px] font-mono text-emerald-300 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Yes/No</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('choice')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded text-[11px] font-mono text-sky-300 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Category</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('score')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded text-[11px] font-mono text-amber-300 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Rubric Score</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {questions.map((q, idx) => (
                <div
                  key={`${q.key}-${idx}`}
                  className="bg-neutral-950 border border-neutral-800 rounded-lg p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase ${
                          q.type === 'noul'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : q.type === 'choice'
                            ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                            : 'bg-amber-400/10 border-amber-400/30 text-amber-300'
                        }`}
                      >
                        {q.type === 'noul' ? 'Yes/No' : q.type === 'choice' ? 'Choice' : 'Rubric'}
                      </span>
                      <input
                        type="text"
                        value={q.key}
                        onChange={(e) => {
                          const next = e.target.value;
                          setQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, key: next } : item))
                          );
                        }}
                        className="bg-neutral-900 border border-neutral-800 rounded px-2 py-0.5 text-xs font-mono text-white w-40 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(idx)}
                        className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                        title="Remove question"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={q.instructions}
                    onChange={(e) => {
                      const next = e.target.value;
                      setQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, instructions: next } : item))
                      );
                    }}
                    placeholder="Question instructions..."
                    className="w-full bg-neutral-900 border border-neutral-800 rounded px-2.5 py-1.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-400"
                  />

                  {q.type === 'choice' && q.choiceOptions && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {q.choiceOptions.map((opt, optIdx) => (
                        <div
                          key={`${opt.key}-${optIdx}`}
                          className="px-2.5 py-1.5 bg-neutral-900 border border-neutral-800/80 rounded text-[11px] flex items-center justify-between gap-2"
                        >
                          <span className="font-mono text-sky-300 truncate">{opt.key}</span>
                          <span className="text-neutral-400 truncate">{opt.description}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {q.type === 'score' && q.scoreLevels && (
                    <div className="space-y-1 pt-1">
                      {q.scoreLevels.map((lvl, lvlIdx) => (
                        <div
                          key={lvlIdx}
                          className="px-2.5 py-1 bg-neutral-900 border border-neutral-800/80 rounded text-[11px] text-neutral-300 flex items-center gap-2"
                        >
                          <span className="font-mono text-amber-400 font-bold">L{lvlIdx}</span>
                          <span className="truncate">{lvl}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Calibrated Output */}
        <div className="xl:col-span-5">
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4 sticky top-20">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-bold text-white">Calibrated Decision Output</h2>
              </div>
              {result && (
                <span className="text-[10px] font-mono px-2 py-0.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-300 tabular-nums">
                  {result.usage?.total_output_tokens ?? 0} output tokens
                </span>
              )}
            </div>

            {!result ? (
              <div className="py-16 text-center space-y-2.5">
                <Layers className="w-8 h-8 text-neutral-700 mx-auto" />
                <div className="text-xs font-medium text-neutral-300">
                  Ready to evaluate input
                </div>
                <p className="text-[11px] text-neutral-500 max-w-xs mx-auto">
                  Click Run Decision Engine to score probabilities across your Yes/No, classification, and rubric checks.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {Object.entries(result.answers || {}).map(([key, answer]) => {
                  const meta = questionMetaMap.get(key);
                  return (
                    <div
                      key={key}
                      className="bg-neutral-950 border border-neutral-800 rounded-lg p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-mono text-neutral-400">{key}</div>
                          <div className="text-xs font-semibold text-white mt-0.5">
                            {meta?.instructions || key}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono px-2 py-0.5 bg-neutral-900 border border-neutral-800 rounded text-neutral-300 shrink-0 tabular-nums">
                          {Math.round(answer.confidence * 100)}% conf
                        </span>
                      </div>

                      {answer.type === 'noul' && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span
                              className={`inline-flex items-center gap-1.5 font-bold ${
                                answer.noul >= 0.5 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{answer.noul >= 0.5 ? 'YES (PASS)' : 'NO (FAIL)'}</span>
                            </span>
                            <span className="text-neutral-300 tabular-nums">
                              P(Yes) = {(answer.noul * 100).toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-2 bg-neutral-900 rounded overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                answer.noul >= 0.5 ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.round(answer.noul * 100)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {answer.type === 'choice' && (
                        <div className="space-y-2">
                          <div className="text-xs font-mono text-sky-400 font-bold">
                            Selected: {answer.choice}
                          </div>
                          <div className="space-y-1.5">
                            {Object.entries(answer.probabilities || {})
                              .sort(([, a], [, b]) => b - a)
                              .map(([opt, prob]) => (
                                <div key={opt} className="space-y-0.5">
                                  <div className="flex items-center justify-between text-[11px] font-mono">
                                    <span
                                      className={
                                        opt === answer.choice ? 'text-white font-semibold' : 'text-neutral-400'
                                      }
                                    >
                                      {opt}
                                    </span>
                                    <span className="text-neutral-300 tabular-nums">
                                      {(prob * 100).toFixed(1)}%
                                    </span>
                                  </div>
                                  <div className="h-1.5 bg-neutral-900 rounded overflow-hidden">
                                    <div
                                      className={`h-full ${
                                        opt === answer.choice ? 'bg-sky-400' : 'bg-neutral-700'
                                      }`}
                                      style={{ width: `${Math.round(prob * 100)}%` }}
                                    />
                                  </div>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}

                      {answer.type === 'score' && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="text-amber-400 font-bold tabular-nums">
                              Score: {answer.score.toFixed(2)} /{' '}
                              {Math.max(1, Object.keys(answer.legend || {}).length - 1)}
                            </span>
                            <span className="text-neutral-300 tabular-nums">
                              {Math.round(
                                (answer.score /
                                  Math.max(1, Object.keys(answer.legend || {}).length - 1)) *
                                  100
                              )}
                              % normalized
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {Object.entries(answer.probabilities || {}).map(([levelIdx, prob]) => (
                              <div key={levelIdx} className="space-y-0.5">
                                <div className="flex items-center justify-between text-[11px] gap-2">
                                  <span className="text-neutral-300 truncate">
                                    <span className="font-mono text-amber-400 mr-1.5">
                                      L{levelIdx}
                                    </span>
                                    {answer.legend?.[levelIdx] || ''}
                                  </span>
                                  <span className="font-mono text-neutral-300 shrink-0 tabular-nums">
                                    {(prob * 100).toFixed(1)}%
                                  </span>
                                </div>
                                <div className="h-1.5 bg-neutral-900 rounded overflow-hidden">
                                  <div
                                    className="h-full bg-amber-400"
                                    style={{ width: `${Math.round(prob * 100)}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs text-neutral-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear Results</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
