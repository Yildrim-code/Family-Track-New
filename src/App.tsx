import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  History,
  Link2,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Search,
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
import { PublicShareViewer } from './components/PublicShareViewer';
import { ProfileSetupView } from './components/ProfileSetupView';
import { FamilyMapView } from './components/FamilyMapView';
import { MessagesView } from './components/MessagesView';
import { PeopleView } from './components/PeopleView';
import { FamilyManagementView } from './components/FamilyManagementView';
import { NotificationsView } from './components/NotificationsView';
import { HistoryView } from './components/HistoryView';
import { SosView } from './components/SosView';
import { ShareLinksView } from './components/ShareLinksView';
import { SettingsView } from './components/SettingsView';
import { Avatar } from './components/Avatar';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useGeolocationSharing } from './hooks/useGeolocationSharing';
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
  acceptInvitation,
  cleanupOldOwnHistory,
  createFamilyGroup,
  fetchInvitationById,
  leaveFamilyGroup,
  removeFamilyMember,
  renameFamilyGroup,
  resolveSosAlert,
  sendSosAlert,
  syncUserOnSignIn,
  updateMemberHistoryPermission,
  updateMemberRole,
  updateUserActiveFamily,
  updateUserLanguage,
  updateUserPhone,
} from './services/familyService';
import {
  fetchProfilesByIds,
  getPublicProfile,
  savePublicProfile,
  touchProfilePresence,
} from './services/profileService';
import {
  acceptMembershipRequest,
  cancelMembershipRequest,
  declineMembershipRequest,
  deleteUserNotification,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  sendMembershipRequest,
} from './services/requestService';
import {
  createPublicShare,
  deletePublicShare,
  disableAllPublicShares,
  isValidShareToken,
  publishOwnerMessage,
  setPublicShareEnabled,
} from './services/shareService';
import type {
  Family,
  FamilyMember,
  FamilyNotification,
  Invitation,
  Language,
  MapStyle,
  MemberLocation,
  MembershipRequest,
  PublicProfile,
  PublicShare,
  SosAlert,
  TabId,
  ThemeMode,
  UserMembership,
  UserNotification,
} from './types';

function readInitialShareToken(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('share') || '';
  return isValidShareToken(raw) ? raw.trim() : '';
}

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

  const [publicShareToken] = useState<string>(readInitialShareToken);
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

  const [accountLoaded, setAccountLoaded] = useState(false);
  const [myPublicProfile, setMyPublicProfile] = useState<PublicProfile | null>(null);
  const [activeFamilyId, setActiveFamilyId] = useState('');
  const [userPhone, setUserPhone] = useState('');
  const [memberships, setMemberships] = useState<UserMembership[]>([]);

  const [familyDoc, setFamilyDoc] = useState<Family | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [memberProfiles, setMemberProfiles] = useState<Record<string, PublicProfile>>({});
  const [locations, setLocations] = useState<Record<string, MemberLocation>>({});
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [familyNotifications, setFamilyNotifications] = useState<FamilyNotification[]>([]);

  const [userNotifications, setUserNotifications] = useState<UserNotification[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<MembershipRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<MembershipRequest[]>([]);
  const [publicShares, setPublicShares] = useState<PublicShare[]>([]);

  const [pendingInviteParam, setPendingInviteParam] = useState<string>(readInitialInviteParam);
  const [linkInvite, setLinkInvite] = useState<Invitation | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('map');
  const [focusUid, setFocusUid] = useState<string | null>(null);
  const [historyMemberUid, setHistoryMemberUid] = useState<string>('');
  const [chatPeerUid, setChatPeerUid] = useState<string | null>(null);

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

  // Auth listener (skip when in no-login public share viewer mode)
  useEffect(() => {
    if (publicShareToken) {
      setAuthReady(true);
      return;
    }
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setAccountLoaded(false);
        setMyPublicProfile(null);
        setActiveFamilyId('');
        setMemberships([]);
        setFamilyDoc(null);
        setMembers([]);
        setMemberProfiles({});
        setLocations({});
        setSosAlerts([]);
        setFamilyNotifications([]);
        setUserNotifications([]);
        setIncomingRequests([]);
        setOutgoingRequests([]);
        setPublicShares([]);
        return;
      }
      try {
        const [{ profile, privateInfo }, directoryProfile] = await Promise.all([
          syncUserOnSignIn(nextUser, lang),
          getPublicProfile(nextUser.uid).catch(() => null),
        ]);
        setLang(profile.language);
        setUserPhone(privateInfo.phone || '');
        setActiveFamilyId(profile.activeFamilyId || '');
        setHistoryMemberUid(nextUser.uid);
        setMyPublicProfile(directoryProfile);
        setAccountLoaded(true);
      } catch (err) {
        setAuthError(parseFriendlyError(err, lang));
        setAccountLoaded(true);
      }
    });
    return unsub;
  }, [publicShareToken]);

  // Presence heartbeat every 4 minutes while signed in with a directory profile
  useEffect(() => {
    if (publicShareToken || !user || !myPublicProfile || !isFirebaseConfigured) return;
    touchProfilePresence(user.uid).catch(() => {});
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        touchProfilePresence(user.uid).catch(() => {});
      }
    }, 4 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [publicShareToken, user, myPublicProfile?.uid]);

  // Resolve legacy expiring ?invite=<token> once signed in
  useEffect(() => {
    if (publicShareToken || !user || !pendingInviteParam || !isFirebaseConfigured) return;
    let active = true;
    fetchInvitationById(pendingInviteParam).then((inv) => {
      if (!active || !inv) return;
      const expMs = timestampToMillis(inv.expiresAt);
      const userEmail = (user.email || '').toLowerCase();
      const valid =
        inv.status === 'pending' &&
        (expMs === null || expMs > Date.now()) &&
        (inv.targetEmail === '' || inv.targetEmail === userEmail);
      if (valid) {
        setLinkInvite(inv);
      }
    });
    return () => {
      active = false;
    };
  }, [publicShareToken, user, pendingInviteParam]);

  // Listen to user memberships index
  useEffect(() => {
    if (publicShareToken || !authReady || !user || !isFirebaseConfigured) return;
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
  }, [publicShareToken, authReady, user]);

  // Listen to private owner index of public sharing links (NO ownerUid in publicShares)
  useEffect(() => {
    if (publicShareToken || !authReady || !user || !isFirebaseConfigured) return;
    const path = `users/${user.uid}/shareLinks`;
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPublicShares(snap.docs.map((d) => d.data() as PublicShare));
      },
      () => {
        // Fallback without orderBy in case older docs lack createdAt
        setPublicShares([]);
      }
    );
    return unsub;
  }, [publicShareToken, authReady, user]);

  // Listen to personal notifications inbox
  useEffect(() => {
    if (publicShareToken || !authReady || !user || !isFirebaseConfigured) return;
    const path = `users/${user.uid}/notifications`;
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setUserNotifications(snap.docs.map((d) => d.data() as UserNotification));
      },
      () => {
        // Keep existing UI responsive if inbox query fails transiently
      }
    );
    return unsub;
  }, [publicShareToken, authReady, user]);

  // Listen to incoming membership requests addressed to the current user
  useEffect(() => {
    if (publicShareToken || !authReady || !user || !isFirebaseConfigured) return;
    const q = query(
      collection(db, 'membershipRequests'),
      where('targetUid', '==', user.uid),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const sorted = snap.docs
          .map((d) => d.data() as MembershipRequest)
          .sort((a, b) => (timestampToMillis(b.updatedAt) ?? 0) - (timestampToMillis(a.updatedAt) ?? 0));
        setIncomingRequests(sorted);
      },
      () => {
        // Keep UI responsive on transient permission or offline errors
      }
    );
    return unsub;
  }, [publicShareToken, authReady, user]);

  // Real-time listeners scoped strictly to the active family group
  useEffect(() => {
    if (publicShareToken || !authReady || !user || !activeFamilyId || !isFirebaseConfigured) {
      setFamilyDoc(null);
      setMembers([]);
      setMemberProfiles({});
      setLocations({});
      setSosAlerts([]);
      setFamilyNotifications([]);
      setOutgoingRequests([]);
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
          setFamilyNotifications(snap.docs.map((d) => d.data() as FamilyNotification));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `${famPath}/notifications`);
        }
      ),
      onSnapshot(
        query(
          collection(db, 'membershipRequests'),
          where('familyId', '==', activeFamilyId),
          limit(50)
        ),
        (snap) => {
          const sorted = snap.docs
            .map((d) => d.data() as MembershipRequest)
            .sort((a, b) => (timestampToMillis(b.updatedAt) ?? 0) - (timestampToMillis(a.updatedAt) ?? 0));
          setOutgoingRequests(sorted);
        },
        () => {
          // Non-fatal
        }
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [publicShareToken, authReady, user, activeFamilyId]);

  // Fetch public profiles (@username + online status) for current family members
  useEffect(() => {
    if (publicShareToken || !user || members.length === 0) return;
    let active = true;
    const uids = members.map((m) => m.uid);
    fetchProfilesByIds(uids).then((profilesMap) => {
      if (!active) return;
      setMemberProfiles((prev) => ({
        ...prev,
        ...profilesMap,
        ...(myPublicProfile ? { [myPublicProfile.uid]: myPublicProfile } : {}),
      }));
    });
    return () => {
      active = false;
    };
  }, [publicShareToken, user, members, myPublicProfile]);

  const myMember = useMemo(
    () => members.find((m) => m.uid === user?.uid) || null,
    [members, user?.uid]
  );
  const isAdmin = myMember?.role === 'admin';
  const mySharingStatus = myMember?.sharingStatus || 'stopped';

  const activeShareTokens = useMemo(() => {
    const now = Date.now();
    return publicShares
      .filter((s) => {
        const expMs = timestampToMillis(s.expiresAt);
        return s.sharingEnabled && (expMs === null || expMs > now);
      })
      .map((s) => s.token);
  }, [publicShares]);

  const geo = useGeolocationSharing({
    user: publicShareToken ? null : user,
    familyId: activeFamilyId,
    serverSharingStatus: mySharingStatus,
    isOnline,
  });

  const shareGps = usePublicShareGps({
    user: publicShareToken ? null : user,
    activeShareTokens,
    activeFamilyId,
    isOnline,
  });

  const activeSosAlerts = useMemo(
    () => sosAlerts.filter((a) => a.status === 'active'),
    [sosAlerts]
  );

  const pendingIncomingCount = useMemo(
    () => incomingRequests.filter((r) => r.status === 'pending').length,
    [incomingRequests]
  );

  const unreadNotifCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const familyName =
    familyDoc?.name ||
    memberships.find((m) => m.familyId === activeFamilyId)?.familyName ||
    'FamilyTrack';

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

  const handleSaveProfile = useCallback(
    async (draft: { username: string; displayName: string; photoURL: string; bio: string }) => {
      if (!user) return;
      const updated = await savePublicProfile({
        user,
        username: draft.username,
        displayName: draft.displayName,
        photoURL: draft.photoURL,
        bio: draft.bio,
        memberFamilyIds: memberships.map((m) => m.familyId),
      });
      setMyPublicProfile(updated);
      setMemberProfiles((prev) => ({ ...prev, [updated.uid]: updated }));
    },
    [user, memberships]
  );

  const handleSendMembershipRequest = async (
    target: PublicProfile,
    famId: string,
    famName: string
  ) => {
    if (!user || !myPublicProfile) return;
    await sendMembershipRequest({
      familyId: famId,
      familyName: famName,
      requester: user,
      requesterProfile: myPublicProfile,
      targetProfile: target,
    });
  };

  const handleAcceptMembershipRequest = async (req: MembershipRequest) => {
    if (!user || !myPublicProfile) return;
    const fid = await acceptMembershipRequest({
      user,
      profile: myPublicProfile,
      request: req,
      phone: userPhone,
    });
    setActiveFamilyId(fid);
  };

  const handleDeclineMembershipRequest = async (req: MembershipRequest) => {
    if (!user || !myPublicProfile) return;
    await declineMembershipRequest({
      user,
      profile: myPublicProfile,
      request: req,
    });
  };

  const handleAcceptLegacyInvite = async (invite: Invitation) => {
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

  const handleCreateShare = async (expiresInHours: number | null): Promise<PublicShare> => {
    if (!user) throw new Error('Please sign in again.');
    let initialCoords = shareGps.coords
      ? {
          latitude: shareGps.coords.latitude,
          longitude: shareGps.coords.longitude,
          accuracy: shareGps.coords.accuracy,
        }
      : null;
    if (!initialCoords && shareGps.gpsAvailable) {
      try {
        const fresh = await shareGps.requestPosition();
        initialCoords = {
          latitude: fresh.latitude,
          longitude: fresh.longitude,
          accuracy: fresh.accuracy,
        };
      } catch {
        initialCoords = null;
      }
    }
    return createPublicShare({ user, expiresInHours, initialCoords });
  };

  // No-login public share viewer route (?share=TOKEN)
  if (publicShareToken) {
    return (
      <PublicShareViewer
        token={publicShareToken}
        lang={lang}
        onToggleLang={() => handleLanguageChange(lang === 'en' ? 'bn' : 'en')}
        mapStyle={mapStyle}
        onToggleMapStyle={() => setMapStyle((s) => (s === 'light' ? 'dark' : 'light'))}
      />
    );
  }

  if (!isFirebaseConfigured) {
    return (
      <ConfigMissingView
        lang={lang}
        onToggleLang={() => handleLanguageChange(lang === 'en' ? 'bn' : 'en')}
      />
    );
  }

  if (!authReady || (user && !accountLoaded)) {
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

  if (!myPublicProfile) {
    return (
      <ProfileSetupView
        user={user}
        lang={lang}
        onToggleLang={() => handleLanguageChange(lang === 'en' ? 'bn' : 'en')}
        onSignOut={handleSignOut}
        onProfileCreated={(created) => {
          setMyPublicProfile(created);
          setMemberProfiles((prev) => ({ ...prev, [created.uid]: created }));
          setActiveTab(activeFamilyId ? 'map' : 'people');
        }}
      />
    );
  }

  const sidebarItems: { id: TabId; label: string; icon: typeof MapIcon; badge?: number; tone?: 'red' | 'blue' }[] = [
    { id: 'map', label: t(lang, 'navMap'), icon: MapIcon },
    { id: 'messages', label: t(lang, 'navMessages'), icon: MessageSquare },
    { id: 'people', label: t(lang, 'navPeople'), icon: Search, badge: pendingIncomingCount || undefined, tone: 'blue' },
    { id: 'family', label: t(lang, 'navFamily'), icon: Users },
    { id: 'notifications', label: t(lang, 'notifications'), icon: Bell, badge: unreadNotifCount || undefined, tone: 'blue' },
    { id: 'history', label: t(lang, 'navHistory'), icon: History },
    { id: 'sos', label: t(lang, 'navSos'), icon: AlertTriangle, badge: activeSosAlerts.length || undefined, tone: 'red' },
    { id: 'shares', label: t(lang, 'navShares'), icon: Link2, badge: activeShareTokens.length || undefined, tone: 'blue' },
    { id: 'settings', label: t(lang, 'navSettings'), icon: Settings },
  ];

  const mobileNavItems: { id: TabId; label: string; icon: typeof MapIcon; badge?: number; tone?: 'red' | 'blue' }[] = [
    { id: 'map', label: t(lang, 'navMap'), icon: MapIcon },
    { id: 'messages', label: t(lang, 'navMessages'), icon: MessageSquare },
    { id: 'people', label: t(lang, 'navPeople'), icon: Search, badge: pendingIncomingCount || undefined, tone: 'blue' },
    { id: 'family', label: t(lang, 'navFamily'), icon: Users },
    { id: 'settings', label: t(lang, 'navSettings'), icon: Settings },
  ];

  const activeTitle = sidebarItems.find((i) => i.id === activeTab)?.label || 'FamilyTrack';

  const hasActiveFamily = Boolean(activeFamilyId);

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

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const isSos = item.id === 'sos';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? isSos
                      ? 'bg-red-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 && (
                  <span
                    className={`min-w-[20px] h-5 rounded-full px-1.5 text-[11px] font-bold flex items-center justify-center tabular-nums ${
                      item.tone === 'red' ? 'bg-red-500 text-white' : 'bg-white/20 text-white'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10">
          <div className="flex items-center gap-3">
            <Avatar
              name={myPublicProfile.displayName || user.displayName || 'User'}
              photoURL={myPublicProfile.photoURL || user.photoURL || ''}
              size="sm"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">{myPublicProfile.displayName}</p>
              <p className="text-xs text-slate-400 truncate">@{myPublicProfile.username}</p>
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
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('sos')}
              aria-label={t(lang, 'navSos')}
              className={`lg:hidden relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                activeTab === 'sos' || activeSosAlerts.length > 0
                  ? 'border-red-600 bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
              {activeSosAlerts.length > 0 && (
                <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-red-600" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('shares')}
              aria-label={t(lang, 'navShares')}
              className={`lg:hidden relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                activeTab === 'shares'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Link2 className="h-4 w-4" />
              {activeShareTokens.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                  {activeShareTokens.length > 9 ? '9+' : activeShareTokens.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              aria-label={t(lang, 'notifications')}
              className={`relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                activeTab === 'notifications'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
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

        {/* Legacy Invite Link Banner */}
        {linkInvite && (
          <div className="mx-4 sm:mx-6 mt-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-sm text-blue-950 dark:text-blue-100">
              <span className="font-semibold">{t(lang, 'inviteLinkDetected')}:</span>{' '}
              {linkInvite.familyName}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleAcceptLegacyInvite(linkInvite)}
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

        <main
          className={
            activeTab === 'map' && hasActiveFamily
              ? 'flex-1 w-full p-0 overflow-hidden'
              : 'flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto'
          }
        >
          {activeTab === 'map' &&
            (hasActiveFamily ? (
              <FamilyMapView
                lang={lang}
                familyName={familyName}
                currentUid={user.uid}
                members={members}
                memberProfiles={memberProfiles}
                locations={locations}
                mapStyle={mapStyle}
                onToggleMapStyle={() => setMapStyle((s) => (s === 'light' ? 'dark' : 'light'))}
                focusUid={focusUid}
                onClearFocusUid={() => setFocusUid(null)}
                mySharingStatus={mySharingStatus}
                isLocating={geo.isLocating}
                isWatching={geo.isWatching}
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
                onMessageMember={(uid) => {
                  setChatPeerUid(uid);
                  setActiveTab('messages');
                }}
              />
            ) : (
              <div className="max-w-lg mx-auto rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-7 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                  <Users className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {t(lang, 'noFamilyForMapTitle')}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t(lang, 'noFamilyForMapDesc')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('family')}
                    className="min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2 text-sm font-semibold text-white"
                  >
                    {t(lang, 'navFamily')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('people')}
                    className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    {t(lang, 'navPeople')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('shares')}
                    className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    {t(lang, 'navShares')}
                  </button>
                </div>
              </div>
            ))}

          {activeTab === 'people' && (
            <PeopleView
              lang={lang}
              currentUid={user.uid}
              myProfile={myPublicProfile}
              memberships={memberships}
              activeFamilyId={activeFamilyId}
              members={members}
              incomingRequests={incomingRequests}
              outgoingRequests={outgoingRequests}
              onSendRequest={handleSendMembershipRequest}
              onAcceptRequest={handleAcceptMembershipRequest}
              onDeclineRequest={handleDeclineMembershipRequest}
              onCancelRequest={cancelMembershipRequest}
              onCreateFamily={async (name) => {
                const fid = await createFamilyGroup(user, name, userPhone);
                setActiveFamilyId(fid);
              }}
            />
          )}

          {activeTab === 'family' && (
            <FamilyManagementView
              lang={lang}
              user={user}
              familyId={activeFamilyId}
              familyName={familyName}
              memberships={memberships}
              members={members}
              memberProfiles={memberProfiles}
              incomingRequests={incomingRequests}
              outgoingRequests={outgoingRequests}
              isAdmin={isAdmin}
              onSwitchFamily={async (fid) => {
                setActiveFamilyId(fid);
                await updateUserActiveFamily(user.uid, fid);
              }}
              onCreateFamily={async (name) => {
                const fid = await createFamilyGroup(user, name, userPhone);
                setActiveFamilyId(fid);
              }}
              onRenameFamily={(name) => renameFamilyGroup(activeFamilyId, name)}
              onToggleRole={(m) =>
                updateMemberRole(activeFamilyId, m.uid, m.role === 'admin' ? 'member' : 'admin')
              }
              onRemoveMember={(m) =>
                removeFamilyMember(activeFamilyId, m.uid, m.displayName, user, familyName)
              }
              onLeaveFamily={async () => {
                await leaveFamilyGroup(activeFamilyId, user);
                setActiveFamilyId('');
              }}
              onAcceptRequest={handleAcceptMembershipRequest}
              onDeclineRequest={handleDeclineMembershipRequest}
              onCancelRequest={cancelMembershipRequest}
              onGoToPeople={() => setActiveTab('people')}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              lang={lang}
              userNotifications={userNotifications}
              familyNotifications={familyNotifications}
              incomingRequests={incomingRequests}
              onMarkAllRead={() =>
                markAllUserNotificationsRead(
                  user.uid,
                  userNotifications.filter((n) => !n.read).map((n) => n.id)
                )
              }
              onMarkOneRead={(notifId) => markUserNotificationRead(user.uid, notifId)}
              onDeleteOne={(notifId) => deleteUserNotification(user.uid, notifId)}
              onAcceptRequest={handleAcceptMembershipRequest}
              onDeclineRequest={handleDeclineMembershipRequest}
            />
          )}

          {activeTab === 'messages' && (
            <MessagesView
              lang={lang}
              user={user}
              myProfile={myPublicProfile}
              familyId={activeFamilyId}
              familyName={familyName}
              members={members}
              memberProfiles={memberProfiles}
              isAdmin={isAdmin}
              initialRecipientUid={chatPeerUid}
              onClearInitialRecipient={() => setChatPeerUid(null)}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              lang={lang}
              familyId={activeFamilyId}
              currentUid={user.uid}
              members={members}
              selectedMemberUid={historyMemberUid || user.uid}
              onSelectMemberUid={setHistoryMemberUid}
              mapStyle={mapStyle}
              onCleanupOldHistory={() =>
                activeFamilyId ? cleanupOldOwnHistory(activeFamilyId, user.uid) : Promise.resolve(0)
              }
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

          {activeTab === 'shares' && (
            <ShareLinksView
              lang={lang}
              shares={publicShares}
              permission={shareGps.permission}
              gpsAvailable={shareGps.gpsAvailable}
              isLocating={shareGps.isLocating}
              coords={shareGps.coords}
              geoError={shareGps.geoError}
              onClearGeoError={shareGps.clearGeoError}
              onCreateShare={handleCreateShare}
              onRefreshLocation={async () => {
                await shareGps.refreshLocation();
              }}
              onToggleShareEnabled={setPublicShareEnabled}
              onDisableAllActive={() => disableAllPublicShares(activeShareTokens)}
              onDeleteShare={deletePublicShare}
              onPublishMessage={(msg) => publishOwnerMessage(activeShareTokens, msg)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              profile={myPublicProfile}
              onSaveProfile={handleSaveProfile}
              onOpenShareLinks={() => setActiveTab('shares')}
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
              shareHistory={myMember?.shareHistory !== false}
              onToggleShareHistory={
                activeFamilyId
                  ? (enabled) => updateMemberHistoryPermission(activeFamilyId, user.uid, enabled)
                  : undefined
              }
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
        <div className="grid grid-cols-5 h-16">
          {mobileNavItems.map((item) => {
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
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap truncate max-w-full px-1">
                  {item.label}
                </span>
                {item.badge && item.badge > 0 && (
                  <span
                    className={`absolute top-1.5 right-3.5 h-2 w-2 rounded-full ${
                      item.tone === 'red' ? 'bg-red-600' : 'bg-blue-600'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>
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
