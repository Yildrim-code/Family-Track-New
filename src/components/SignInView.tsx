import React from 'react';
import { Download, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { t } from '../lib/i18n';
import type { Language } from '../types';

interface SignInViewProps {
  lang: Language;
  onToggleLang: () => void;
  onSignIn: () => void;
  signingIn: boolean;
  error: string | null;
  hasPendingInviteLink: boolean;
}

export const SignInView: React.FC<SignInViewProps> = ({
  lang,
  onToggleLang,
  onSignIn,
  signingIn,
  error,
  hasPendingInviteLink,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = React.useState(false);

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1220] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-4 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F1F3D] text-white">
            <MapPin className="h-5 w-5 text-blue-400" />
          </div>
          <span className="text-lg font-bold tracking-tight text-[#0F1F3D] dark:text-white">
            FamilyTrack
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleLang}
          className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131D31] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          {lang === 'en' ? 'বাংলা' : 'English'}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            {hasPendingInviteLink && (
              <div className="mb-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-4 py-3 text-sm text-blue-900 dark:text-blue-200">
                {t(lang, 'inviteLinkDetected')} — {t(lang, 'continueWithGoogle')}
              </div>
            )}

            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1F3D] dark:text-white leading-[1.15] text-balance">
              {t(lang, 'signInTitle')}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-lg">
              {t(lang, 'signInSubtitle')}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <div className="mt-7 flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className="min-h-[48px] inline-flex items-center justify-center gap-3 rounded-xl bg-[#0F1F3D] dark:bg-blue-600 hover:bg-[#16294F] dark:hover:bg-blue-700 px-6 py-3 text-sm font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#FFFFFF"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                {signingIn ? t(lang, 'signingIn') : t(lang, 'continueWithGoogle')}
              </button>

              {!isInstalled && (isInstallable || isIOS) && (
                <button
                  type="button"
                  onClick={() => (isInstallable ? install() : setShowIosGuide(true))}
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131D31] px-5 py-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Download className="h-4 w-4" />
                  {isIOS ? t(lang, 'installIosBtn') : t(lang, 'installAppBtn')}
                </button>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{t(lang, 'freeBadgeNote')}</span>
            </div>

            <div className="mt-7 pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                <Lock className="h-4 w-4 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>{t(lang, 'privacyNoteShort')}</span>
              </div>
              <div className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>{t(lang, 'foregroundWarning')}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex items-stretch">
            <div className="relative w-full min-h-[260px] sm:min-h-[340px] lg:min-h-[400px] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#E6ECF2] dark:bg-[#131D31]">
              <img
                src="/src/assets/images/familytrack_signin_hero_1797094355035.jpg"
                alt="Top-down cartographic map illustration with subtle blue location rings"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover scale-[1.55]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0F1F3D]/80 via-[#0F1F3D]/15 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-5 sm:p-6 text-white">
                <p className="text-sm font-semibold">{t(lang, 'tagline')}</p>
                <p className="mt-1 text-xs text-slate-200">
                  Android · iPhone · Windows · Linux · OpenStreetMap
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {t(lang, 'iosGuideTitle')}
            </h2>
            <ol className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
              <li>{t(lang, 'iosGuideStep1')}</li>
              <li>{t(lang, 'iosGuideStep2')}</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="mt-5 min-h-[44px] w-full rounded-xl bg-[#0F1F3D] dark:bg-blue-600 py-2.5 text-sm font-medium text-white"
            >
              {t(lang, 'close')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
