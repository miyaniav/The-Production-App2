import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { ClientQuote } from '../types';
import {
  APPROVAL_LINK_TTL_OPTIONS,
  buildClientApprovalPath,
  formatApprovalCountdown,
} from '../utils/approvalToken';
import { navigateToPath } from '../utils/router';
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';

interface ClientApprovalLinkModalProps {
  isOpen: boolean;
  quote: ClientQuote | null;
  onClose: () => void;
  generatedUrlsByLinkId: Record<string, string>;
  onStoreGeneratedUrl: (linkId: string, url: string) => void;
  onOpenEmailCompose: (payload: {
    quote: ClientQuote;
    approvalUrl: string;
    expiresAt: string;
    ttlHours: number;
    recipientEmail: string;
  }) => void;
}

export const ClientApprovalLinkModal: React.FC<ClientApprovalLinkModalProps> = ({
  isOpen,
  quote,
  onClose,
  generatedUrlsByLinkId,
  onStoreGeneratedUrl,
  onOpenEmailCompose,
}) => {
  const {
    approvalLinks,
    createClientApprovalLink,
    revokeClientApprovalLink,
  } = useApp();

  const [ttlHours, setTtlHours] = useState<number>(168);
  const [recipientEmail, setRecipientEmail] = useState<string>('');
  const [revokePrevious, setRevokePrevious] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isOpen || !quote) return;
    setRecipientEmail(quote.activeApprovalLink?.recipientEmail || quote.clientEmail || '');
    setTtlHours(quote.activeApprovalLink?.ttlHours || 168);
    setErrorMsg(null);
    setCopiedLinkId(null);
  }, [isOpen, quote?.id]);

  useEffect(() => {
    if (!isOpen) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  const quoteLinks = useMemo(() => {
    if (!quote) return [];
    return approvalLinks.filter((l) => l.quoteId === quote.id);
  }, [approvalLinks, quote?.id]);

  const currentActiveLink = useMemo(() => {
    return (
      quoteLinks.find(
        (l) => !l.revoked && new Date(l.expiresAt).getTime() > nowMs
      ) || quoteLinks[0] || null
    );
  }, [quoteLinks, nowMs]);

  if (!isOpen || !quote) return null;

  const activeSessionUrl = currentActiveLink
    ? generatedUrlsByLinkId[currentActiveLink.id] || ''
    : '';
  const activeCountdown = currentActiveLink
    ? formatApprovalCountdown(currentActiveLink.expiresAt, nowMs)
    : null;
  const isCurrentActiveUsable = Boolean(
    currentActiveLink &&
      !currentActiveLink.revoked &&
      activeCountdown &&
      !activeCountdown.expired
  );

  const handleGenerateLink = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const result = await createClientApprovalLink(quote.id, {
        ttlHours,
        recipientEmail: recipientEmail.trim(),
        revokePrevious,
      });
      onStoreGeneratedUrl(result.link.id, result.url);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to generate secure approval link.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyUrl = async (url: string, linkId: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLinkId(linkId);
      setTimeout(() => setCopiedLinkId(null), 2200);
    } catch {
      setErrorMsg('Clipboard access was denied. Copy the URL manually from the field.');
    }
  };

  const handleRevoke = async (linkId: string) => {
    setRevokingId(linkId);
    setErrorMsg(null);
    try {
      await revokeClientApprovalLink(linkId);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to revoke approval link.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleOpenPreview = (url: string) => {
    try {
      const parsed = new URL(url);
      onClose();
      navigateToPath(`${parsed.pathname}${parsed.search}`);
    } catch {
      const tokenPart = url.split('token=')[1];
      if (tokenPart) {
        onClose();
        navigateToPath(buildClientApprovalPath(decodeURIComponent(tokenPart)));
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-3xl w-full p-5 sm:p-6 space-y-5 shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-neutral-800 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-400 shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-amber-400">
                Time-Limited · Read-Only · E-Sign Capability URL
              </div>
              <h2 className="text-lg font-bold text-white mt-0.5">
                Client Approval Link Generator
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5 font-mono">
                {quote.quoteNumber} · {quote.eventName} · $
                {quote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="px-3.5 py-2.5 bg-rose-950/60 border border-rose-500/40 rounded-lg text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Configuration Controls */}
        <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-xl space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>Link Expiration Window (TTL)</span>
              </label>
              <span className="font-mono text-[11px] text-neutral-400">
                Auto-expires after window
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {APPROVAL_LINK_TTL_OPTIONS.map((opt) => {
                const selected = ttlHours === opt.hours;
                return (
                  <button
                    key={opt.hours}
                    type="button"
                    onClick={() => setTtlHours(opt.hours)}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-400/15 border-amber-400 text-amber-300'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                    }`}
                  >
                    <div className="text-xs font-bold whitespace-nowrap">{opt.label}</div>
                    <div className="text-[10px] font-mono text-neutral-400">{opt.sublabel}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1">
                Authorized Recipient Email
              </label>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="client@company.com"
                className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={revokePrevious}
                  onChange={(e) => setRevokePrevious(e.target.checked)}
                  className="accent-amber-400 cursor-pointer"
                />
                <span>Revoke prior active links</span>
              </label>

              <button
                type="button"
                disabled={isGenerating}
                onClick={handleGenerateLink}
                className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-neutral-950 font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isGenerating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : currentActiveLink ? (
                  <RefreshCw className="w-3.5 h-3.5" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>
                  {isGenerating
                    ? 'Signing Token...'
                    : currentActiveLink
                    ? 'Rotate & Issue New Link'
                    : 'Generate Secure Link'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Newly Generated Active Link Panel */}
        {currentActiveLink && isCurrentActiveUsable && (
          <div className="p-4 bg-neutral-950 border border-emerald-500/35 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <Lock className="w-3.5 h-3.5" />
                <span>Active Read-Only Approval Link</span>
                <span className="text-neutral-500">·</span>
                <span className="font-mono text-neutral-300">{currentActiveLink.tokenHint}</span>
              </div>
              <div className="font-mono text-xs tabular-nums text-amber-300">
                Expires in {activeCountdown?.label} ({new Date(currentActiveLink.expiresAt).toLocaleString()})
              </div>
            </div>

            {activeSessionUrl ? (
              <>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={activeSessionUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-[11px] text-neutral-100 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl(activeSessionUrl, currentActiveLink.id)}
                    className="px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {copiedLinkId === currentActiveLink.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-amber-400" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenPreview(activeSessionUrl)}
                      className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-lg text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                      <span>Open Read-Only Client View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenEmailCompose({
                          quote,
                          approvalUrl: activeSessionUrl,
                          expiresAt: currentActiveLink.expiresAt,
                          ttlHours: currentActiveLink.ttlHours,
                          recipientEmail: recipientEmail.trim() || quote.clientEmail,
                        })
                      }
                      className="px-3 py-1.5 bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 rounded-lg text-xs font-semibold text-sky-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5 text-sky-400" />
                      <span>Send Link via Gmail</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={revokingId === currentActiveLink.id}
                    onClick={() => void handleRevoke(currentActiveLink.id)}
                    className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 rounded-lg text-xs font-semibold text-rose-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>{revokingId === currentActiveLink.id ? 'Revoking...' : 'Revoke Link'}</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-neutral-900/80 border border-neutral-800 rounded-lg text-xs text-neutral-300">
                <span>
                  Active link ({currentActiveLink.tokenHint}) was generated in an earlier session. Only its one-way SHA-256 hash is stored in Firestore — click <strong className="text-white">Rotate &amp; Issue New Link</strong> above to mint a fresh copyable URL.
                </span>
                <button
                  type="button"
                  disabled={revokingId === currentActiveLink.id}
                  onClick={() => void handleRevoke(currentActiveLink.id)}
                  className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 rounded-lg text-xs font-semibold text-rose-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Revoke</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Security Notice */}
        <div className="text-[11px] text-neutral-400 flex items-start gap-2 bg-neutral-950/50 border border-neutral-800/80 rounded-lg px-3.5 py-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Tokens are HMAC-SHA256 signed on the server with read-only permissions and an embedded expiration timestamp. Only the one-way SHA-256 token hash is persisted to Firestore.
          </span>
        </div>

        {/* Link Audit History Table */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-300">
              Issued Approval Links ({quoteLinks.length})
            </h3>
          </div>

          {quoteLinks.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-500 bg-neutral-950/50 border border-neutral-800 rounded-xl">
              No approval links have been generated for {quote.quoteNumber} yet.
            </div>
          ) : (
            <div className="border border-neutral-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-950 border-b border-neutral-800 text-[10px] font-mono uppercase text-neutral-400">
                    <tr>
                      <th className="py-2.5 px-3">Token Ref</th>
                      <th className="py-2.5 px-3">Recipient</th>
                      <th className="py-2.5 px-3">TTL</th>
                      <th className="py-2.5 px-3">Expires / Countdown</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/70 text-neutral-300">
                    {quoteLinks.map((lnk) => {
                      const cd = formatApprovalCountdown(lnk.expiresAt, nowMs);
                      const statusLabel = lnk.signedAt
                        ? 'Signed'
                        : lnk.revoked
                        ? 'Revoked'
                        : cd.expired
                        ? 'Expired'
                        : 'Active';
                      return (
                        <tr key={lnk.id} className="hover:bg-neutral-800/30">
                          <td className="py-2.5 px-3 font-mono text-[11px] text-white whitespace-nowrap">
                            {lnk.tokenHint}
                          </td>
                          <td className="py-2.5 px-3 truncate max-w-[160px]">
                            {lnk.recipientEmail || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            {lnk.ttlHours}h
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                            {lnk.revoked
                              ? 'Revoked'
                              : cd.expired
                              ? new Date(lnk.expiresAt).toLocaleDateString()
                              : `${cd.label} left`}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`font-mono text-[11px] font-semibold flex items-center gap-1 ${
                                statusLabel === 'Signed'
                                  ? 'text-emerald-400'
                                  : statusLabel === 'Active'
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                              }`}
                            >
                              {statusLabel === 'Signed' && <CheckCircle2 className="w-3 h-3" />}
                              <span>{statusLabel}</span>
                            </span>
                            {lnk.signedByName && (
                              <div className="text-[10px] text-neutral-500">
                                by {lnk.signedByName}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {!lnk.revoked && !cd.expired && !lnk.signedAt ? (
                              <button
                                type="button"
                                disabled={revokingId === lnk.id}
                                onClick={() => void handleRevoke(lnk.id)}
                                className="text-[11px] font-mono text-rose-400 hover:text-rose-300 underline cursor-pointer disabled:opacity-50"
                              >
                                Revoke
                              </button>
                            ) : (
                              <span className="text-[11px] font-mono text-neutral-600">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end pt-2 border-t border-neutral-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
