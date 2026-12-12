import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { t } from '../lib/i18n';
import type { Language } from '../types';

interface ConfigMissingViewProps {
  lang: Language;
  onToggleLang: () => void;
}

export const ConfigMissingView: React.FC<ConfigMissingViewProps> = ({ lang, onToggleLang }) => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] dark:bg-[#0B1220] p-4 sm:p-6">
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
                {t(lang, 'configMissingTitle')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">FamilyTrack</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {lang === 'en' ? 'বাংলা' : 'English'}
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {t(lang, 'configMissingDesc')}
        </p>

        <ol className="mt-5 space-y-3 text-sm text-slate-700 dark:text-slate-200">
          {(['configStep1', 'configStep2', 'configStep3', 'configStep4'] as const).map((key, idx) => (
            <li key={key} className="flex items-start gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0F1F3D] dark:bg-blue-600 text-xs font-semibold text-white tabular-nums">
                {idx + 1}
              </span>
              <span className="leading-relaxed pt-0.5">{t(lang, key)}</span>
            </li>
          ))}
        </ol>

        <div className="mt-6 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
            Cloudflare Pages Environment Variables (.env.example)
          </p>
          <pre className="text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto leading-relaxed">
{`VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_DATABASE_ID=...`}
          </pre>
        </div>
      </div>
    </div>
  );
};
