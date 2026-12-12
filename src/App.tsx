import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  History,
  Link2,
  Map as MapIcon,
  MapPin,
  Settings,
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
import { PublicShareViewer } from './components/PublicShareViewer';
import { ShareLinksView } from './components/ShareLinksView';
import { FamilyMapView } from './components/FamilyMapView';
import { HistoryView } from './components/HistoryView';
import { SosView } from './components/SosView';
import { SettingsView } from './components/SettingsView';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { Avatar } from './components/Avatar';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePublicShareGps } from './hooks/usePublicShareGps';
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
  cleanupOldOwnHistory,
  resolveSosAlert,
  sendSosAlert,
  setSharingStatus,
  syncUserOnSignIn,
  updateUserLanguage,
  updateUserPhone,
} from './services/familyService';
import {
  createPublicShare,
  deletePublicShare,
  disableAllPublicShares,
  setPublicShareEnabled,
} from './services/shareService';
import type {
  Family,
  FamilyMember,
  FamilyNotification,
  Language,
  LocationHistoryPoint,
  MapStyle,
  MemberLocation,
  PublicShare,
  SosAlert,
  TabId,
  ThemeMode,
  UserMembership,
} from './types';

function readShareParam(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('share')) return null;
  return params.get('share') || '';
}

function FamilyTrackOwnerApp() {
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

  const [publicShares, setPublicShares] = useState<PublicShare[]>([]);
  const [familyDoc, setFamilyDoc] = useState<Family | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [locations, setLocations] = useState<Record<string, MemberLocation>>({});
  const [historyPoints, setHistoryPoints] = useState<LocationHistoryPoint[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [notifications, setNotifications] = useState<FamilyNotification[]>([]);

  const [activeTab, setActiveTab] = useState<TabId>('shares');
  const [focusUid, setFocusUid] = useState<string | null>(null);
  const [historyMemberUid, setHistoryMemberUid] = useState<string>('');
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [lastReadNotifMs, setLastReadNotifMs] = useState<number>(() => {
    const raw = Number(localStorage.getItem('ft_last_read_notif') || '0');
    return Number.isFinite(raw) ? raw : 0;
  });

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

  useEffect(() => {
    if (isFirebaseConfigured) {
      testConnection().catch(() => {});
    }
  }, []);

  // Auth listener (owner only)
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
        setPublicShares([]);
        setFamilyDoc(null);
        setMembers([]);
        setLocations({});
        setHistoryPoints([]);
        setSosAlerts([]);
        setNotifications([]);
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

  // Listen to the owner's own public sharing links (strictly scoped by ownerUid)
  useEffect(() => {
    if (!authReady || !user || !isFirebaseConfigured) return;
    const q = query(
      collection(db, 'publicShares'),
      where('ownerUid', '==', user.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as PublicShare)
          .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0));
        setPublicShares(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'publicShares');
      }
    );
    return unsub;
  }, [authReady, user]);

  // Preserve existing family memberships & data if the owner belongs to an existing group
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

  useEffect(() => {
    if (!authReady || !user || !activeFamilyId || !isFirebaseConfigured) {
      setFamilyDoc(null);
      setMembers([]);
      setLocations({});
      setHistoryPoints([]);
      setSosAlerts([]);
      setNotifications([]);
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
    ];

    return () => unsubs.forEach((u) => u());
  }, [authReady, user, activeFamilyId]);

  const activeShareTokens = useMemo(() => {
    const now = Date.now();
    return publicShares
      .filter((s) => {
        const expMs = timestampToMillis(s.expiresAt);
        return s.sharingEnabled && (expMs === null || expMs > now);
      })
      .map((s) => s.token);
  }, [publicShares]);

  const ownerGps = usePublicShareGps({
    user,
    activeShareTokens,
    activeFamilyId,
    isOnline,
  });

  const myMember = useMemo(
    () => members.find((m) => m.uid === user?.uid) || null,
    [members, user?.uid]
  );
  const isAdmin = myMember?.role === 'admin';
  const hasFamily = Boolean(activeFamilyId && familyDoc);

  // Merge owner's live GPS into map view even if they don't belong to a family group
  const mapMembers = useMemo<FamilyMember[]>(() => {
    if (members.length > 0) return members;
    if (!user) return [];
    return [
      {
        uid: user.uid,
        familyId: 'personal',
        displayName: user.displayName || 'Owner',
        photoURL: user.photoURL || '',
        phone: userPhone,
        role: 'admin',
        sharingStatus: activeShareTokens.length > 0 ? 'active' : 'stopped',
        joinedViaInviteId: '',
      },
    ];
  }, [members, user, userPhone, activeShareTokens.length]);

  const mapLocations = useMemo<Record<string, MemberLocation>>(() => {
    if (!user) return locations;
    if (locations[user.uid] || !ownerGps.coords) return locations;
    return {
      ...locations,
      [user.uid]: {
        userId: user.uid,
        familyId: activeFamilyId || 'personal',
        latitude: ownerGps.coords.latitude,
        longitude: ownerGps.coords.longitude,
        accuracy: ownerGps.coords.accuracy,
        sharingStatus: activeShareTokens.length > 0 ? 'active' : 'stopped',
        timestamp: {
          toMillis: () => ownerGps.coords!.capturedAtMs,
        } as unknown as MemberLocation['timestamp'],
      },
    };
  }, [locations, user, ownerGps.coords, activeFamilyId, activeShareTokens.length]);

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

  const handleCreatePublicShare = async (expiresInHours: number | null) => {
    if (!user) throw new Error('Please sign in first.');
    let initialCoords: { latitude: number; longitude: number; accuracy: number } | null = null;
    try {
      const sample = await ownerGps.requestPosition();
      initialCoords = {
        latitude: sample.latitude,
        longitude: sample.longitude,
        accuracy: sample.accuracy,
      };
    } catch {
      // Allow creating link even if GPS resolves moments later; user can press Refresh Location.
      initialCoords = ownerGps.coords
        ? {
            latitude: ownerGps.coords.latitude,
            longitude: ownerGps.coords.longitude,
            accuracy: ownerGps.coords.accuracy,
          }
        : null;
    }
    return createPublicShare({
      user,
      expiresInHours,
      initialCoords,
    });
  };

  const handleTriggerSos = async (message: string) => {
    if (!user || !activeFamilyId) return;
    let loc: { latitude: number; longitude: number; accuracy: number } | null = null;
    try {
      const sample = await ownerGps.requestPosition();
      loc = {
        latitude: sample.latitude,
        longitude: sample.longitude,
        accuracy: sample.accuracy,
      };
    } catch {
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
        hasPendingInviteLink={false}
      />
    );
  }

  const navItems: { id: TabId; label: string; icon: typeof MapIcon }[] = [
    { id: 'shares', label: t(lang, 'navShares'), icon: Link2 },
    { id: 'map', label: t(lang, 'navMap'), icon: MapIcon },
    ...(hasFamily
      ? [
          { id: 'history' as TabId, label: t(lang, 'navHistory'), icon: History },
          { id: 'sos' as TabId, label: t(lang, 'navSos'), icon: AlertTriangle },
        ]
      : []),
    { id: 'settings', label: t(lang, 'navSettings'), icon: Settings },
  ];

  const familyName =
    familyDoc?.name ||
    memberships.find((m) => m.familyId === activeFamilyId)?.familyName ||
    (user.displayName ? `${user.displayName}'s Location` : 'FamilyTrack');

  const markAllRead = () => {
    const now = Date.now();
    setLastReadNotifMs(now);
    localStorage.setItem('ft_last_read_notif', String(now));
  };

  const mapSharingStatus =
    activeShareTokens.length > 0
      ? 'active'
      : myMember?.sharingStatus || 'stopped';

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
                {activeShareTokens.length > 0
                  ? `${activeShareTokens.length} ${t(lang, 'shareActiveCountLabel')}`
                  : t(lang, 'shareNoneActiveLabel')}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white/95 dark:bg-[#131D31]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <MapPin className="h-5 w-5 text-blue-600 dark:text-blue-400 lg:hidden shrink-0" />
            <h1 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              {navItems.find((i) => i.id === activeTab)?.label || 'FamilyTrack'}
            </h1>
          </div>

          {hasFamily && (
            <button
              type="button"
              onClick={() => setShowNotifDrawer(true)}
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
          )}
        </header>

        {!isOnline && (
          <div className="bg-amber-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>{t(lang, 'offlineBanner')}</span>
          </div>
        )}

        {hasFamily && activeSosAlerts.length > 0 && activeTab !== 'sos' && (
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

        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeTab === 'shares' && (
            <ShareLinksView
              lang={lang}
              shares={publicShares}
              permission={ownerGps.permission}
              gpsAvailable={ownerGps.gpsAvailable}
              isLocating={ownerGps.isLocating}
              coords={ownerGps.coords}
              geoError={ownerGps.geoError}
              onClearGeoError={ownerGps.clearGeoError}
              onCreateShare={handleCreatePublicShare}
              onRefreshLocation={async () => {
                await ownerGps.refreshLocation();
              }}
              onToggleShareEnabled={setPublicShareEnabled}
              onDisableAllActive={() => disableAllPublicShares(activeShareTokens)}
              onDeleteShare={deletePublicShare}
            />
          )}

          {activeTab === 'map' && (
            <FamilyMapView
              lang={lang}
              familyName={familyName}
              currentUid={user.uid}
              members={mapMembers}
              locations={mapLocations}
              mapStyle={mapStyle}
              onToggleMapStyle={() => setMapStyle((s) => (s === 'light' ? 'dark' : 'light'))}
              focusUid={focusUid}
              onClearFocusUid={() => setFocusUid(null)}
              mySharingStatus={mapSharingStatus}
              isLocating={ownerGps.isLocating}
              geoError={ownerGps.geoError}
              onClearGeoError={ownerGps.clearGeoError}
              onStartSharing={async () => Boolean(await ownerGps.refreshLocation())}
              onPauseSharing={async () => {
                if (activeShareTokens.length > 0) {
                  await disableAllPublicShares(activeShareTokens);
                }
                if (activeFamilyId) {
                  await setSharingStatus(activeFamilyId, user, 'paused', ownerGps.coords);
                }
              }}
              onStopSharing={async () => {
                if (activeShareTokens.length > 0) {
                  await disableAllPublicShares(activeShareTokens);
                }
                if (activeFamilyId) {
                  await setSharingStatus(activeFamilyId, user, 'stopped', ownerGps.coords);
                }
              }}
              onRefreshNow={async () => Boolean(await ownerGps.refreshLocation())}
              onViewMemberHistory={(uid) => {
                if (!hasFamily) {
                  setActiveTab('shares');
                  return;
                }
                setHistoryMemberUid(uid);
                setActiveTab('history');
              }}
            />
          )}

          {activeTab === 'history' && hasFamily && (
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

          {activeTab === 'sos' && hasFamily && (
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
              permission={ownerGps.permission}
              gpsAvailable={ownerGps.gpsAvailable}
              isOnline={isOnline}
              lastUploadMs={ownerGps.lastUpdatedMs}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Primary"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#131D31]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div
          className="grid h-16"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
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
  const shareToken = readShareParam();
  const [lang, setLang] = useState<Language>(() =>
    localStorage.getItem('ft_lang') === 'bn' ? 'bn' : 'en'
  );
  const [mapStyle, setMapStyle] = useState<MapStyle>(() =>
    localStorage.getItem('ft_map_style') === 'dark' ? 'dark' : 'light'
  );

  // If the URL has ?share=TOKEN, immediately render the login-free public viewer.
  // Visitors never see the Google Sign-In page or any owner/family UI.
  if (shareToken !== null) {
    return (
      <ErrorBoundary>
        <PublicShareViewer
          token={shareToken}
          lang={lang}
          onToggleLang={() => {
            const next = lang === 'en' ? 'bn' : 'en';
            setLang(next);
            localStorage.setItem('ft_lang', next);
          }}
          mapStyle={mapStyle}
          onToggleMapStyle={() => {
            const next = mapStyle === 'light' ? 'dark' : 'light';
            setMapStyle(next);
            localStorage.setItem('ft_map_style', next);
          }}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <FamilyTrackOwnerApp />
    </ErrorBoundary>
  );
}
