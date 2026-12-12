import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { formatExactTime, formatRelativeTime, parseFriendlyError } from '../lib/helpers';
import { t } from '../lib/i18n';
import { isUserOnline, searchPublicProfiles } from '../services/profileService';
import type {
  FamilyMember,
  Language,
  MembershipRequest,
  PublicProfile,
  UserMembership,
} from '../types';

interface PeopleViewProps {
  lang: Language;
  currentUid: string;
  myProfile: PublicProfile;
  memberships: UserMembership[];
  activeFamilyId: string;
  members: FamilyMember[];
  incomingRequests: MembershipRequest[];
  outgoingRequests: MembershipRequest[];
  onSendRequest: (target: PublicProfile, familyId: string, familyName: string) => Promise<void>;
  onAcceptRequest: (req: MembershipRequest) => Promise<void>;
  onDeclineRequest: (req: MembershipRequest) => Promise<void>;
  onCancelRequest: (requestId: string) => Promise<void>;
  onCreateFamily: (name: string) => Promise<void>;
}

export const PeopleView: React.FC<PeopleViewProps> = ({
  lang,
  currentUid,
  memberships,
  activeFamilyId,
  members,
  incomingRequests,
  outgoingRequests,
  onSendRequest,
  onAcceptRequest,
  onDeclineRequest,
  onCancelRequest,
  onCreateFamily,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [results, setResults] = useState<PublicProfile[]>([]);
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedProfile, setSelectedProfile] = useState<PublicProfile | null>(null);
  const [pickerTarget, setPickerTarget] = useState<PublicProfile | null>(null);
  const [pickedFamilyId, setPickedFamilyId] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showNewFamilyPrompt, setShowNewFamilyPrompt] = useState(false);
  const [newFamilyName, setNewFamilyName] = useState('');

  const adminFamilies = useMemo(
    () => memberships.filter((m) => m.role === 'admin'),
    [memberships]
  );

  const memberUidSet = useMemo(() => new Set(members.map((m) => m.uid)), [members]);

  const pendingOutgoingByTarget = useMemo(() => {
    const map: Record<string, MembershipRequest[]> = {};
    outgoingRequests.forEach((r) => {
      if (r.status === 'pending') {
        if (!map[r.targetUid]) map[r.targetUid] = [];
        map[r.targetUid].push(r);
      }
    });
    return map;
  }, [outgoingRequests]);

  const pendingIncoming = useMemo(
    () => incomingRequests.filter((r) => r.status === 'pending'),
    [incomingRequests]
  );

  // Debounced scalable directory search
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await searchPublicProfiles(searchInput, 20, null);
        if (!cancelled) {
          setResults(res.profiles);
          setLastDoc(res.lastDoc);
          setHasMore(res.hasMore);
        }
      } catch (err) {
        if (!cancelled) setError(parseFriendlyError(err, lang));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, searchInput ? 300 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchInput, lang]);

  const handleLoadMore = async () => {
    if (!lastDoc || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const res = await searchPublicProfiles('', 20, lastDoc);
      setResults((prev) => {
        const seen = new Set(prev.map((p) => p.uid));
        return [...prev, ...res.profiles.filter((p) => !seen.has(p.uid))];
      });
      setLastDoc(res.lastDoc);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setLoadingMore(false);
    }
  };

  const initiateAddToFamily = async (target: PublicProfile) => {
    setError(null);
    setFeedback(null);
    if (adminFamilies.length === 0) {
      setShowNewFamilyPrompt(true);
      return;
    }
    if (adminFamilies.length === 1) {
      const fam = adminFamilies[0];
      setBusyId(target.uid);
      try {
        await onSendRequest(target, fam.familyId, fam.familyName);
        setFeedback(`${t(lang, 'requestSentTo')} @${target.username} (${fam.familyName})`);
      } catch (err) {
        if (err instanceof Error && err.message === 'ALREADY_MEMBER') {
          setError(t(lang, 'alreadyInFamilyError'));
        } else if (err instanceof Error && err.message === 'ALREADY_PENDING') {
          setError(t(lang, 'requestAlreadyPending'));
        } else {
          setError(parseFriendlyError(err, lang));
        }
      } finally {
        setBusyId(null);
      }
      return;
    }
    const defaultFam =
      adminFamilies.find((m) => m.familyId === activeFamilyId) || adminFamilies[0];
    setPickedFamilyId(defaultFam.familyId);
    setPickerTarget(target);
  };

  const handleConfirmFamilyPicker = async () => {
    if (!pickerTarget || !pickedFamilyId) return;
    const fam = adminFamilies.find((m) => m.familyId === pickedFamilyId);
    if (!fam) return;
    setBusyId(pickerTarget.uid);
    setError(null);
    setFeedback(null);
    try {
      await onSendRequest(pickerTarget, fam.familyId, fam.familyName);
      setFeedback(`${t(lang, 'requestSentTo')} @${pickerTarget.username} (${fam.familyName})`);
      setPickerTarget(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_MEMBER') {
        setError(t(lang, 'alreadyInFamilyError'));
      } else if (err instanceof Error && err.message === 'ALREADY_PENDING') {
        setError(t(lang, 'requestAlreadyPending'));
      } else {
        setError(parseFriendlyError(err, lang));
      }
    } finally {
      setBusyId(null);
    }
  };

  const getRelationState = (target: PublicProfile) => {
    if (target.uid === currentUid) return { kind: 'self' as const };
    const pendingList = pendingOutgoingByTarget[target.uid] || [];
    if (
      activeFamilyId &&
      adminFamilies.length === 1 &&
      adminFamilies[0].familyId === activeFamilyId &&
      memberUidSet.has(target.uid)
    ) {
      return { kind: 'member' as const };
    }
    if (adminFamilies.length === 1) {
      const req = pendingList.find((r) => r.familyId === adminFamilies[0].familyId);
      if (req) return { kind: 'pending' as const, request: req };
    }
    if (pendingList.length > 0 && adminFamilies.length === pendingList.length) {
      return { kind: 'pending' as const, request: pendingList[0] };
    }
    if (pendingList.length > 0) {
      return { kind: 'partial_pending' as const, request: pendingList[0] };
    }
    return { kind: 'eligible' as const };
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Messenger/WhatsApp-style Search Header */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {t(lang, 'peopleTitle')}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {t(lang, 'peopleSubtitle')}
            </p>
          </div>
        </div>

        <div className="mt-4 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t(lang, 'searchPeoplePlaceholder')}
            className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label={t(lang, 'clearSearch')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {adminFamilies.length === 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
            <span>{t(lang, 'createFamilyToAddHint')}</span>
            <button
              type="button"
              onClick={() => setShowNewFamilyPrompt(true)}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t(lang, 'createFamilyBtn')}
            </button>
          </div>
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
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={req.requesterName} photoURL={req.requesterPhotoURL} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {req.requesterName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {req.requesterUsername ? `@${req.requesterUsername} · ` : ''}
                      {req.familyName}
                      {' · '}
                      {req.roleToGrant === 'admin' ? t(lang, 'adminRole') : t(lang, 'memberRole')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={async () => {
                      setBusyId(req.id);
                      setError(null);
                      try {
                        await onAcceptRequest(req);
                        setFeedback(`${t(lang, 'joinedFamilySuccess')} ${req.familyName}`);
                      } catch (err) {
                        setError(parseFriendlyError(err, lang));
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {t(lang, 'acceptRequest')}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={async () => {
                      setBusyId(req.id);
                      setError(null);
                      try {
                        await onDeclineRequest(req);
                      } catch (err) {
                        setError(parseFriendlyError(err, lang));
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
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

      {/* Directory Search Results */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {searchInput ? t(lang, 'searchResultsTitle') : t(lang, 'directoryTitle')}
          </h3>
          {!loading && (
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {results.length}
            </span>
          )}
        </div>

        {loading ? (
          <div className="px-5 py-10 text-center">
            <div className="mx-auto h-7 w-7 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-blue-600 animate-spin" />
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">{t(lang, 'loading')}</p>
          </div>
        ) : results.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="mt-2.5 text-sm text-slate-500 dark:text-slate-400">
              {searchInput ? t(lang, 'noPeopleFound') : t(lang, 'directoryEmpty')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {results.map((person) => {
              const rel = getRelationState(person);
              const online = isUserOnline(person);
              return (
                <div
                  key={person.uid}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedProfile(person)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <Avatar name={person.displayName} photoURL={person.photoURL} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {person.displayName}
                        {person.uid === currentUid ? ` (${t(lang, 'you')})` : ''}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{person.username}
                        {' · '}
                        <span className={online ? 'text-emerald-700 dark:text-emerald-400' : ''}>
                          {online ? t(lang, 'online') : t(lang, 'offline')}
                        </span>
                      </p>
                    </div>
                  </button>

                  <div className="shrink-0 flex items-center gap-2">
                    {rel.kind === 'self' && (
                      <span className="text-xs text-slate-400">{t(lang, 'you')}</span>
                    )}
                    {rel.kind === 'member' && (
                      <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {t(lang, 'inFamilyStatus')}
                      </span>
                    )}
                    {rel.kind === 'pending' && (
                      <button
                        type="button"
                        disabled={busyId === rel.request.id}
                        onClick={async () => {
                          setBusyId(rel.request.id);
                          try {
                            await onCancelRequest(rel.request.id);
                          } catch (err) {
                            setError(parseFriendlyError(err, lang));
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {t(lang, 'statusPending')}
                      </button>
                    )}
                    {(rel.kind === 'eligible' || rel.kind === 'partial_pending') && (
                      <button
                        type="button"
                        disabled={busyId === person.uid}
                        onClick={() => initiateAddToFamily(person)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        {t(lang, 'addToFamily')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {hasMore && !searchInput && (
          <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 text-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={handleLoadMore}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {loadingMore ? t(lang, 'loading') : t(lang, 'loadMore')}
            </button>
          </div>
        )}
      </div>

      {/* User Public Profile Modal */}
      {selectedProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setSelectedProfile(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <Avatar name={selectedProfile.displayName} photoURL={selectedProfile.photoURL} size="lg" />
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                    {selectedProfile.displayName}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 truncate">
                    @{selectedProfile.username}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={t(lang, 'close')}
                onClick={() => setSelectedProfile(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedProfile.bio && (
              <p className="mt-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {selectedProfile.bio}
              </p>
            )}

            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              <p>
                {t(lang, 'statusLabel')}:{' '}
                <span className={isUserOnline(selectedProfile) ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-700 dark:text-slate-300'}>
                  {isUserOnline(selectedProfile) ? t(lang, 'online') : t(lang, 'offline')}
                </span>
                {selectedProfile.lastActiveAt && !isUserOnline(selectedProfile)
                  ? ` · ${formatRelativeTime(selectedProfile.lastActiveAt, lang)}`
                  : ''}
              </p>
              <p className="tabular-nums">
                {t(lang, 'memberSince')}: {formatExactTime(selectedProfile.createdAt, lang)}
              </p>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                {t(lang, 'close')}
              </button>
              {selectedProfile.uid !== currentUid && (() => {
                const rel = getRelationState(selectedProfile);
                if (rel.kind === 'member') return null;
                if (rel.kind === 'pending') {
                  return (
                    <span className="min-h-[42px] inline-flex items-center px-4 text-sm font-medium text-amber-700 dark:text-amber-400">
                      {t(lang, 'statusPending')}
                    </span>
                  );
                }
                return (
                  <button
                    type="button"
                    disabled={busyId === selectedProfile.uid}
                    onClick={async () => {
                      const target = selectedProfile;
                      setSelectedProfile(null);
                      await initiateAddToFamily(target);
                    }}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
                  >
                    <UserPlus className="h-4 w-4" />
                    {t(lang, 'addToFamily')}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Multi-Family Selector Modal */}
      <ConfirmModal
        open={Boolean(pickerTarget)}
        title={t(lang, 'chooseFamilyTitle')}
        body={pickerTarget ? `${t(lang, 'chooseFamilyBody')} @${pickerTarget.username}` : ''}
        confirmLabel={t(lang, 'sendRequestBtn')}
        cancelLabel={t(lang, 'cancel')}
        busy={Boolean(pickerTarget && busyId === pickerTarget.uid)}
        onCancel={() => setPickerTarget(null)}
        onConfirm={handleConfirmFamilyPicker}
      >
        <div className="space-y-2">
          {adminFamilies.map((fam) => (
            <label
              key={fam.familyId}
              className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 cursor-pointer transition-colors ${
                pickedFamilyId === fam.familyId
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <input
                type="radio"
                name="pickFamily"
                checked={pickedFamilyId === fam.familyId}
                onChange={() => setPickedFamilyId(fam.familyId)}
                className="accent-blue-600"
              />
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                {fam.familyName}
              </span>
            </label>
          ))}
        </div>
      </ConfirmModal>

      {/* Create Family Group prompt if user isn't admin of any group yet */}
      <ConfirmModal
        open={showNewFamilyPrompt}
        title={t(lang, 'createFamily')}
        body={t(lang, 'createFamilyToAddHint')}
        confirmLabel={t(lang, 'createFamilyBtn')}
        cancelLabel={t(lang, 'cancel')}
        busy={busyId === 'create_family'}
        onCancel={() => {
          setShowNewFamilyPrompt(false);
          setNewFamilyName('');
        }}
        onConfirm={async () => {
          if (newFamilyName.trim().length < 2) return;
          setBusyId('create_family');
          try {
            await onCreateFamily(newFamilyName.trim());
            setNewFamilyName('');
            setShowNewFamilyPrompt(false);
          } catch (err) {
            setError(parseFriendlyError(err, lang));
          } finally {
            setBusyId(null);
          }
        }}
      >
        <input
          type="text"
          maxLength={80}
          value={newFamilyName}
          onChange={(e) => setNewFamilyName(e.target.value)}
          placeholder={t(lang, 'familyNamePlaceholder')}
          className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
        />
      </ConfirmModal>
    </div>
  );
};
