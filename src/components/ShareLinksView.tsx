import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Link2Off,
  Plus,
  RefreshCw,
  Share2,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import {
  formatAccuracy,
  formatCoord,
  formatExactTime,
  formatRelativeTime,
  parseFriendlyError,
  timestampToMillis,
} from '../lib/helpers';
import { t } from '../lib/i18n';
import { buildPublicShareUrl } from '../services/shareService';
import type { OwnerCoords } from '../hooks/usePublicShareGps';
import type { GeoPermissionState, Language, PublicShare } from '../types';

interface ShareLinksViewProps {
  lang: Language;
  shares: PublicShare[];
  permission: GeoPermissionState;
  gpsAvailable: boolean;
  isLocating: boolean;
  coords: OwnerCoords | null;
  geoError: string | null;
  onClearGeoError: () => void;
  onCreateShare: (expiresInHours: number | null) => Promise<PublicShare>;
  onRefreshLocation: () => Promise<void>;
  onToggleShareEnabled: (token: string, enabled: boolean) => Promise<void>;
  onDisableAllActive: () => Promise<void>;
  onDeleteShare: (token: string) => Promise<void>;
  onPublishMessage: (message: string) => Promise<void>;
}

export const ShareLinksView: React.FC<ShareLinksViewProps> = ({
  lang,
  shares,
  permission,
  gpsAvailable,
  isLocating,
  coords,
  geoError,
  onClearGeoError,
  onCreateShare,
  onRefreshLocation,
  onToggleShareEnabled,
  onDisableAllActive,
  onDeleteShare,
  onPublishMessage,
}) => {
  const [expiryHours, setExpiryHours] = useState<string>('24');
  const [busy, setBusy] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PublicShare | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [messageBusy, setMessageBusy] = useState(false);

  const activeShares = shares.filter((s) => {
    const expMs = timestampToMillis(s.expiresAt);
    return s.sharingEnabled && (expMs === null || expMs > Date.now());
  });

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const hours = expiryHours === 'never' ? null : Number(expiryHours);
      const created = await onCreateShare(hours);
      setNewlyCreatedToken(created.token);
      setFeedback(t(lang, 'shareCreatedSuccess'));
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (token: string) => {
    const url = buildPublicShareUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken(null), 2200);
    } catch {
      setError(url);
    }
  };

  const handleNativeShare = async (token: string) => {
    const url = buildPublicShareUrl(token);
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'FamilyTrack',
          text: t(lang, 'shareNativeText'),
          url,
        });
        return;
      } catch {
        // User canceled or share unavailable; fallback to copy
      }
    }
    await handleCopy(token);
  };

  const permissionText = () => {
    if (permission === 'granted') return t(lang, 'permGranted');
    if (permission === 'denied') return t(lang, 'permDenied');
    if (permission === 'prompt') return t(lang, 'permPrompt');
    if (permission === 'unavailable') return t(lang, 'permUnavailable');
    return t(lang, 'permUnknown');
  };

  const shareStatus = (share: PublicShare) => {
    const expMs = timestampToMillis(share.expiresAt);
    if (!share.sharingEnabled) return { label: t(lang, 'shareStatusDisabled'), tone: 'text-slate-500 dark:text-slate-400' };
    if (expMs !== null && expMs <= Date.now()) {
      return { label: t(lang, 'statusExpired'), tone: 'text-amber-700 dark:text-amber-400' };
    }
    return { label: t(lang, 'shareStatusActive'), tone: 'text-emerald-700 dark:text-emerald-400' };
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Live Owner Sharing Status & Actions */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {t(lang, 'shareLinksTitle')}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              <span
                className={
                  activeShares.length > 0
                    ? 'font-medium text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                {activeShares.length > 0
                  ? `${activeShares.length} ${t(lang, 'shareActiveCountLabel')}`
                  : t(lang, 'shareNoneActiveLabel')}
              </span>
              {' · '}
              {t(lang, 'permStatus')}: {permissionText()}
              {coords && (
                <>
                  {' · '}
                  {formatAccuracy(coords.accuracy, lang)}
                </>
              )}
            </p>
            {coords && (
              <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {formatCoord(coords.latitude)}, {formatCoord(coords.longitude)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isLocating || !gpsAvailable}
              onClick={onRefreshLocation}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${isLocating ? 'animate-spin' : ''}`} />
              {isLocating ? t(lang, 'updatingGps') : t(lang, 'refreshLocationBtn')}
            </button>
            {activeShares.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    await onDisableAllActive();
                    setFeedback(t(lang, 'shareDisabledSuccess'));
                  } catch (err) {
                    setError(parseFriendlyError(err, lang));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
              >
                <Link2Off className="h-4 w-4" />
                {t(lang, 'disableSharingBtn')}
              </button>
            )}
          </div>
        </div>

        <p className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t(lang, 'foregroundWarning')}
        </p>

        {geoError && (
          <div
            role="alert"
            className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
          >
            <span>{geoError}</span>
            <button type="button" onClick={onClearGeoError} className="shrink-0 font-semibold underline">
              {t(lang, 'close')}
            </button>
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Live message</h3>
        <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">Send a message to everyone who opens any active sharing link. Their pages update automatically.</p>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} rows={3} placeholder="Write a message for your family…" className="mt-3 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-sm text-slate-900 dark:text-white" />
        <div className="mt-2 flex items-center justify-between gap-3"><span className="text-xs text-slate-500">{message.length}/500 characters</span><button type="button" disabled={messageBusy || activeShares.length === 0} onClick={async () => {setMessageBusy(true);setError(null);try{await onPublishMessage(message);setFeedback('Message sent to all active sharing links.');}catch(err){setError(parseFriendlyError(err,lang));}finally{setMessageBusy(false);}}} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{messageBusy ? 'Sending…' : 'Publish message'}</button></div>
        {activeShares.length === 0 && <p className="mt-2 text-xs text-amber-700">Create an active sharing link before publishing a message.</p>}
      </div>

      {/* Create New Sharing Link */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          {t(lang, 'createShareCardTitle')}
        </h3>
        <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          {t(lang, 'createShareCardDesc')}
        </p>

        <div className="mt-4 flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="sm:w-52">
            <label
              htmlFor="share-expiry-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              {t(lang, 'inviteExpiryLabel')}
            </label>
            <select
              id="share-expiry-select"
              value={expiryHours}
              onChange={(e) => setExpiryHours(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="1">{t(lang, 'expiry1Hour')}</option>
              <option value="24">{t(lang, 'expiry24Hours')}</option>
              <option value="168">{t(lang, 'expiry7Days')}</option>
              <option value="720">{t(lang, 'expiry30Days')}</option>
              <option value="never">{t(lang, 'expiryNever')}</option>
            </select>
          </div>

          <button
            type="button"
            disabled={busy || isLocating}
            onClick={handleCreate}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F1F3D] dark:bg-blue-600 hover:bg-[#16294F] dark:hover:bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {busy ? t(lang, 'creating') : t(lang, 'createShareBtn')}
          </button>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
          <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{t(lang, 'bearerWarning')}</span>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300 break-all">
            {error}
          </div>
        )}
        {feedback && (
          <div className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
            {feedback}
          </div>
        )}

        {newlyCreatedToken && (
          <div className="mt-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 p-4">
            <p className="text-xs font-medium text-blue-900 dark:text-blue-200 mb-2">
              {t(lang, 'shareReadyLabel')}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                readOnly
                value={buildPublicShareUrl(newlyCreatedToken)}
                className="flex-1 min-h-[40px] rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => handleCopy(newlyCreatedToken)}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
              >
                {copiedToken === newlyCreatedToken ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedToken === newlyCreatedToken ? t(lang, 'linkCopied') : t(lang, 'copyLink')}
              </button>
              <button
                type="button"
                onClick={() => handleNativeShare(newlyCreatedToken)}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-blue-900 dark:text-blue-200 whitespace-nowrap"
              >
                <Share2 className="h-3.5 w-3.5" />
                {t(lang, 'shareLink')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Generated Links List */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t(lang, 'yourShareLinksTitle')}
          </h3>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {shares.length}
          </span>
        </div>

        {shares.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t(lang, 'noShareLinksYet')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {shares.map((share) => {
              const st = shareStatus(share);
              const url = buildPublicShareUrl(share.token);
              const expMs = timestampToMillis(share.expiresAt);
              const isExpired = expMs !== null && expMs <= Date.now();
              return (
                <div key={share.token} className="px-5 py-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <Link2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                        <span className="truncate font-mono text-xs">{url}</span>
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className={`font-medium ${st.tone}`}>{st.label}</span>
                        {' · '}
                        {t(lang, 'lastUpdated')}: {formatRelativeTime(share.updatedAt, lang)}
                        {' · '}
                        {share.expiresAt
                          ? `${t(lang, 'inviteExpires')}: ${formatExactTime(share.expiresAt, lang)}`
                          : t(lang, 'expiryNever')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(share.token)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      {copiedToken === share.token ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedToken === share.token ? t(lang, 'linkCopied') : t(lang, 'copyLink')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNativeShare(share.token)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      {t(lang, 'shareLink')}
                    </button>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {t(lang, 'previewLinkBtn')}
                    </a>
                    {!isExpired && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setError(null);
                          try {
                            await onToggleShareEnabled(share.token, !share.sharingEnabled);
                          } catch (err) {
                            setError(parseFriendlyError(err, lang));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                          share.sharingEnabled
                            ? 'border-amber-200 dark:border-amber-900/70 text-amber-800 dark:text-amber-300'
                            : 'border-emerald-200 dark:border-emerald-900/70 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {share.sharingEnabled ? t(lang, 'disableLinkBtn') : t(lang, 'enableLinkBtn')}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setDeleteTarget(share)}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/70 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t(lang, 'deleteBtn')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={t(lang, 'deleteShareTitle')}
        body={t(lang, 'deleteShareBody')}
        confirmLabel={t(lang, 'deleteBtn')}
        cancelLabel={t(lang, 'cancel')}
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await onDeleteShare(deleteTarget.token);
            if (newlyCreatedToken === deleteTarget.token) setNewlyCreatedToken(null);
            setDeleteTarget(null);
          } catch (err) {
            setError(parseFriendlyError(err, lang));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
};
