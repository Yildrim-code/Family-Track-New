import React, { useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  LogOut,
  Mail,
  Plus,
  Share2,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import {
  formatExactTime,
  parseFriendlyError,
  timestampToMillis,
} from '../lib/helpers';
import { t } from '../lib/i18n';
import type {
  FamilyMember,
  Invitation,
  Language,
  MemberRole,
  UserMembership,
} from '../types';

interface FamilyViewProps {
  lang: Language;
  user: User;
  familyId: string;
  familyName: string;
  memberships: UserMembership[];
  members: FamilyMember[];
  sentInvites: Invitation[];
  isAdmin: boolean;
  onSwitchFamily: (fid: string) => Promise<void>;
  onCreateAnotherFamily: (name: string) => Promise<void>;
  onRenameFamily: (name: string) => Promise<void>;
  onCreateInvite: (params: {
    targetEmail: string;
    roleToGrant: MemberRole;
    expiresInDays: number;
  }) => Promise<Invitation>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onToggleRole: (member: FamilyMember) => Promise<void>;
  onRemoveMember: (member: FamilyMember) => Promise<void>;
  onLeaveFamily: () => Promise<void>;
}

export const FamilyView: React.FC<FamilyViewProps> = ({
  lang,
  user,
  familyId,
  familyName,
  memberships,
  members,
  sentInvites,
  isAdmin,
  onSwitchFamily,
  onCreateAnotherFamily,
  onRenameFamily,
  onCreateInvite,
  onRevokeInvite,
  onToggleRole,
  onRemoveMember,
  onLeaveFamily,
}) => {
  const [inviteMode, setInviteMode] = useState<'link' | 'email'>('link');
  const [targetEmail, setTargetEmail] = useState('');
  const [roleToGrant, setRoleToGrant] = useState<MemberRole>('member');
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [createdInvite, setCreatedInvite] = useState<Invitation | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(familyName);
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  const [memberToRemove, setMemberToRemove] = useState<FamilyMember | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buildInviteUrl = (inviteId: string) => {
    const base = window.location.origin + window.location.pathname;
    return `${base}?invite=${encodeURIComponent(inviteId)}`;
  };

  const handleCopy = async (inviteId: string) => {
    const url = buildInviteUrl(inviteId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(inviteId);
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      setError(url);
    }
  };

  const handleShare = async (inviteId: string) => {
    const url = buildInviteUrl(inviteId);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `FamilyTrack — ${familyName}`,
          text: `${t(lang, 'inviteLinkDesc')} (${familyName})`,
          url,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy(inviteId);
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const inv = await onCreateInvite({
        targetEmail: inviteMode === 'email' ? targetEmail : '',
        roleToGrant,
        expiresInDays,
      });
      setCreatedInvite(inv);
      setTargetEmail('');
      setFeedback(
        inviteMode === 'email'
          ? lang === 'bn'
            ? 'ইমেইল আমন্ত্রণ তৈরি হয়েছে।'
            : 'Email invitation created.'
          : lang === 'bn'
          ? 'মেয়াদযুক্ত লিংক তৈরি হয়েছে।'
          : 'Expiring link created.'
      );
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      await onRenameFamily(nameDraft.trim());
      setEditingName(false);
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const statusLabel = (inv: Invitation) => {
    const expMs = timestampToMillis(inv.expiresAt);
    if (inv.status === 'pending' && expMs !== null && expMs < Date.now()) {
      return t(lang, 'statusExpired');
    }
    if (inv.status === 'pending') return t(lang, 'statusPending');
    if (inv.status === 'accepted') return t(lang, 'statusAccepted');
    if (inv.status === 'rejected') return t(lang, 'statusRejected');
    return t(lang, 'statusRevoked');
  };

  return (
    <div className="space-y-6">
      {/* Group Header + Switcher */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            {editingName ? (
              <form onSubmit={handleRenameSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={80}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[40px] rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  {t(lang, 'save')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(familyName);
                    setEditingName(false);
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  {t(lang, 'cancel')}
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white truncate">
                  {familyName}
                </h2>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(familyName);
                      setEditingName(true);
                    }}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    {t(lang, 'renameGroup')}
                  </button>
                )}
              </div>
            )}
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {members.length} {t(lang, 'membersCount')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {memberships.length > 1 && (
              <select
                aria-label={t(lang, 'switchFamily')}
                value={familyId}
                onChange={(e) => onSwitchFamily(e.target.value)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100"
              >
                {memberships.map((m) => (
                  <option key={m.familyId} value={m.familyId}>
                    {m.familyName}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setShowNewGroupModal(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {t(lang, 'newFamily')}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300 break-all">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Approved Members List */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t(lang, 'familyOverview')}
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {members.map((member) => {
            const isSelf = member.uid === user.uid;
            return (
              <div
                key={member.uid}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={member.displayName} photoURL={member.photoURL} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {member.displayName}
                      {isSelf ? ` (${t(lang, 'you')})` : ''}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {member.role === 'admin' ? t(lang, 'adminRole') : t(lang, 'memberRole')}
                      {' · '}
                      {member.sharingStatus === 'active'
                        ? t(lang, 'sharingActive')
                        : member.sharingStatus === 'paused'
                        ? t(lang, 'sharingPaused')
                        : t(lang, 'sharingStopped')}
                      {member.phone ? ` · ${member.phone}` : ''}
                    </p>
                  </div>
                </div>

                {isAdmin && !isSelf && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError(null);
                        try {
                          await onToggleRole(member);
                        } catch (err) {
                          setError(parseFriendlyError(err, lang));
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      {member.role === 'admin' ? t(lang, 'makeMember') : t(lang, 'makeAdmin')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setMemberToRemove(member)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/70 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t(lang, 'removeMember')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Invite Form (Admin Only) */}
      {isAdmin && (
        <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {t(lang, 'inviteMemberTitle')}
            </h3>
          </div>

          <div className="mt-4 inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setInviteMode('link')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                inviteMode === 'link'
                  ? 'bg-white dark:bg-[#131D31] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              {t(lang, 'inviteModeLink')}
            </button>
            <button
              type="button"
              onClick={() => setInviteMode('email')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                inviteMode === 'email'
                  ? 'bg-white dark:bg-[#131D31] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              {t(lang, 'inviteModeEmail')}
            </button>
          </div>

          <form onSubmit={handleCreateInvite} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {inviteMode === 'email' && (
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {t(lang, 'inviteEmailLabel')}
                </label>
                <input
                  type="email"
                  required
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  placeholder={t(lang, 'inviteEmailPlaceholder')}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {t(lang, 'inviteEmailNote')}
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {t(lang, 'inviteRoleLabel')}
              </label>
              <select
                value={roleToGrant}
                onChange={(e) => setRoleToGrant(e.target.value as MemberRole)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="member">{t(lang, 'memberRole')}</option>
                <option value="admin">{t(lang, 'adminRole')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {t(lang, 'inviteExpiryLabel')}
              </label>
              <select
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value={1}>24 hours</option>
                <option value={7}>7 days</option>
                <option value={14}>14 days</option>
                <option value={30}>30 days</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-[#0F1F3D] dark:bg-blue-600 hover:bg-[#16294F] dark:hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {t(lang, 'generateInviteBtn')}
              </button>
            </div>
          </form>

          {createdInvite && (
            <div className="mt-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 p-4">
              <p className="text-xs font-medium text-blue-900 dark:text-blue-200 mb-2">
                {createdInvite.targetEmail || t(lang, 'openLinkInvite')} ·{' '}
                {t(lang, 'inviteExpires')}: {formatExactTime(createdInvite.expiresAt, lang)}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  value={buildInviteUrl(createdInvite.id)}
                  className="flex-1 min-h-[40px] rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-700 dark:text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => handleCopy(createdInvite.id)}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
                >
                  {copiedId === createdInvite.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId === createdInvite.id ? t(lang, 'linkCopied') : t(lang, 'copyLink')}
                </button>
                <button
                  type="button"
                  onClick={() => handleShare(createdInvite.id)}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-blue-900 dark:text-blue-200 whitespace-nowrap"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  {t(lang, 'shareLink')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sent Invitations History */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t(lang, 'sentInvitesTitle')}
          </h3>
        </div>
        {sentInvites.length === 0 ? (
          <p className="px-5 py-5 text-sm text-slate-500 dark:text-slate-400">
            {t(lang, 'noSentInvites')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sentInvites.map((inv) => {
              const expMs = timestampToMillis(inv.expiresAt);
              const isActivePending = inv.status === 'pending' && (expMs === null || expMs > Date.now());
              return (
                <div
                  key={inv.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {inv.targetEmail || t(lang, 'openLinkInvite')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {statusLabel(inv)}
                      {' · '}
                      {inv.roleToGrant === 'admin' ? t(lang, 'adminRole') : t(lang, 'memberRole')}
                      {' · '}
                      {t(lang, 'inviteExpires')}: {formatExactTime(inv.expiresAt, lang)}
                    </p>
                  </div>

                  {isAdmin && isActivePending && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(inv.id)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        {copiedId === inv.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedId === inv.id ? t(lang, 'linkCopied') : t(lang, 'copyLink')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setError(null);
                          try {
                            await onRevokeInvite(inv.id);
                          } catch (err) {
                            setError(parseFriendlyError(err, lang));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-[34px] rounded-lg border border-red-200 dark:border-red-900/70 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400"
                      >
                        {t(lang, 'revoke')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Leave Group */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowLeaveConfirm(true)}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-900/70 bg-white dark:bg-[#131D31] px-4 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
        >
          <LogOut className="h-4 w-4" />
          {t(lang, 'leaveFamily')}
        </button>
      </div>

      <ConfirmModal
        open={Boolean(memberToRemove)}
        title={t(lang, 'removeConfirmTitle')}
        body={t(lang, 'removeConfirmBody')}
        confirmLabel={t(lang, 'removeMember')}
        cancelLabel={t(lang, 'cancel')}
        tone="danger"
        busy={busy}
        onCancel={() => setMemberToRemove(null)}
        onConfirm={async () => {
          if (!memberToRemove) return;
          setBusy(true);
          try {
            await onRemoveMember(memberToRemove);
            setMemberToRemove(null);
          } catch (err) {
            setError(parseFriendlyError(err, lang));
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmModal
        open={showLeaveConfirm}
        title={t(lang, 'leaveConfirmTitle')}
        body={t(lang, 'leaveConfirmBody')}
        confirmLabel={t(lang, 'leaveFamily')}
        cancelLabel={t(lang, 'cancel')}
        tone="danger"
        busy={busy}
        onCancel={() => setShowLeaveConfirm(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await onLeaveFamily();
            setShowLeaveConfirm(false);
          } catch (err) {
            setError(parseFriendlyError(err, lang));
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmModal
        open={showNewGroupModal}
        title={t(lang, 'newFamily')}
        body={t(lang, 'noFamilySubtitle')}
        confirmLabel={t(lang, 'createFamilyBtn')}
        cancelLabel={t(lang, 'cancel')}
        busy={busy}
        onCancel={() => {
          setShowNewGroupModal(false);
          setNewGroupName('');
        }}
        onConfirm={async () => {
          if (newGroupName.trim().length < 2) return;
          setBusy(true);
          try {
            await onCreateAnotherFamily(newGroupName.trim());
            setNewGroupName('');
            setShowNewGroupModal(false);
          } catch (err) {
            setError(parseFriendlyError(err, lang));
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          type="text"
          maxLength={80}
          value={newGroupName}
          onChange={(e) => setNewGroupName(e.target.value)}
          placeholder={t(lang, 'familyNamePlaceholder')}
          className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
        />
      </ConfirmModal>
    </div>
  );
};
