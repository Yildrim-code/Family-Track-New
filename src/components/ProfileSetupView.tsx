import React, { useEffect, useState } from 'react';
import { AtSign, Check, MapPin, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { Avatar } from './Avatar';
import { parseFriendlyError, sanitizeHttpsUrl } from '../lib/helpers';
import { t } from '../lib/i18n';
import {
  checkUsernameAvailable,
  isValidUsername,
  normalizeUsername,
  savePublicProfile,
} from '../services/profileService';
import type { Language, PublicProfile } from '../types';

interface ProfileSetupViewProps {
  user: User;
  lang: Language;
  onToggleLang: () => void;
  onSignOut: () => void;
  onProfileCreated: (profile: PublicProfile) => void;
}

function suggestUsername(user: User): string {
  const base = (user.email?.split('@')[0] || user.displayName || 'member')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  const trimmed = base.slice(0, 22);
  return trimmed.length >= 3 ? trimmed : `user_${user.uid.slice(0, 6).toLowerCase()}`;
}

export const ProfileSetupView: React.FC<ProfileSetupViewProps> = ({
  user,
  lang,
  onToggleLang,
  onSignOut,
  onProfileCreated,
}) => {
  const [username, setUsername] = useState(() => suggestUsername(user));
  const [displayName, setDisplayName] = useState(() => (user.displayName || '').trim());
  const [photoURL, setPhotoURL] = useState(() => sanitizeHttpsUrl(user.photoURL));
  const [bio, setBio] = useState('');
  const [availState, setAvailState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const clean = normalizeUsername(username);
    if (!clean) {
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
  }, [username, user.uid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeUsername(username);
    if (!isValidUsername(clean)) {
      setError(t(lang, 'usernameInvalid'));
      return;
    }
    if (availState === 'taken') {
      setError(t(lang, 'usernameTaken'));
      return;
    }
    if (!displayName.trim()) {
      setError(t(lang, 'displayNameRequired'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const profile = await savePublicProfile({
        user,
        username: clean,
        displayName: displayName.trim(),
        photoURL: photoURL.trim(),
        bio: bio.trim(),
      });
      onProfileCreated(profile);
    } catch (err) {
      if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
        setAvailState('taken');
        setError(t(lang, 'usernameTaken'));
      } else {
        setError(parseFriendlyError(err, lang));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9] dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
      <header className="h-16 px-5 sm:px-8 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131D31]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F1F3D] text-white">
            <MapPin className="h-5 w-5 text-blue-400" />
          </div>
          <span className="text-lg font-bold tracking-tight">FamilyTrack</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {lang === 'en' ? 'বাংলা' : 'English'}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {t(lang, 'signOut')}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-4">
            <Avatar name={displayName || user.displayName || 'U'} photoURL={sanitizeHttpsUrl(photoURL || user.photoURL)} size="lg" />
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {t(lang, 'setupProfileTitle')}
              </h1>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {t(lang, 'setupProfileSubtitle')}
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {t(lang, 'usernameLabel')}
              </label>
              <div className="relative">
                <AtSign className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  maxLength={30}
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                  placeholder="rahim_ahmed"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-9 pr-10 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {availState === 'available' && (
                  <Check className="h-4 w-4 text-emerald-600 absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
                {(availState === 'taken' || availState === 'invalid') && (
                  <X className="h-4 w-4 text-red-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
              </div>
              <p className="mt-1.5 text-xs">
                {availState === 'checking' && (
                  <span className="text-slate-500 dark:text-slate-400">{t(lang, 'usernameChecking')}</span>
                )}
                {availState === 'available' && (
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">{t(lang, 'usernameAvailable')}</span>
                )}
                {availState === 'taken' && (
                  <span className="text-red-600 dark:text-red-400 font-medium">{t(lang, 'usernameTaken')}</span>
                )}
                {availState === 'invalid' && (
                  <span className="text-amber-700 dark:text-amber-400">{t(lang, 'usernameInvalid')}</span>
                )}
                {availState === 'idle' && (
                  <span className="text-slate-500 dark:text-slate-400">{t(lang, 'usernameHint')}</span>
                )}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {t(lang, 'displayNameLabel')}
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t(lang, 'displayNamePlaceholder')}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {t(lang, 'photoUrlLabel')}
              </label>
              <input
                type="url"
                maxLength={500}
                value={photoURL}
                onChange={(e) => setPhotoURL(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t(lang, 'bioLabel')}
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">{bio.length}/160</span>
              </div>
              <textarea
                rows={2}
                maxLength={160}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={t(lang, 'bioPlaceholder')}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
              />
            </div>

            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t(lang, 'setupProfilePrivacyNote')}
            </p>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs sm:text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={saving || availState === 'checking' || availState === 'taken' || availState === 'invalid'}
              className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60"
            >
              {saving ? t(lang, 'saving') : t(lang, 'completeProfileBtn')}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
