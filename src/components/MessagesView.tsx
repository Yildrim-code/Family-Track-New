import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { MessageSquare, Send, Trash2, Users } from 'lucide-react';
import type { User } from 'firebase/auth';
import { Avatar } from './Avatar';
import { db } from '../lib/firebase';
import { formatClockTime, formatExactTime, parseFriendlyError } from '../lib/helpers';
import { t } from '../lib/i18n';
import { isUserOnline } from '../services/profileService';
import {
  buildDirectThreadId,
  deleteFamilyMessage,
  sendDirectMessage,
  sendFamilyMessage,
} from '../services/messageService';
import type {
  FamilyMember,
  FamilyMessage,
  Language,
  PublicProfile,
} from '../types';

interface MessagesViewProps {
  lang: Language;
  user: User;
  myProfile: PublicProfile;
  familyId: string;
  familyName: string;
  members: FamilyMember[];
  memberProfiles: Record<string, PublicProfile>;
  isAdmin: boolean;
  initialRecipientUid?: string | null;
  onClearInitialRecipient?: () => void;
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  lang,
  user,
  myProfile,
  familyId,
  familyName,
  members,
  memberProfiles,
  isAdmin,
  initialRecipientUid,
  onClearInitialRecipient,
}) => {
  // 'family' or a target member's uid
  const [activePeerUid, setActivePeerUid] = useState<string>(
    () => initialRecipientUid || 'family'
  );
  const [messages, setMessages] = useState<FamilyMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialRecipientUid) {
      setActivePeerUid(initialRecipientUid);
      onClearInitialRecipient?.();
    }
  }, [initialRecipientUid, onClearInitialRecipient]);

  const otherMembers = useMemo(
    () =>
      members
        .filter((m) => m.uid !== user.uid)
        .sort((a, b) =>
          (memberProfiles[a.uid]?.displayName || a.displayName).localeCompare(
            memberProfiles[b.uid]?.displayName || b.displayName
          )
        ),
    [members, memberProfiles, user.uid]
  );

  // If the active direct peer left the family, fall back to family chat
  useEffect(() => {
    if (activePeerUid !== 'family' && !otherMembers.some((m) => m.uid === activePeerUid)) {
      setActivePeerUid('family');
    }
  }, [activePeerUid, otherMembers]);

  const activeThreadId =
    activePeerUid === 'family'
      ? undefined
      : buildDirectThreadId(user.uid, activePeerUid);

  useEffect(() => {
    if (!familyId) {
      setMessages([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const colPath = activeThreadId
      ? `families/${familyId}/directThreads/${activeThreadId}/messages`
      : `families/${familyId}/messages`;

    const q = query(collection(db, colPath), orderBy('createdAt', 'desc'), limit(120));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as FamilyMessage)
          .reverse();
        setMessages(list);
        setLoading(false);
      },
      (err) => {
        setError(parseFriendlyError(err, lang));
        setLoading(false);
      }
    );
    return unsub;
  }, [familyId, activeThreadId, lang]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activePeerUid]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !familyId || sending) return;
    setSending(true);
    setError(null);
    try {
      if (activePeerUid === 'family') {
        await sendFamilyMessage({
          familyId,
          sender: user,
          senderProfile: myProfile,
          text: trimmed,
        });
      } else {
        await sendDirectMessage({
          familyId,
          sender: user,
          senderProfile: myProfile,
          recipientUid: activePeerUid,
          text: trimmed,
        });
      }
      setDraft('');
    } catch (err) {
      setError(parseFriendlyError(err, lang));
    } finally {
      setSending(false);
    }
  };

  const activePeerMember =
    activePeerUid === 'family'
      ? null
      : otherMembers.find((m) => m.uid === activePeerUid) || null;
  const activePeerProfile = activePeerMember
    ? memberProfiles[activePeerMember.uid] || null
    : null;

  if (!familyId) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-7 text-center space-y-2">
        <MessageSquare className="mx-auto h-7 w-7 text-blue-600 dark:text-blue-400" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          {t(lang, 'messagesTitle')}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t(lang, 'noFamilyDirectSubtitle')}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-8.5rem)] lg:h-[calc(100vh-6.5rem)] min-h-[480px]">
      {/* Conversation Selector */}
      <aside className="lg:col-span-4 xl:col-span-3 rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden max-h-56 lg:max-h-none">
        <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t(lang, 'messagesTitle')}
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          <button
            type="button"
            onClick={() => setActivePeerUid('family')}
            className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors ${
              activePeerUid === 'family'
                ? 'bg-blue-50 dark:bg-blue-950/40'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F1F3D] dark:bg-blue-600 text-white">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {t(lang, 'familyChat')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {familyName} · {members.length} {t(lang, 'membersCount')}
              </p>
            </div>
          </button>

          {otherMembers.length > 0 && (
            <div className="px-4 pt-3 pb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              {t(lang, 'directMessages')}
            </div>
          )}

          {otherMembers.map((m) => {
            const p = memberProfiles[m.uid];
            const displayName = p?.displayName || m.displayName;
            const online = isUserOnline(p);
            const active = activePeerUid === m.uid;
            return (
              <button
                key={m.uid}
                type="button"
                onClick={() => setActivePeerUid(m.uid)}
                className={`w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <Avatar name={displayName} photoURL={p?.photoURL || m.photoURL} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {displayName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {p?.username ? `@${p.username} · ` : ''}
                    <span className={online ? 'text-emerald-700 dark:text-emerald-400' : ''}>
                      {online ? t(lang, 'onlineLabel') : t(lang, 'offlineLabel')}
                    </span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Active Chat Thread */}
      <section className="lg:col-span-8 xl:col-span-9 rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden flex-1">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          {activePeerUid === 'family' ? (
            <>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F1F3D] dark:bg-blue-600 text-white">
                <Users className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {t(lang, 'familyChat')} · {familyName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {members.length} {t(lang, 'membersCount')}
                </p>
              </div>
            </>
          ) : (
            <>
              <Avatar
                name={activePeerProfile?.displayName || activePeerMember?.displayName || 'Member'}
                photoURL={activePeerProfile?.photoURL || activePeerMember?.photoURL || ''}
                size="sm"
              />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {activePeerProfile?.displayName || activePeerMember?.displayName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activePeerProfile?.username ? `@${activePeerProfile.username} · ` : ''}
                  {t(lang, 'directMessages')}
                </p>
              </div>
            </>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 bg-[#F8FAFC] dark:bg-[#0D1526]">
          {loading ? (
            <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
              {t(lang, 'loading')}
            </p>
          ) : messages.length === 0 ? (
            <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-10">
              {t(lang, 'noMessagesYet')}
            </p>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderId === user.uid;
              const canDelete = isMine || (!activeThreadId && isAdmin);
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  {!isMine && (
                    <Avatar name={msg.senderName} photoURL={msg.senderPhotoURL} size="sm" />
                  )}
                  <div
                    className={`group max-w-[80%] sm:max-w-[68%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                      isMine
                        ? 'bg-blue-600 text-white rounded-br-sm'
                        : 'bg-white dark:bg-[#162138] text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/80 rounded-bl-sm'
                    }`}
                  >
                    {!isMine && activePeerUid === 'family' && (
                      <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mb-0.5">
                        {msg.senderName}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                    <div
                      className={`mt-1 flex items-center justify-end gap-2 text-[10px] tabular-nums ${
                        isMine ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      <span title={formatExactTime(msg.createdAt, lang)}>
                        {formatClockTime(msg.createdAt, lang)}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          aria-label={t(lang, 'deleteBtn')}
                          onClick={() =>
                            deleteFamilyMessage(familyId, msg.id, activeThreadId).catch(() => {})
                          }
                          className="opacity-70 hover:opacity-100 transition-opacity"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div className="px-4 py-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border-t border-red-200 dark:border-red-900">
            {error}
          </div>
        )}

        <form
          onSubmit={handleSend}
          className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#131D31] flex items-center gap-2"
        >
          <input
            type="text"
            value={draft}
            maxLength={1000}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t(lang, 'messagePlaceholder')}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{t(lang, 'sendBtn')}</span>
          </button>
        </form>
      </section>
    </div>
  );
};
