import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, MapPin, Phone } from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import {
  buildTelHref,
  formatAccuracy,
  formatCoord,
  formatExactTime,
  parseFriendlyError,
} from '../lib/helpers';
import { t } from '../lib/i18n';
import type { Language, SosAlert } from '../types';

interface SosViewProps {
  lang: Language;
  currentUid: string;
  isAdmin: boolean;
  alerts: SosAlert[];
  onTriggerSos: (message: string) => Promise<void>;
  onResolveSos: (alert: SosAlert) => Promise<void>;
  onJumpToMap: (uid: string) => void;
}

export const SosView: React.FC<SosViewProps> = ({
  lang,
  currentUid,
  isAdmin,
  alerts,
  onTriggerSos,
  onResolveSos,
  onJumpToMap,
}) => {
  const [showConfirm, setShowConfirm] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeAlerts = alerts.filter((a) => a.status === 'active');
  const resolvedAlerts = alerts.filter((a) => a.status === 'resolved');

  const handleConfirmSend = async () => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await onTriggerSos(note);
      setNote('');
      setShowConfirm(false);
      setFeedback(t(lang, 'sosSentSuccess'));
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Primary SOS Trigger Card */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          {t(lang, 'sosTitle')}
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto">
          {t(lang, 'sosSubtitle')}
        </p>

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowConfirm(true)}
            className="h-36 w-36 rounded-full bg-red-600 hover:bg-red-700 active:scale-[0.97] text-white font-bold text-xl tracking-wide shadow-lg shadow-red-600/25 flex flex-col items-center justify-center gap-1.5 transition-all disabled:opacity-60"
          >
            <AlertTriangle className="h-8 w-8" />
            <span>SOS</span>
          </button>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
          {t(lang, 'sosHonestNote')}
        </p>

        {feedback && (
          <div className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-300">
            {feedback}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
      </div>

      {/* Active Alerts */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t(lang, 'sosActiveList')} ({activeAlerts.length})
          </h3>
        </div>
        {activeAlerts.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
            {t(lang, 'sosNone')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeAlerts.map((alert) => {
              const canResolve = alert.senderId === currentUid || isAdmin;
              const tel = buildTelHref(alert.senderPhone);
              return (
                <div key={alert.id} className="px-5 py-4 bg-red-50/40 dark:bg-red-950/20">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-red-700 dark:text-red-400">
                        {alert.senderName} · {formatExactTime(alert.createdAt, lang)}
                      </p>
                      {alert.message && (
                        <p className="mt-1 text-sm text-slate-800 dark:text-slate-200">
                          {alert.message}
                        </p>
                      )}
                      <p className="mt-1 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {alert.hasLocation
                          ? `${formatCoord(alert.latitude)}, ${formatCoord(alert.longitude)} · ${formatAccuracy(alert.accuracy, lang)}`
                          : t(lang, 'sosNoLocation')}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {alert.hasLocation && (
                        <button
                          type="button"
                          onClick={() => onJumpToMap(alert.senderId)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#0F1F3D] dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {t(lang, 'sosViewOnMap')}
                        </button>
                      )}
                      {tel && (
                        <a
                          href={tel}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          {t(lang, 'callMember')}
                        </a>
                      )}
                      {canResolve && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await onResolveSos(alert);
                            } catch (err) {
                              setError(parseFriendlyError(err, lang));
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t(lang, 'sosMarkResolved')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Resolved Alerts */}
      {resolvedAlerts.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t(lang, 'sosRecentList')}
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {resolvedAlerts.slice(0, 10).map((alert) => (
              <div key={alert.id} className="px-5 py-3 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {alert.senderName}
                </span>
                {' · '}
                {formatExactTime(alert.createdAt, lang)}
                {alert.message ? ` · ${alert.message}` : ''}
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        open={showConfirm}
        title={t(lang, 'sosConfirmTitle')}
        body={t(lang, 'sosConfirmBody')}
        confirmLabel={t(lang, 'sosConfirmSend')}
        cancelLabel={t(lang, 'cancel')}
        tone="danger"
        busy={busy}
        onCancel={() => setShowConfirm(false)}
        onConfirm={handleConfirmSend}
      >
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
          {t(lang, 'sosMessageLabel')}
        </label>
        <input
          type="text"
          maxLength={280}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t(lang, 'sosMessagePlaceholder')}
          className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
        />
      </ConfirmModal>
    </div>
  );
};
