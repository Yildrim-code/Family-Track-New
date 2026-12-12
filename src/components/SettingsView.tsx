import React, { useEffect, useState } from 'react';
import {
  AtSign,
  Check,
  Download,
  Globe,
  Link2,
  LogOut,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { Avatar } from './Avatar';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { formatExactTime, parseFriendlyError, sanitizeHttpsUrl } from '../lib/helpers';
import { t } from '../lib/i18n';
import {
  checkUsernameAvailable,
  isValidUsername,
  normalizeUsername,
} from '../services/profileService';
import type { GeoPermissionState, Language, PublicProfile, ThemeMode } from '../types';

interface SettingsViewProps {
  user: User;
  profile: PublicProfile | null;
  onSaveProfile: (draft: {
    username: string;
    displayName: string;
    photoURL: string;
    bio: string;
  }) => Promise<void>;
  onOpenShareLinks?: () => void;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  phone: string;
  onSavePhone: (phone: string) => Promise<void>;
  permission: GeoPermissionState;
  gpsAvailable: boolean;
  isOnline: boolean;
  lastUploadMs: number | null;
  shareHistory?: boolean;
  onToggleShareHistory?: (enabled: boolean) => Promise<void>;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  profile,
  onSaveProfile,
  onOpenShareLinks,
  lang,
  onChangeLang,
  theme,
  onChangeTheme,
  phone,
  onSavePhone,
  permission,
  gpsAvailable,
  isOnline,
  lastUploadMs,
  shareHistory = true,
  onToggleShareHistory,
  onSignOut,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [phoneDraft, setPhoneDraft] = useState(phone);
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneStatus, setPhoneStatus] = useState<string | null>(null);
  const [savingHistoryPref, setSavingHistoryPref] = useState(false);
  const [historyPrefMsg, setHistoryPrefMsg] = useState<string | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const [usernameDraft, setUsernameDraft] = useState(profile?.username || '');
  const [nameDraft, setNameDraft] = useState(profile?.displayName || user.displayName || '');
  const [photoDraft, setPhotoDraft] = useState(profile?.photoURL || sanitizeHttpsUrl(user.photoURL));
  const [bioDraft, setBioDraft] = useState(profile?.bio || '');
  const [availState, setAvailState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setUsernameDraft(profile.username);
    setNameDraft(profile.displayName);
    setPhotoDraft(profile.photoURL);
    setBioDraft(profile.bio);
  }, [profile]);

  useEffect(() => {
    const clean = normalizeUsername(usernameDraft);
    if (!clean || clean.toLowerCase() === (profile?.usernameLower || '')) {
      setAvailState('idle');
      return;
    }
    if (!isValidUsername(clean)) {
      setAvailState('invalid');
      return;
    }
    let cancelled = false;
    setAvailState('checking');
    const timer = window.setTimeout(async () => {
      try {
        const ok = await checkUsernameAvailable(clean, user.uid);
        if (!cancelled) setAvailState(ok ? 'available' : 'taken');
      } catch {
        if (!cancelled) setAvailState('idle');
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [usernameDraft, profile?.usernameLower, user.uid]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeUsername(usernameDraft);
    if (!isValidUsername(clean)) {
      setProfileError(t(lang, 'usernameInvalid'));
      return;
    }
    if (availState === 'taken') {
      setProfileError(t(lang, 'usernameTaken'));
      return;
    }
    if (!nameDraft.trim()) {
      setProfileError(t(lang, 'displayNameRequired'));
      return;
    }
    setSavingProfile(true);
    setProfileError(null);
    setProfileStatus(null);
    try {
      await onSaveProfile({
        username: clean,
        displayName: nameDraft.trim(),
        photoURL: photoDraft.trim(),
        bio: bioDraft.trim(),
      });
      setProfileStatus(t(lang, 'saved'));
      setAvailState('idle');
    } catch (err) {
      if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
        setAvailState('taken');
        setProfileError(t(lang, 'usernameTaken'));
      } else {
        setProfileError(parseFriendlyError(err, lang));
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const permissionLabel = () => {
    if (permission === 'granted') return t(lang, 'permGranted');
    if (permission === 'denied') return t(lang, 'permDenied');
    if (permission === 'prompt') return t(lang, 'permPrompt');
    if (permission === 'unavailable') return t(lang, 'permUnavailable');
    return t(lang, 'permUnknown');
  };

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPhone(true);
    setPhoneStatus(null);
    try {
      await onSavePhone(phoneDraft);
      setPhoneStatus(t(lang, 'saved'));
    } catch (err) {
      setPhoneStatus(parseFriendlyError(err, lang));
    } finally {
      setSavingPhone(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      {/* Account */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
          {t(lang, 'accountSection')}
        </h2>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar
              name={profile?.displayName || user.displayName || 'User'}
              photoURL={profile?.photoURL || user.photoURL || ''}
              size="lg"
            />
            <div className="min-w-0">
              <p className="text-base font-semibold text-slate-900 dark:text-white truncate">
                {profile?.displayName || user.displayName}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 truncate">
                {profile?.username ? `@${profile.username} · ` : ''}
                {user.email}
              </p>
              {profile?.createdAt && (
                <p className="text-xs text-slate-400 tabular-nums mt-0.5">
                  {t(lang, 'memberSince')}: {formatExactTime(profile.createdAt, lang)}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenShareLinks && (
              <button
                type="button"
                onClick={onOpenShareLinks}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Link2 className="h-4 w-4" />
                {t(lang, 'navShares')}
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              {t(lang, 'signOut')}
            </button>
          </div>
        </div>
      </div>

      {/* Edit Public FamilyTrack Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
      >
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t(lang, 'editProfileTitle')}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t(lang, 'editProfileDesc')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {t(lang, 'usernameLabel')}
            </label>
            <div className="relative">
              <AtSign className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                maxLength={30}
                value={usernameDraft}
                onChange={(e) => setUsernameDraft(e.target.value.replace(/\s+/g, ''))}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-8 pr-9 py-2 text-sm text-slate-900 dark:text-white"
              />
              {availState === 'available' && (
                <Check className="h-4 w-4 text-emerald-600 absolute right-3 top-1/2 -translate-y-1/2" />
              )}
              {(availState === 'taken' || availState === 'invalid') && (
                <X className="h-4 w-4 text-red-500 absolute right-3 top-1/2 -translate-y-1/2" />
              )}
            </div>
            {availState === 'checking' && (
              <p className="mt-1 text-xs text-slate-500">{t(lang, 'usernameChecking')}</p>
            )}
            {availState === 'available' && (
              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">{t(lang, 'usernameAvailable')}</p>
            )}
            {availState === 'taken' && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{t(lang, 'usernameTaken')}</p>
            )}
            {availState === 'invalid' && (
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{t(lang, 'usernameInvalid')}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {t(lang, 'displayNameLabel')}
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            {t(lang, 'photoUrlLabel')}
          </label>
          <input
            type="url"
            maxLength={500}
            value={photoDraft}
            onChange={(e) => setPhotoDraft(e.target.value)}
            placeholder="https://..."
            className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t(lang, 'bioLabel')}
            </label>
            <span className="text-[11px] text-slate-400 tabular-nums">{bioDraft.length}/160</span>
          </div>
          <textarea
            rows={2}
            maxLength={160}
            value={bioDraft}
            onChange={(e) => setBioDraft(e.target.value)}
            placeholder={t(lang, 'bioPlaceholder')}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white resize-none"
          />
        </div>

        {profileError && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">{profileError}</p>
        )}
        {profileStatus && (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{profileStatus}</p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile || availState === 'checking' || availState === 'taken' || availState === 'invalid'}
            className="min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {savingProfile ? t(lang, 'saving') : t(lang, 'saveProfileBtn')}
          </button>
        </div>
      </form>

      {/* Language & Appearance */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5">
          <div className="flex items-center gap-2 mb-3">
            <Globe className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t(lang, 'languageSection')}
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`min-h-[42px] rounded-xl text-sm font-medium border transition-colors ${
                lang === 'en'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {t(lang, 'englishLabel')}
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('bn')}
              className={`min-h-[42px] rounded-xl text-sm font-medium border transition-colors ${
                lang === 'bn'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {t(lang, 'bengaliLabel')}
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
            {t(lang, 'appearanceSection')}
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl text-sm font-medium border transition-colors ${
                theme === 'light'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Sun className="h-4 w-4" />
              {t(lang, 'lightTheme')}
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl text-sm font-medium border transition-colors ${
                theme === 'dark'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Moon className="h-4 w-4" />
              {t(lang, 'darkTheme')}
            </button>
          </div>
        </div>
      </div>

      {/* Emergency Phone */}
      <form
        onSubmit={handleSavePhone}
        className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5"
      >
        <div className="flex items-center gap-2">
          <Phone className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t(lang, 'phoneSection')}
          </h3>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t(lang, 'phoneHelp')}</p>
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            type="tel"
            maxLength={32}
            value={phoneDraft}
            onChange={(e) => setPhoneDraft(e.target.value)}
            placeholder={t(lang, 'phonePlaceholder')}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white tabular-nums"
          />
          <button
            type="submit"
            disabled={savingPhone}
            className="min-h-[44px] rounded-xl bg-[#0F1F3D] dark:bg-blue-600 hover:bg-[#16294F] dark:hover:bg-blue-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-60 whitespace-nowrap"
          >
            {savingPhone ? t(lang, 'saving') : t(lang, 'save')}
          </button>
        </div>
        {phoneStatus && (
          <p className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400">{phoneStatus}</p>
        )}
      </form>

      {/* Honest Device & Privacy Status */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t(lang, 'privacyStatusSection')}
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="border-b sm:border-b-0 border-slate-100 dark:border-slate-800 pb-3 sm:pb-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'permStatus')}</p>
            <p className="mt-0.5 font-medium text-slate-900 dark:text-white">{permissionLabel()}</p>
          </div>
          <div className="border-b sm:border-b-0 border-slate-100 dark:border-slate-800 pb-3 sm:pb-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'gpsAvail')}</p>
            <p className="mt-0.5 font-medium text-slate-900 dark:text-white">
              {gpsAvailable ? t(lang, 'permGranted') : t(lang, 'permUnavailable')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'internetStatus')}</p>
            <p className="mt-0.5 font-medium text-slate-900 dark:text-white">
              {isOnline ? t(lang, 'online') : t(lang, 'offline')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'lastUpdated')}</p>
            <p className="mt-0.5 font-medium text-slate-900 dark:text-white tabular-nums">
              {lastUploadMs
                ? formatExactTime(
                    { toMillis: () => lastUploadMs } as unknown as Parameters<typeof formatExactTime>[0],
                    lang
                  )
                : '—'}
            </p>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t(lang, 'whoSeesTitle')}
          </h4>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {t(lang, 'whoSeesBody')}
          </p>
        </div>

        {onToggleShareHistory && (
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {t(lang, 'shareHistorySettingTitle')}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t(lang, 'shareHistorySettingDesc')}
              </p>
              {historyPrefMsg && (
                <p className="mt-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                  {historyPrefMsg}
                </p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={shareHistory}
              disabled={savingHistoryPref}
              onClick={async () => {
                setSavingHistoryPref(true);
                setHistoryPrefMsg(null);
                try {
                  await onToggleShareHistory(!shareHistory);
                  setHistoryPrefMsg(t(lang, 'shareHistorySaved'));
                } finally {
                  setSavingHistoryPref(false);
                }
              }}
              className={`relative shrink-0 inline-flex h-7 w-12 items-center rounded-full transition-colors disabled:opacity-60 ${
                shareHistory ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  shareHistory ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        )}
      </div>

      {/* PWA Install Card */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t(lang, 'installAppTitle')}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isInstalled ? t(lang, 'alreadyInstalled') : t(lang, 'installAppDesc')}
          </p>
        </div>
        {!isInstalled && (isInstallable || isIOS) && (
          <button
            type="button"
            onClick={() => (isInstallable ? install() : setShowIosGuide(true))}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            {isIOS ? t(lang, 'installIosBtn') : t(lang, 'installAppBtn')}
          </button>
        )}
      </div>

      {/* Free Plan Limits */}
      <div className="rounded-2xl bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {t(lang, 'freeTierLimitsTitle')}
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {t(lang, 'freeTierLimitsBody')}
        </p>
        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {t(lang, 'foregroundWarning')}
        </p>
      </div>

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
