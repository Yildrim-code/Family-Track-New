import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  History,
  Map as MapIcon,
  MapPin,
  Settings,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfigMissingView } from './components/ConfigMissingView';
import { SignInView } from './components/SignInView';
import { OnboardingView } from './components/OnboardingView';
import { FamilyMapView } from './components/FamilyMapView';
import { FamilyView } from './components/FamilyView';
import { HistoryView } from './components/HistoryView';
import { SosView } from './components/SosView';
import { SettingsView } from './components/SettingsView';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { Avatar } from './components/Avatar';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useGeolocationSharing } from './hooks/useGeolocationSharing';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  testConnection,
} from './lib/firebase';
import { parseFriendlyError, timestampToMillis } from './lib/helpers';
import { t } from './lib/i18n';
import {
  acceptInvitation,
  cleanupOldOwnHistory,
  createFamilyGroup,
  createInvitation,
  fetchInvitationById,
  leaveFamilyGroup,
  rejectInvitation,
  removeFamilyMember,
  renameFamilyGroup,
  resolveSosAlert,
  revokeInvitation,
  sendSosAlert,
  syncUserOnSignIn,
  updateMemberRole,
  updateUserActiveFamily,
  updateUserLanguage,
  updateUserPhone,
} from './services/familyService';
import type {
  Family,
  FamilyMember,
  FamilyNotification,
  Invitation,
  Language,
  LocationHistoryPoint,
  MapStyle,
  MemberLocation,
  MemberRole,
  SosAlert,
  TabId,
  ThemeMode,
  UserMembership,
} from './types';

function readInitialInviteParam(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('invite') || '';
  return /^[a-zA-Z0-9_-]{16,128}$/.test(raw) ? raw : '';
}

function clearInviteParamFromUrl(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.searchParams.has('invite')) {
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  }
}

function FamilyTrackApp() {
  const isOnline = useOnlineStatus();

  const [lang, setLang] = useState<Language>(() =>
    localStorage.getItem('ft_lang') === 'bn' ? 'bn' : 'en'
  );
  const [theme, setTheme] = useState<ThemeMode>(() =>
    localStorage.getItem('ft_theme') === 'dark' ? 'dark' : 'light'
  );
  const [mapStyle, setMapStyle] = useState<MapStyle>(() =>
    localStorage.getItem('ft_map_style') === 'dark' ? 'dark' : 'light'
  );

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeFamilyId, setActiveFamilyId] = useState('');
  const [userPhone, setUserPhone] = useState('');
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [familyDoc, setFamilyDoc] = useState<Family | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [locations, setLocations] = useState<Record<string, MemberLocation>>({});
  const [historyPoints, setHistoryPoints] = useState<LocationHistoryPoint[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [notifications, setNotifications] = useState<FamilyNotification[]>([]);
  const [sentInvites, setSentInvites] = useState<Invitation[]>([]);
  const [pendingEmailInvites, setPendingEmailInvites] = useState<Invitation[]>([]);

  const [pendingInviteParam, setPendingInviteParam] = useState<string>(readInitialInviteParam);
  const [linkInvite, setLinkInvite] = useState<Invitation | null>(null);
  const [linkInviteError, setLinkInviteError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('map');
  const [focusUid, setFocusUid] = useState<string | null>(null);
  const [historyMemberUid, setHistoryMemberUid] = useState<string>('');
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [lastReadNotifMs, setLastReadNotifMs] = useState<number>(() => {
    const raw = Number(localStorage.getItem('ft_last_read_notif') || '0');
    return Number.isFinite(raw) ? raw : 0;
  });

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('ft_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('ft_lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    localStorage.setItem('ft_map_style', mapStyle);
  }, [mapStyle]);

  // Startup Firestore connectivity probe
  useEffect(() => {
    if (isFirebaseConfigured) {
      testConnection().catch(() => {});
    }
  }, []);

  // Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfileLoaded(false);
        setActiveFamilyId('');
        setMemberships([]);
        setFamilyDoc(null);
        setMembers([]);
        setLocations({});
        setHistoryPoints([]);
        setSosAlerts([]);
        setNotifications([]);
        setSentInvites([]);
        setPendingEmailInvites([]);
        return;
      }
      try {
        const { profile, privateInfo } = await syncUserOnSignIn(nextUser, lang);
        setLang(profile.language);
        setUserPhone(privateInfo.phone || '');
        setActiveFamilyId(profile.activeFamilyId || '');
        setHistoryMemberUid(nextUser.uid);
        setProfileLoaded(true);
      } catch (err) {
        setAuthError(parseFriendlyError(err, lang));
        setProfileLoaded(true);
      }
    });
    return unsub;
  }, []);

  // Resolve expiring ?invite=<token> once signed in
  useEffect(() => {
    if (!user || !pendingInviteParam || !isFirebaseConfigured) return;
    let active = true;
    fetchInvitationById(pendingInviteParam).then((inv) => {
      if (!active) return;
      if (!inv) {
        setLinkInviteError(t(lang, 'inviteInvalid'));
        setLinkInvite(null);
        return;
      }
      const expMs = timestampToMillis(inv.expiresAt);
      const userEmail = (user.email || '').toLowerCase();
      const valid =
        inv.status === 'pending' &&
        (expMs === null || expMs > Date.now()) &&
        (inv.targetEmail === '' || inv.targetEmail === userEmail);
      if (!valid) {
        setLinkInviteError(t(lang, 'inviteInvalid'));
        setLinkInvite(null);
      } else {
        setLinkInvite(inv);
        setLinkInviteError(null);
      }
    });
    return () => {
      active = false;
    };
  }, [user, pendingInviteParam, lang]);

  // Listen to user memberships index
  useEffect(() => {
    if (!authReady || !user || !isFirebaseConfigured) return;
    const path = `users/${user.uid}/memberships`;
    const q = query(collection(db, path), limit(20));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as UserMembership);
        setMemberships(items);
        setActiveFamilyId((prev) => {
          if (prev && items.some((m) => m.familyId === prev)) return prev;
          return items[0]?.familyId || '';
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, user]);

  // Listen to email-targeted pending invitations for signed-in user
  useEffect(() => {
    if (!authReady || !user?.email || !isFirebaseConfigured) return;
    const emailLower = user.email.trim().toLowerCase();
    const q = query(
      collection(db, 'invitations'),
      where('targetEmail', '==', emailLower),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        const pending = snap.docs
          .map((d) => d.data() as Invitation)
          .filter((inv) => {
            const expMs = timestampToMillis(inv.expiresAt);
            return inv.status === 'pending' && (expMs === null || expMs > now);
          });
        setPendingEmailInvites(pending);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'invitations');
      }
    );
    return unsub;
  }, [authReady, user]);

  // Real-time listeners scoped strictly to the active family group
  useEffect(() => {
    if (!authReady || !user || !activeFamilyId || !isFirebaseConfigured) {
      setFamilyDoc(null);
      setMembers([]);
      setLocations({});
      setHistoryPoints([]);
      setSosAlerts([]);
      setNotifications([]);
      setSentInvites([]);
      return;
    }

    const famPath = `families/${activeFamilyId}`;
    const unsubs = [
      onSnapshot(
        doc(db, 'families', activeFamilyId),
        (snap) => {
          setFamilyDoc(snap.exists() ? (snap.data() as Family) : null);
        },
        (err) => {
          if (String(err).includes('permission-denied')) {
            setActiveFamilyId('');
            return;
          }
          handleFirestoreError(err, OperationType.GET, famPath);
        }
      ),
      onSnapshot(
        query(collection(db, famPath, 'members'), limit(100)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as FamilyMember);
          setMembers(list);
          if (!list.some((m) => m.uid === historyMemberUid)) {
            setHistoryMemberUid(user.uid);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `${famPath}/members`);
        }
      ),
      onSnapshot(
        query(collection(db, famPath, 'locations'), limit(100)),
        (snap) => {
          const map: Record<string, MemberLocation> = {};
          snap.docs.forEach((d) => {
            map[d.id] = d.data() as MemberLocation;
          });
          setLocations(map);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `${famPath}/locations`);
        }
      ),
      onSnapshot(
        query(
          collection(db, famPath, 'locationHistory'),
          orderBy('recordedAt', 'desc'),
          limit(200)
        ),
        (snap) => {
          setHistoryPoints(snap.docs.map((d) => d.data() as LocationHistoryPoint));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `${famPath}/locationHistory`);
        }
      ),
      onSnapshot(
        query(collection(db, famPath, 'sosAlerts'), orderBy('createdAt', 'desc'), limit(40)),
        (snap) => {
          setSosAlerts(snap.docs.map((d) => d.data() as SosAlert));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `${famPath}/sosAlerts`);
        }
      ),
      onSnapshot(
        query(
          collection(db, famPath, 'notifications'),
          orderBy('createdAt', 'desc'),
          limit(50)
        ),
        (snap) => {
          setNotifications(snap.docs.map((d) => d.data() as FamilyNotification));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `${famPath}/notifications`);
        }
      ),
      onSnapshot(
        query(
          collection(db, 'invitations'),
          where('familyId', '==', activeFamilyId),
          limit(50)
        ),
        (snap) => {
          const sorted = snap.docs
            .map((d) => d.data() as Invitation)
            .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0));
          setSentInvites(sorted);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'invitations');
        }
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [authReady, user, activeFamilyId]);

  const myMember = useMemo(
    () => members.find((m) => m.uid === user?.uid) || null,
    [members, user?.uid]
  );
  const isAdmin = myMember?.role === 'admin';
  const mySharingStatus = myMember?.sharingStatus || 'stopped';

  const geo = useGeolocationSharing({
    user,
    familyId: activeFamilyId,
    serverSharingStatus: mySharingStatus,
    isOnline,
  });

  const activeSosAlerts = useMemo(
    () => sosAlerts.filter((a) => a.status === 'active'),
    [sosAlerts]
  );

  const unreadNotifCount = useMemo(
    () =>
      notifications.filter((n) => (timestampToMillis(n.createdAt) ?? 0) > lastReadNotifMs).length,
    [notifications, lastReadNotifMs]
  );

  const handleLanguageChange = async (next: Language) => {
    setLang(next);
    if (user && isFirebaseConfigured) {
      await updateUserLanguage(user.uid, next).catch(() => {});
    }
  };

  const handleThemeChange = (next: ThemeMode) => {
    setTheme(next);
    setMapStyle(next);
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(parseFriendlyError(err, lang));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleAcceptInvite = async (invite: Invitation) => {
    if (!user) return;
    const fid = await acceptInvitation(user, invite, userPhone);
    setActiveFamilyId(fid);
    setLinkInvite(null);
    setPendingInviteParam('');
    clearInviteParamFromUrl();
  };

  const handleTriggerSos = async (message: string) => {
    if (!user || !activeFamilyId) return;
    let loc: { latitude: number; longitude: number; accuracy: number } | null = null;
    try {
      const sample = await geo.requestCurrentPosition();
      loc = {
        latitude: sample.latitude,
        longitude: sample.longitude,
        accuracy: sample.accuracy,
      };
    } catch {
      // Honest fallback if permission denied or GPS unavailable
      loc = null;
    }
    await sendSosAlert({
      familyId: activeFamilyId,
      user,
      phone: userPhone || myMember?.phone || '',
      message,
      location: loc,
    });
  };

  if (!isFirebaseConfigured) {
    return (
      <ConfigMissingView
        lang={lang}
        onToggleLang={() => handleLanguageChange(lang === 'en' ? 'bn' : 'en')}
      />
    );
  }

  if (!authReady || (user && !profileLoaded)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] dark:bg-[#0B1220]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-blue-600 animate-spin" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{t(lang, 'loading')}</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInView
        lang={lang}
        onToggleLang={() => handleLanguageChange(lang === 'en' ? 'bn' : 'en')}
        onSignIn={handleGoogleSignIn}
        signingIn={signingIn}
        error={authError}
        hasPendingInviteLink={Boolean(pendingInviteParam)}
      />
    );
  }

  if (!activeFamilyId && memberships.length === 0) {
    return (
      <OnboardingView
        user={user}
        lang={lang}
        onToggleLang={() => handleLanguageChange(lang === 'en' ? 'bn' : 'en')}
        onSignOut={handleSignOut}
        pendingEmailInvites={pendingEmailInvites}
        linkInvite={linkInvite}
        linkInviteError={linkInviteError}
        onClearLinkInvite={() => {
          setLinkInvite(null);
          setLinkInviteError(null);
          setPendingInviteParam('');
          clearInviteParamFromUrl();
        }}
        onCreateFamily={async (name) => {
          const fid = await createFamilyGroup(user, name, userPhone);
          setActiveFamilyId(fid);
        }}
        onAcceptInvite={handleAcceptInvite}
        onRejectInvite={async (inv) => {
          await rejectInvitation(user, inv.id);
        }}
      />
    );
  }

  const navItems: { id: TabId; label: string; icon: typeof MapIcon }[] = [
    { id: 'map', label: t(lang, 'navMap'), icon: MapIcon },
    { id: 'family', label: t(lang, 'navFamily'), icon: Users },
    { id: 'history', label: t(lang, 'navHistory'), icon: History },
    { id: 'sos', label: t(lang, 'navSos'), icon: AlertTriangle },
    { id: 'settings', label: t(lang, 'navSettings'), icon: Settings },
  ];

  const familyName = familyDoc?.name || memberships.find((m) => m.familyId === activeFamilyId)?.familyName || 'FamilyTrack';

  const openNotifications = () => {
    setShowNotifDrawer(true);
  };

  const markAllRead = () => {
    const now = Date.now();
    setLastReadNotifMs(now);
    localStorage.setItem('ft_last_read_notif', String(now));
  };

  return (
    <div className="min-h-screen flex bg-[#F4F6F9] dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
      {/* Desktop Dark Navy Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0F1F3D] text-white border-r border-slate-800/60">
        <div className="px-6 py-5 flex items-center gap-2.5 border-b border-white/10">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600/20 border border-blue-500/30">
            <MapPin className="h-5 w-5 text-blue-400" />
          </div>
          <span className="text-lg font-bold tracking-tight">FamilyTrack</span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const isSos = item.id === 'sos';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? isSos
                      ? 'bg-red-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {isSos && activeSosAlerts.length > 0 && (
                  <span className="text-xs font-mono font-bold tabular-nums">
                    {activeSosAlerts.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10">
          <div className="flex items-center gap-3">
            <Avatar name={user.displayName || 'User'} photoURL={user.photoURL || ''} size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">{user.displayName}</p>
              <p className="text-xs text-slate-400 truncate">
                {isAdmin ? t(lang, 'adminRole') : t(lang, 'memberRole')}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Compact Sticky Header */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white/95 dark:bg-[#131D31]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <MapPin className="h-5 w-5 text-blue-600 dark:text-blue-400 lg:hidden shrink-0" />
            <h1 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              {navItems.find((i) => i.id === activeTab)?.label || 'FamilyTrack'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openNotifications}
              aria-label={t(lang, 'notifications')}
              className="relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Offline Banner */}
        {!isOnline && (
          <div className="bg-amber-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>{t(lang, 'offlineBanner')}</span>
          </div>
        )}

        {/* Real-time Active SOS Banner */}
        {activeSosAlerts.length > 0 && activeTab !== 'sos' && (
          <div className="bg-red-600 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {t(lang, 'sosActiveBanner')}: {activeSosAlerts[0].senderName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('sos')}
              className="rounded-lg bg-white text-red-700 px-3 py-1 text-xs font-bold whitespace-nowrap"
            >
              {t(lang, 'navSos')}
            </button>
          </div>
        )}

        {/* Pending Invite Link Banner for users already in a family */}
        {linkInvite && (
          <div className="mx-4 sm:mx-6 mt-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-sm text-blue-950 dark:text-blue-100">
              <span className="font-semibold">{t(lang, 'inviteLinkDetected')}:</span>{' '}
              {linkInvite.familyName}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleAcceptInvite(linkInvite)}
                className="min-h-[36px] rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                {t(lang, 'acceptInvite')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLinkInvite(null);
                  setPendingInviteParam('');
                  clearInviteParamFromUrl();
                }}
                className="min-h-[36px] rounded-lg border border-blue-300 dark:border-blue-700 px-3 py-1.5 text-xs font-medium text-blue-900 dark:text-blue-200"
              >
                {t(lang, 'close')}
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeTab === 'map' && (
            <FamilyMapView
              lang={lang}
              familyName={familyName}
              currentUid={user.uid}
              members={members}
              locations={locations}
              mapStyle={mapStyle}
              onToggleMapStyle={() => setMapStyle((s) => (s === 'light' ? 'dark' : 'light'))}
              focusUid={focusUid}
              onClearFocusUid={() => setFocusUid(null)}
              mySharingStatus={mySharingStatus}
              isLocating={geo.isLocating}
              geoError={geo.geoError}
              onClearGeoError={geo.clearGeoError}
              onStartSharing={geo.startSharing}
              onPauseSharing={geo.pauseSharing}
              onStopSharing={geo.stopSharing}
              onRefreshNow={() => geo.captureAndUpload(true)}
              onViewMemberHistory={(uid) => {
                setHistoryMemberUid(uid);
                setActiveTab('history');
              }}
            />
          )}

          {activeTab === 'family' && (
            <FamilyView
              lang={lang}
              user={user}
              familyId={activeFamilyId}
              familyName={familyName}
              memberships={memberships}
              members={members}
              sentInvites={sentInvites}
              isAdmin={isAdmin}
              onSwitchFamily={async (fid) => {
                setActiveFamilyId(fid);
                await updateUserActiveFamily(user.uid, fid);
              }}
              onCreateAnotherFamily={async (name) => {
                const fid = await createFamilyGroup(user, name, userPhone);
                setActiveFamilyId(fid);
              }}
              onRenameFamily={(name) => renameFamilyGroup(activeFamilyId, name)}
              onCreateInvite={({ targetEmail, roleToGrant, expiresInDays }) =>
                createInvitation({
                  familyId: activeFamilyId,
                  familyName,
                  actor: user,
                  targetEmail,
                  roleToGrant: roleToGrant as MemberRole,
                  expiresInDays,
                })
              }
              onRevokeInvite={revokeInvitation}
              onToggleRole={(m) =>
                updateMemberRole(activeFamilyId, m.uid, m.role === 'admin' ? 'member' : 'admin')
              }
              onRemoveMember={(m) =>
                removeFamilyMember(activeFamilyId, m.uid, m.displayName, user)
              }
              onLeaveFamily={async () => {
                await leaveFamilyGroup(activeFamilyId, user);
                setActiveFamilyId('');
              }}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              lang={lang}
              currentUid={user.uid}
              members={members}
              selectedMemberUid={historyMemberUid || user.uid}
              onSelectMemberUid={setHistoryMemberUid}
              historyPoints={historyPoints}
              mapStyle={mapStyle}
              onCleanupOldHistory={() => cleanupOldOwnHistory(activeFamilyId, user.uid)}
            />
          )}

          {activeTab === 'sos' && (
            <SosView
              lang={lang}
              currentUid={user.uid}
              isAdmin={isAdmin}
              alerts={sosAlerts}
              onTriggerSos={handleTriggerSos}
              onResolveSos={(alert) =>
                resolveSosAlert(activeFamilyId, alert.id, user, alert.senderName)
              }
              onJumpToMap={(uid) => {
                setFocusUid(uid);
                setActiveTab('map');
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              lang={lang}
              onChangeLang={handleLanguageChange}
              theme={theme}
              onChangeTheme={handleThemeChange}
              phone={userPhone}
              onSavePhone={async (p) => {
                const saved = await updateUserPhone(user.uid, p, activeFamilyId);
                setUserPhone(saved);
              }}
              permission={geo.permission}
              gpsAvailable={geo.gpsAvailable}
              isOnline={isOnline}
              lastUploadMs={geo.lastUploadMs}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (≤ 15% height cap) */}
      <nav
        aria-label="Primary"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#131D31]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const isSos = item.id === 'sos';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                  active
                    ? isSos
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
                {isSos && activeSosAlerts.length > 0 && (
                  <span className="absolute top-2 right-4 h-2 w-2 rounded-full bg-red-600" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <NotificationsDrawer
        open={showNotifDrawer}
        lang={lang}
        notifications={notifications}
        lastReadMs={lastReadNotifMs}
        onMarkAllRead={markAllRead}
        onClose={() => setShowNotifDrawer(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FamilyTrackApp />
    </ErrorBoundary>
  );
}
