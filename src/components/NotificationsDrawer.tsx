import React from 'react';
import { Bell, X } from 'lucide-react';
import { formatRelativeTime } from '../lib/helpers';
import { t } from '../lib/i18n';
import type { FamilyNotification, Language } from '../types';

interface NotificationsDrawerProps {
  open: boolean;
  lang: Language;
  notifications: FamilyNotification[];
  lastReadMs: number;
  onMarkAllRead: () => void;
  onClose: () => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  lang,
  notifications,
  onMarkAllRead,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
      <div className="w-full max-w-sm bg-white dark:bg-[#131D31] h-full border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t(lang, 'notifications')}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                {t(lang, 'markAllRead')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t(lang, 'close')}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <p className="px-5 py-2.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
          {t(lang, 'pushWarning')}
        </p>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {notifications.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t(lang, 'noNotifications')}
            </p>
          ) : (
            notifications.map((n) => (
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
            ))
          )}
        </div>
      </div>
    </div>
  );
};
