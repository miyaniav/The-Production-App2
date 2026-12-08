import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Radio,
  RefreshCw,
  ShieldAlert,
  Webhook,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch, getAuthHeaders } from '../utils/apiClient';

export type WebhookEventLogStatus = 'processed' | 'failed' | 'deduplicated';

export interface WebhookEventLogEntry {
  id: string;
  eventId: string | null;
  eventType: string;
  status: WebhookEventLogStatus;
  orgId: string | null;
  subscriptionStatus: string | null;
  httpStatus: number;
  latencyMs: number;
  errorMessage: string | null;
  endpointPath: string;
  createdAt: string;
}

export interface WebhookHourlyBucket {
  hourIso: string;
  hourLabel: string;
  processed: number;
  failed: number;
  deduplicated: number;
  total: number;
}

export interface WebhookEventTypeSummary {
  eventType: string;
  processed: number;
  failed: number;
  deduplicated: number;
  total: number;
}

export interface WebhookHealthMetrics {
  windowHours: 24;
  generatedAt: string;
  stripeConfigured: boolean;
  webhookSecretConfigured: boolean;
  healthState: 'healthy' | 'degraded' | 'failing' | 'idle';
  processed24h: number;
  failed24h: number;
  deduplicated24h: number;
  total24h: number;
  successRate24h: number | null;
  avgLatencyMs24h: number;
  lastEventAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastErrorMessage: string | null;
  hourlyBuckets24h: WebhookHourlyBucket[];
  eventTypeBreakdown24h: WebhookEventTypeSummary[];
  recentEvents: WebhookEventLogEntry[];
}

interface StripeWebhookHealthWidgetProps {
  onOpenBilling?: () => void;
}

interface ChartDatum {
  hourLabel: string;
  hourIso: string;
  processed: number;
  failed: number;
  deduplicated: number;
}

const WebhookChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs shadow-xl">
      <div className="font-mono text-neutral-300 mb-1.5">{label} (Local)</div>
      <div className="space-y-1">
        {payload.map((item) => (
          <div key={item.name} className="flex items-center justify-between gap-4 font-mono">
            <span className="flex items-center gap-1.5 text-neutral-300">
              <span
                className="w-2 h-2 rounded-xs inline-block"
                style={{ backgroundColor: item.color }}
              />
              {item.name}
            </span>
            <span className="font-bold text-white tabular-nums">{item.value ?? 0}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

function formatTimeAgo(iso: string | null): string {
  if (!iso) return 'Never';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

function formatLocalTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const StripeWebhookHealthWidget: React.FC<StripeWebhookHealthWidgetProps> = ({
  onOpenBilling,
}) => {
  const { activeOrgId, currentUser } = useApp();

  const [metrics, setMetrics] = useState<WebhookHealthMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [streamState, setStreamState] = useState<'live' | 'connecting' | 'polling' | 'paused'>(
    'connecting'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reconnectAttemptRef = useRef(0);

  const fetchSnapshot = useCallback(async () => {
    if (!activeOrgId || !currentUser) return;
    setLoading(true);
    try {
      const res = await authFetch(
        `/api/billing/webhook-metrics?orgId=${encodeURIComponent(activeOrgId)}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.code === 'ORG_NOT_PROVISIONED') {
          setErrorMsg('Workspace billing record is not provisioned yet.');
        } else {
          setErrorMsg(data?.error || 'Unable to load webhook health metrics.');
        }
        return;
      }
      setMetrics(data as WebhookHealthMetrics);
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error loading webhook telemetry.');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, currentUser]);

  useEffect(() => {
    if (!activeOrgId || !currentUser) {
      setMetrics(null);
      setStreamState('paused');
      return;
    }

    let cancelled = false;
    let abortController: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectStream = async () => {
      if (cancelled) return;
      setStreamState('connecting');
      abortController = new AbortController();

      try {
        const headers = await getAuthHeaders(false);
        const res = await fetch(
          `/api/billing/webhook-metrics/stream?orgId=${encodeURIComponent(activeOrgId)}`,
          {
            method: 'GET',
            headers: {
              ...headers,
              Accept: 'text/event-stream',
            },
            signal: abortController.signal,
          }
        );

        if (!res.ok || !res.body) {
          const payload = await res.json().catch(() => ({}));
          if (payload?.code === 'ORG_NOT_PROVISIONED') {
            setErrorMsg('Workspace billing record is not provisioned yet.');
            setStreamState('paused');
            return;
          }
          throw new Error(payload?.error || `Stream returned HTTP ${res.status}`);
        }

        reconnectAttemptRef.current = 0;
        setStreamState('live');
        setErrorMsg(null);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

          let boundaryIdx = buffer.indexOf('\n\n');
          while (boundaryIdx !== -1) {
            const rawFrame = buffer.slice(0, boundaryIdx);
            buffer = buffer.slice(boundaryIdx + 2);
            boundaryIdx = buffer.indexOf('\n\n');

            const dataLines = rawFrame
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trimStart());

            if (dataLines.length > 0) {
              try {
                const parsed = JSON.parse(dataLines.join('\n')) as WebhookHealthMetrics;
                if (!cancelled) {
                  setMetrics(parsed);
                  setErrorMsg(null);
                }
              } catch {
                // Ignore malformed partial JSON frame
              }
            }
          }
        }
      } catch (err: any) {
        if (cancelled || err?.name === 'AbortError') return;
        setStreamState('polling');
      }

      if (!cancelled) {
        reconnectAttemptRef.current = Math.min(reconnectAttemptRef.current + 1, 5);
        const delayMs = Math.min(30_000, 2000 * Math.pow(2, reconnectAttemptRef.current - 1));
        reconnectTimer = setTimeout(() => {
          void fetchSnapshot();
          void connectStream();
        }, delayMs);
      }
    };

    void connectStream();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      abortController?.abort();
    };
  }, [activeOrgId, currentUser, fetchSnapshot]);

  const hourlyChartData: ChartDatum[] = useMemo(() => {
    if (!metrics?.hourlyBuckets24h) return [];
    return metrics.hourlyBuckets24h.map((bucket) => {
      const dt = new Date(bucket.hourIso);
      const localHour = Number.isNaN(dt.getTime())
        ? bucket.hourLabel
        : `${dt.getHours().toString().padStart(2, '0')}:00`;
      return {
        hourLabel: localHour,
        hourIso: bucket.hourIso,
        processed: bucket.processed,
        failed: bucket.failed,
        deduplicated: bucket.deduplicated,
      };
    });
  }, [metrics?.hourlyBuckets24h]);

  const healthMeta = useMemo(() => {
    if (!metrics) {
      return {
        label: 'Awaiting Telemetry',
        border: 'border-neutral-700',
        bg: 'bg-neutral-800/70',
        text: 'text-neutral-300',
        icon: Clock,
      };
    }
    switch (metrics.healthState) {
      case 'healthy':
        return {
          label: 'Healthy · 0 Failures',
          border: 'border-emerald-500/40',
          bg: 'bg-emerald-500/10',
          text: 'text-emerald-400',
          icon: CheckCircle2,
        };
      case 'degraded':
        return {
          label: 'Degraded · Partial Failures',
          border: 'border-amber-400/40',
          bg: 'bg-amber-400/10',
          text: 'text-amber-300',
          icon: AlertTriangle,
        };
      case 'failing':
        return {
          label: 'Failing · High Error Rate',
          border: 'border-rose-500/40',
          bg: 'bg-rose-500/10',
          text: 'text-rose-400',
          icon: ShieldAlert,
        };
      default:
        return {
          label: 'Idle · No 24h Deliveries',
          border: 'border-neutral-700',
          bg: 'bg-neutral-800/70',
          text: 'text-neutral-300',
          icon: Webhook,
        };
    }
  }, [metrics]);

  const HealthIcon = healthMeta.icon;

  return (
    <section
      aria-label="Stripe Webhook Real-Time Health"
      className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-neutral-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-400/10 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-sm font-bold text-white">
                Stripe Webhook Health (Last 24h)
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-mono ${healthMeta.bg} ${healthMeta.border} ${healthMeta.text}`}
              >
                <HealthIcon className="w-3 h-3" />
                <span>{healthMeta.label}</span>
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-1">
              Real-time event ingestion monitor for{' '}
              <code className="font-mono text-neutral-200">/api/billing/webhook</code> and{' '}
              <code className="font-mono text-neutral-200">/api/webhooks/stripe</code>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px] font-mono text-neutral-300"
            title="Server-Sent Events live connection state"
          >
            <Radio
              className={`w-3.5 h-3.5 ${
                streamState === 'live'
                  ? 'text-emerald-400 animate-pulse'
                  : streamState === 'connecting'
                  ? 'text-amber-400'
                  : 'text-neutral-500'
              }`}
            />
            <span>
              {streamState === 'live'
                ? 'LIVE STREAM'
                : streamState === 'connecting'
                ? 'CONNECTING'
                : streamState === 'polling'
                ? 'RECONNECTING'
                : 'PAUSED'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void fetchSnapshot()}
            disabled={loading || !activeOrgId}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-medium rounded-lg border border-neutral-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {onOpenBilling && (
            <button
              type="button"
              onClick={onOpenBilling}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 text-xs font-semibold rounded-lg border border-amber-400/30 cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Billing</span>
            </button>
          )}
        </div>
      </div>

      {/* Warning Banners */}
      {!activeOrgId && (
        <div className="px-4 py-3 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-neutral-400">
          Select or provision an active organization workspace to stream Stripe webhook telemetry.
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-3 bg-amber-400/10 border border-amber-400/30 rounded-lg text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {metrics && !metrics.webhookSecretConfigured && (
        <div className="px-4 py-3 bg-rose-950/30 border border-rose-800/50 rounded-lg text-xs text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              Webhook signing verification is inactive (<code className="font-mono">STRIPE_WEBHOOK_SECRET</code> not set on server). Incoming signed requests will fail verification until configured.
            </span>
          </div>
        </div>
      )}

      {/* 24h KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase text-neutral-400">Processed (24h)</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-400 tabular-nums">
            {metrics ? metrics.processed24h.toLocaleString() : '0'}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono">
            {metrics?.deduplicated24h
              ? `+${metrics.deduplicated24h} deduplicated retries`
              : `Last success: ${formatTimeAgo(metrics?.lastSuccessAt || null)}`}
          </div>
        </div>

        <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase text-neutral-400">Failed (24h)</div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              (metrics?.failed24h ?? 0) > 0 ? 'text-rose-400' : 'text-white'
            }`}
          >
            {metrics ? metrics.failed24h.toLocaleString() : '0'}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono truncate">
            {metrics?.lastFailureAt
              ? `Last failure: ${formatTimeAgo(metrics.lastFailureAt)}`
              : 'Zero failures in window'}
          </div>
        </div>

        <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase text-neutral-400">Success Rate (24h)</div>
          <div className="mt-1.5 text-2xl font-bold text-white tabular-nums">
            {metrics?.successRate24h !== null && metrics?.successRate24h !== undefined
              ? `${metrics.successRate24h}%`
              : '—'}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono">
            {metrics
              ? `${metrics.total24h} total deliveries`
              : 'Waiting for first event'}
          </div>
        </div>

        <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-4">
          <div className="text-[11px] font-mono uppercase text-neutral-400">Avg Latency</div>
          <div className="mt-1.5 text-2xl font-bold text-amber-400 tabular-nums">
            {metrics ? `${metrics.avgLatencyMs24h}ms` : '0ms'}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono">
            Last event: {formatTimeAgo(metrics?.lastEventAt || null)}
          </div>
        </div>
      </div>

      {/* Latest Error Callout */}
      {metrics?.lastErrorMessage && (
        <div className="px-4 py-2.5 bg-rose-950/25 border border-rose-900/60 rounded-lg text-xs text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="truncate">
              <strong className="font-semibold">Latest failure:</strong> {metrics.lastErrorMessage}
            </span>
          </div>
          <span className="text-[11px] font-mono text-rose-300 shrink-0">
            {formatTimeAgo(metrics.lastFailureAt)}
          </span>
        </div>
      )}

      {/* 24h Hourly Bar Chart + Event Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-neutral-950 border border-neutral-800 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-white">
              24-Hour Delivery Throughput (Processed vs. Failed)
            </div>
            <span className="text-[11px] font-mono text-neutral-500">Hourly buckets</span>
          </div>

          <div className="w-full h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={hourlyChartData}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                <XAxis
                  dataKey="hourLabel"
                  stroke="#737373"
                  fontSize={10}
                  tickLine={false}
                  axisLine={{ stroke: '#404040' }}
                  fontFamily="monospace"
                  interval={3}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#737373"
                  fontSize={10}
                  tickLine={false}
                  axisLine={{ stroke: '#404040' }}
                  fontFamily="monospace"
                  width={36}
                />
                <Tooltip
                  content={<WebhookChartTooltip />}
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace', paddingTop: '6px' }}
                />
                <Bar
                  dataKey="processed"
                  name="Processed"
                  stackId="webhooks"
                  fill="#10b981"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="failed"
                  name="Failed"
                  stackId="webhooks"
                  fill="#f43f5e"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 bg-neutral-950 border border-neutral-800 rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-2.5 mb-3">
            <div className="text-xs font-semibold text-white">Event Mix (24h)</div>
            <span className="text-[11px] font-mono text-neutral-500">
              {metrics?.eventTypeBreakdown24h.length || 0} types
            </span>
          </div>

          {!metrics || metrics.eventTypeBreakdown24h.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-xs text-neutral-500 space-y-1">
              <Webhook className="w-5 h-5 text-neutral-600 mb-1" />
              <div>No Stripe webhook events recorded in the past 24 hours.</div>
              <div className="text-[11px] text-neutral-500">
                Metrics update live as soon as Stripe delivers an event.
              </div>
            </div>
          ) : (
            <div className="space-y-2 overflow-y-auto max-h-52 pr-1">
              {metrics.eventTypeBreakdown24h.map((item) => (
                <div
                  key={item.eventType}
                  className="px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-md flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-mono text-neutral-200 truncate" title={item.eventType}>
                    {item.eventType}
                  </span>
                  <div className="flex items-center gap-3 font-mono text-[11px] shrink-0 tabular-nums">
                    <span className="text-emerald-400">{item.processed} ok</span>
                    <span className={item.failed > 0 ? 'text-rose-400 font-bold' : 'text-neutral-500'}>
                      {item.failed} fail
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Deliveries Table */}
      <div className="bg-neutral-950 border border-neutral-800 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-neutral-800 flex items-center justify-between">
          <span className="text-xs font-semibold text-white">Recent Webhook Deliveries</span>
          <span className="text-[11px] font-mono text-neutral-500">
            Showing latest {metrics?.recentEvents.length || 0} in 24h
          </span>
        </div>

        {!metrics || metrics.recentEvents.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-neutral-500">
            Waiting for incoming events on <code className="font-mono text-neutral-400">/api/billing/webhook</code>.
          </div>
        ) : (
          <div className="divide-y divide-neutral-800/80 max-h-60 overflow-y-auto">
            {metrics.recentEvents.map((ev) => (
              <div
                key={ev.id}
                className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase shrink-0 ${
                      ev.status === 'processed'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : ev.status === 'failed'
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                        : 'bg-sky-500/10 border-sky-500/30 text-sky-400'
                    }`}
                  >
                    {ev.status}
                  </span>
                  <span className="font-mono text-white truncate">{ev.eventType}</span>
                  {ev.errorMessage && (
                    <span className="text-[11px] text-rose-300 truncate" title={ev.errorMessage}>
                      — {ev.errorMessage}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px] font-mono text-neutral-400 shrink-0 tabular-nums">
                  <span>HTTP {ev.httpStatus}</span>
                  <span>{ev.latencyMs}ms</span>
                  <span>{formatLocalTime(ev.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
