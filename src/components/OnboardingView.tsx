import React, { useState } from 'react';
import { Check, LogOut, Mail, Plus, ShieldCheck, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { Avatar } from './Avatar';
import { formatExactTime, parseFriendlyError } from '../lib/helpers';
import { t } from '../lib/i18n';
import type { Invitation, Language } from '../types';

interface OnboardingViewProps {
  user: User;
  lang: Language;
  onToggleLang: () => void;
  onSignOut: () => void;
  pendingEmailInvites: Invitation[];
  linkInvite: Invitation | null;
  linkInviteError: string | null;
  onClearLinkInvite: () => void;
  onCreateFamily: (name: string) => Promise<void>;
  onAcceptInvite: (invite: Invitation) => Promise<void>;
  onRejectInvite: (invite: Invitation) => Promise<void>;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  user,
  lang,
  onToggleLang,
  onSignOut,
  pendingEmailInvites,
  linkInvite,
  linkInviteError,
  onClearLinkInvite,
  onCreateFamily,
  onAcceptInvite,
  onRejectInvite,
}) => {
  const [familyName, setFamilyName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = familyName.trim();
    if (cleaned.length < 2) {
      setError(lang === 'bn' ? 'কমপক্ষে ২ অক্ষরের নাম লিখুন।' : 'Please enter at least 2 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreateFamily(cleaned);
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async (invite: Invitation) => {
    setBusy(true);
    setError(null);
    try {
      await onAcceptInvite(invite);
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (invite: Invitation) => {
    setBusy(true);
    setError(null);
    try {
      await onRejectInvite(invite);
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1220] flex flex-col">
      <header className="w-full max-w-4xl mx-auto px-5 py-4 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={user.displayName || 'User'} photoURL={user.photoURL || ''} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {user.displayName}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131D31] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            {lang === 'en' ? 'বাংলা' : 'English'}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131D31] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t(lang, 'signOut')}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-5 py-8 sm:py-12">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1F3D] dark:text-white tracking-tight">
          {t(lang, 'noFamilyTitle')}
        </h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl">
          {t(lang, 'noFamilySubtitle')}
        </p>

        {error && (
          <div className="mt-5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {linkInviteError && (
          <div className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            <span>{linkInviteError}</span>
            <button
              type="button"
              onClick={onClearLinkInvite}
              className="text-xs font-semibold underline shrink-0"
            >
              {t(lang, 'close')}
            </button>
          </div>
        )}

        {linkInvite && (
          <div className="mt-6 rounded-2xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-[#131D31] p-6 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  {t(lang, 'inviteLinkDetected')}
                </p>
                <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
                  {linkInvite.familyName}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {t(lang, 'inviteRole')}:{' '}
                  {linkInvite.roleToGrant === 'admin' ? t(lang, 'adminRole') : t(lang, 'memberRole')}
                  {' · '}
                  {t(lang, 'inviteExpires')}: {formatExactTime(linkInvite.expiresAt, lang)}
                </p>
              </div>
              <ShieldCheck className="h-6 w-6 text-blue-600 dark:text-blue-400 shrink-0" />
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAccept(linkInvite)}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {t(lang, 'acceptInvite')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onClearLinkInvite}
                className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                {t(lang, 'cancel')}
              </button>
            </div>
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          <form
            onSubmit={handleCreate}
            className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2.5 text-[#0F1F3D] dark:text-blue-400">
                <Plus className="h-5 w-5" />
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {t(lang, 'createFamily')}
                </h2>
              </div>
              <label
                htmlFor="new-family-name"
                className="mt-5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                {t(lang, 'familyNameLabel')}
              </label>
              <input
                id="new-family-name"
                type="text"
                maxLength={80}
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder={t(lang, 'familyNamePlaceholder')}
                className="mt-2 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-6 min-h-[46px] w-full rounded-xl bg-[#0F1F3D] dark:bg-blue-600 hover:bg-[#16294F] dark:hover:bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60"
            >
              {busy ? t(lang, 'creating') : t(lang, 'createFamilyBtn')}
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 flex flex-col">
            <div className="flex items-center gap-2.5">
              <Mail className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {t(lang, 'pendingInvitesTitle')}
              </h2>
            </div>

            {pendingEmailInvites.length === 0 ? (
              <p className="mt-5 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                {t(lang, 'noPendingInvites')}
              </p>
            ) : (
              <div className="mt-4 space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
                {pendingEmailInvites.map((inv) => (
                  <div key={inv.id} className="pt-3 first:pt-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {inv.familyName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {inv.roleToGrant === 'admin' ? t(lang, 'adminRole') : t(lang, 'memberRole')}
                      {' · '}
                      {t(lang, 'inviteExpires')}: {formatExactTime(inv.expiresAt, lang)}
                    </p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAccept(inv)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {t(lang, 'acceptInvite')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReject(inv)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 disabled:opacity-60"
                      >
                        <X className="h-3.5 w-3.5" />
                        {t(lang, 'rejectInvite')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
