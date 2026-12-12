import React, { useState } from 'react';
import {
  Check,
  LogOut,
  Plus,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { formatRelativeTime, parseFriendlyError } from '../lib/helpers';
import { t } from '../lib/i18n';
import { isUserOnline } from '../services/profileService';
import type {
  FamilyMember,
  Language,
  MembershipRequest,
  PublicProfile,
  UserMembership,
} from '../types';

interface FamilyManagementViewProps {
  lang: Language;
  user: User;
  familyId: string;
  familyName: string;
  memberships: UserMembership[];
  members: FamilyMember[];
  memberProfiles: Record<string, PublicProfile>;
  incomingRequests: MembershipRequest[];
  outgoingRequests: MembershipRequest[];
  isAdmin: boolean;
  onSwitchFamily: (fid: string) => Promise<void>;
  onCreateFamily: (name: string) => Promise<void>;
  onRenameFamily: (name: string) => Promise<void>;
  onToggleRole: (member: FamilyMember) => Promise<void>;
  onRemoveMember: (member: FamilyMember) => Promise<void>;
  onLeaveFamily: () => Promise<void>;
  onAcceptRequest: (req: MembershipRequest) => Promise<void>;
  onDeclineRequest: (req: MembershipRequest) => Promise<void>;
  onCancelRequest: (requestId: string) => Promise<void>;
  onGoToPeople: () => void;
}

export const FamilyManagementView: React.FC<FamilyManagementViewProps> = ({
  lang,
  user,
  familyId,
  familyName,
  memberships,
  members,
  memberProfiles,
  incomingRequests,
  outgoingRequests,
  isAdmin,
  onSwitchFamily,
  onCreateFamily,
  onRenameFamily,
  onToggleRole,
  onRemoveMember,
  onLeaveFamily,
  onAcceptRequest,
  onDeclineRequest,
  onCancelRequest,
  onGoToPeople,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(familyName);
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [memberToRemove, setMemberToRemove] = useState<FamilyMember | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const pendingIncoming = incomingRequests.filter((r) => r.status === 'pending');
  const pendingOutgoing = outgoingRequests.filter(
    (r) => r.status === 'pending' && r.familyId === familyId
  );

  const hasFamily = Boolean(familyId && memberships.some((m) => m.familyId === familyId));

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      await onRenameFamily(nameDraft.trim());
      setEditingName(false);
      setFeedback(t(lang, 'saved'));
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  if (!hasFamily) {
    return (
      <div className="space-y-6 max-w-3xl">
        <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
            {t(lang, 'noFamilyTitle')}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t(lang, 'noFamilyDirectSubtitle')}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewGroupModal(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              {t(lang, 'createFamily')}
            </button>
            <button
              type="button"
              onClick={onGoToPeople}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Search className="h-4 w-4" />
              {t(lang, 'navPeople')}
            </button>
          </div>
        </div>

        {pendingIncoming.length > 0 && (
          <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t(lang, 'incomingRequestsTitle')} ({pendingIncoming.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {pendingIncoming.map((req) => (
                <div
                  key={req.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={req.requesterName} photoURL={req.requesterPhotoURL} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {req.familyName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {req.requesterName}
                        {req.requesterUsername ? ` (@${req.requesterUsername})` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        setBusyId(req.id);
                        try {
                          await onAcceptRequest(req);
                        } catch (err) {
                          setError(parseFriendlyError(err, lang));
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t(lang, 'acceptRequest')}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        setBusyId(req.id);
                        try {
                          await onDeclineRequest(req);
                        } catch (err) {
                          setError(parseFriendlyError(err, lang));
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                      {t(lang, 'declineRequest')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <ConfirmModal
          open={showNewGroupModal}
          title={t(lang, 'newFamily')}
          body={t(lang, 'noFamilyDirectSubtitle')}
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
            setError(null);
            try {
              await onCreateFamily(newGroupName.trim());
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
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Group Header & Switcher */}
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
            {isAdmin && (
              <button
                type="button"
                onClick={onGoToPeople}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {t(lang, 'addPeopleBtn')}
              </button>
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
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Incoming Pending Requests */}
      {pendingIncoming.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t(lang, 'incomingRequestsTitle')} ({pendingIncoming.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingIncoming.map((req) => (
              <div
                key={req.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={req.requesterName} photoURL={req.requesterPhotoURL} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {req.familyName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {req.requesterName}
                      {req.requesterUsername ? ` (@${req.requesterUsername})` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={async () => {
                      setBusyId(req.id);
                      try {
                        await onAcceptRequest(req);
                      } catch (err) {
                        setError(parseFriendlyError(err, lang));
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {t(lang, 'acceptRequest')}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={async () => {
                      setBusyId(req.id);
                      try {
                        await onDeclineRequest(req);
                      } catch (err) {
                        setError(parseFriendlyError(err, lang));
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                    {t(lang, 'declineRequest')}
                  </button>
                </div>
              </div>
            ))}
          </div>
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
            const profile = memberProfiles[member.uid];
            const online = isUserOnline(profile);
            const displayName = profile?.displayName || member.displayName;
            const photoURL = profile?.photoURL || member.photoURL;
            return (
              <div
                key={member.uid}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar name={displayName} photoURL={photoURL} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {displayName}
                      {isSelf ? ` (${t(lang, 'you')})` : ''}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {profile?.username ? `@${profile.username} · ` : ''}
                      {member.role === 'admin' ? t(lang, 'adminRole') : t(lang, 'memberRole')}
                      {' · '}
                      <span className={online ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                        {online ? t(lang, 'online') : t(lang, 'offline')}
                      </span>
                      {' · '}
                      {member.sharingStatus === 'active'
                        ? t(lang, 'sharingActive')
                        : member.sharingStatus === 'paused'
                        ? t(lang, 'sharingPaused')
                        : t(lang, 'sharingStopped')}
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

      {/* Pending Sent Requests (Admin) */}
      {isAdmin && pendingOutgoing.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t(lang, 'sentRequestsTitle')} ({pendingOutgoing.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingOutgoing.map((req) => (
              <div
                key={req.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={req.targetName} photoURL={req.targetPhotoURL} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {req.targetName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {req.targetUsername ? `@${req.targetUsername} · ` : ''}
                      {t(lang, 'statusPending')}
                      {req.createdAt ? ` · ${formatRelativeTime(req.createdAt, lang)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={async () => {
                    setBusyId(req.id);
                    try {
                      await onCancelRequest(req.id);
                    } catch (err) {
                      setError(parseFriendlyError(err, lang));
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {t(lang, 'cancel')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Leave Family Group */}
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
        body={t(lang, 'noFamilyDirectSubtitle')}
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
          setError(null);
          try {
            await onCreateFamily(newGroupName.trim());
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
