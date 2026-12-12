import React, { useState } from 'react';
import { Bell, Check, Trash2, X } from 'lucide-react';
import { Avatar } from './Avatar';
import { formatRelativeTime, parseFriendlyError } from '../lib/helpers';
import { t } from '../lib/i18n';
import type {
  FamilyNotification,
  Language,
  MembershipRequest,
  UserNotification,
} from '../types';

interface NotificationsViewProps {
  lang: Language;
  userNotifications: UserNotification[];
  familyNotifications: FamilyNotification[];
  incomingRequests: MembershipRequest[];
  onMarkAllRead: () => Promise<void>;
  onMarkOneRead: (notifId: string) => Promise<void>;
  onDeleteOne: (notifId: string) => Promise<void>;
  onAcceptRequest: (req: MembershipRequest) => Promise<void>;
  onDeclineRequest: (req: MembershipRequest) => Promise<void>;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  lang,
  userNotifications,
  familyNotifications,
  incomingRequests,
  onMarkAllRead,
  onMarkOneRead,
  onDeleteOne,
  onAcceptRequest,
  onDeclineRequest,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingReqMap = new Map(
    incomingRequests.filter((r) => r.status === 'pending').map((r) => [r.id, r])
  );

  const unreadCount = userNotifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {t(lang, 'notifications')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t(lang, 'pushWarning')}
          </p>
        </div>
        {(unreadCount > 0 || familyNotifications.length > 0) && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="self-start sm:self-auto min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {t(lang, 'markAllRead')}
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Personal Membership & Account Notifications */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t(lang, 'requestsAndAccountTitle')}
          </h3>
          {unreadCount > 0 && (
            <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {unreadCount} {t(lang, 'unreadLabel')}
            </span>
          )}
        </div>

        {userNotifications.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <Bell className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {t(lang, 'noPersonalNotifications')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {userNotifications.map((n) => {
              const linkedReq = n.requestId ? pendingReqMap.get(n.requestId) : undefined;
              return (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.read) onMarkOneRead(n.id);
                  }}
                  className={`px-5 py-4 flex items-start gap-3.5 transition-colors ${
                    n.read
                      ? 'bg-transparent'
                      : 'bg-blue-50/60 dark:bg-blue-950/25'
                  }`}
                >
                  <Avatar name={n.actorName} photoURL={n.actorPhotoURL} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {n.title}
                      </p>
                      <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                        {formatRelativeTime(n.createdAt, lang)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {n.body}
                    </p>

                    {n.type === 'membership_request' && linkedReq && (
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === linkedReq.id}
                          onClick={async (e) => {
                            e.stopPropagation();
                            setBusyId(linkedReq.id);
                            setError(null);
                            try {
                              await onAcceptRequest(linkedReq);
                              if (!n.read) await onMarkOneRead(n.id);
                            } catch (err) {
                              setError(parseFriendlyError(err, lang));
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {t(lang, 'acceptRequest')}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === linkedReq.id}
                          onClick={async (e) => {
                            e.stopPropagation();
                            setBusyId(linkedReq.id);
                            setError(null);
                            try {
                              await onDeclineRequest(linkedReq);
                              if (!n.read) await onMarkOneRead(n.id);
                            } catch (err) {
                              setError(parseFriendlyError(err, lang));
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                        >
                          <X className="h-3.5 w-3.5" />
                          {t(lang, 'declineRequest')}
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={t(lang, 'deleteBtn')}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteOne(n.id);
                    }}
                    className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Family Group Activity Feed */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t(lang, 'familyActivityTitle')}
          </h3>
        </div>
        {familyNotifications.length === 0 ? (
          <p className="px-5 py-6 text-sm text-center text-slate-500 dark:text-slate-400">
            {t(lang, 'noNotifications')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {familyNotifications.map((n) => (
              <div key={n.id} className="px-5 py-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p
                    className={`text-sm font-semibold ${
                      n.type === 'sos_triggered'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {n.title}
                  </p>
                  <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                    {formatRelativeTime(n.createdAt, lang)}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {n.body}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
