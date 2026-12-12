import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { Link2, LogOut, MapPin, Moon, Sun } from 'lucide-react';
import { PublicShareViewer } from './components/PublicShareViewer';
import { ShareLinksView } from './components/ShareLinksView';
import { usePublicShareGps } from './hooks/usePublicShareGps';
import { auth, db, googleProvider, isFirebaseConfigured } from './lib/firebase';
import { parseFriendlyError, timestampToMillis } from './lib/helpers';
import { t } from './lib/i18n';
import { createPublicShare, deletePublicShare, disableAllPublicShares, publishOwnerMessage, setPublicShareEnabled } from './services/shareService';
import type { Language, MapStyle, PublicShare } from './types';

function readShareParam(): string | null {
  if (typeof window === 'undefined') return null;
  const p = new URLSearchParams(window.location.search);
  return p.has('share') ? (p.get('share') || '') : null;
}

export default function App() {
  const shareToken = readShareParam();
  const [lang, setLang] = useState<Language>(() => localStorage.getItem('ft_lang') === 'bn' ? 'bn' : 'en');
  const [mapStyle, setMapStyle] = useState<MapStyle>(() => localStorage.getItem('ft_map_style') === 'dark' ? 'dark' : 'light');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shares, setShares] = useState<PublicShare[]>([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('ft_lang', lang);
  }, [lang]);
  useEffect(() => {
    localStorage.setItem('ft_map_style', mapStyle);
    document.documentElement.classList.toggle('dark', mapStyle === 'dark');
  }, [mapStyle]);
  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => { window.removeEventListener('online', online); window.removeEventListener('offline', offline); };
  }, []);
  useEffect(() => onAuthStateChanged(auth, (next) => { setUser(next); setAuthReady(true); }), []);
  useEffect(() => {
    if (!user) { setShares([]); return; }
    const ref = collection(db, 'users', user.uid, 'shareLinks');
    return onSnapshot(query(ref, limit(50)), (snap) => {
      setShares(snap.docs.map((d) => d.data() as PublicShare).sort((a,b) => (timestampToMillis(b.createdAt) || 0) - (timestampToMillis(a.createdAt) || 0)));
    }, (e) => setError(parseFriendlyError(e, lang)));
  }, [user, lang]);

  const activeTokens = shares.filter((s) => {
    const expiry = timestampToMillis(s.expiresAt);
    return s.sharingEnabled && (expiry === null || expiry > Date.now());
  }).map((s) => s.token);
  const gps = usePublicShareGps({ user, activeShareTokens: activeTokens, activeFamilyId: '', isOnline });

  if (shareToken !== null) {
    return <PublicShareViewer token={shareToken} lang={lang} onToggleLang={() => setLang(lang === 'en' ? 'bn' : 'en')} mapStyle={mapStyle} onToggleMapStyle={() => setMapStyle(mapStyle === 'light' ? 'dark' : 'light')} />;
  }

  const signIn = async () => {
    setSigningIn(true); setError(null);
    try { await signInWithPopup(auth, googleProvider); }
    catch (e) { setError(parseFriendlyError(e, lang)); }
    finally { setSigningIn(false); }
  };

  if (!isFirebaseConfigured) return <main className="min-h-screen grid place-items-center p-6 text-center"><div><h1 className="text-2xl font-bold">FamilyTrack</h1><p className="mt-3">Firebase configuration is missing.</p></div></main>;
  if (!authReady) return <main className="min-h-screen grid place-items-center">Loading FamilyTrack…</main>;

  return <div className="min-h-screen bg-slate-50 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#101a2d]/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0F1F3D] text-blue-300"><MapPin size={20}/></span><div><b>FamilyTrack</b><p className="text-[11px] text-slate-500">Private live location sharing</p></div></div>
        <div className="flex items-center gap-2">
          <button className="rounded-lg border px-3 py-2 text-xs" onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}>{lang === 'en' ? 'বাংলা' : 'English'}</button>
          <button className="rounded-lg border p-2" aria-label="Toggle theme" onClick={() => setMapStyle(mapStyle === 'light' ? 'dark' : 'light')}>{mapStyle === 'light' ? <Moon size={16}/> : <Sun size={16}/>}</button>
          {user && <button className="rounded-lg border p-2" onClick={() => signOut(auth)} aria-label="Sign out"><LogOut size={16}/></button>}
        </div>
      </div>
    </header>
    <main className="mx-auto max-w-5xl px-4 py-7">
      {!user ? <section className="mx-auto mt-10 max-w-xl rounded-2xl border bg-white dark:bg-[#131D31] dark:border-slate-800 p-7 text-center shadow-sm">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-700"><Link2 size={27}/></div>
        <h1 className="mt-5 text-2xl font-bold">{lang === 'bn' ? 'আপনার লাইভ লোকেশন শেয়ার করুন' : 'Share your live location'}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">{lang === 'bn' ? 'শুধু মালিক Google দিয়ে সাইন ইন করবেন। পরিবারের অন্যরা কোনো অ্যাকাউন্ট ছাড়াই ব্যক্তিগত লিংক খুলে লোকেশন দেখতে পারবেন।' : 'Only the owner signs in with Google. Family members can open your private sharing link without an account or invitation.'}</p>
        <button disabled={signingIn} onClick={signIn} className="mt-6 rounded-xl bg-[#0F1F3D] px-6 py-3 font-semibold text-white disabled:opacity-50">{signingIn ? 'Signing in…' : 'Continue with Google'}</button>
        {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
      </section> : <>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">{lang === 'bn' ? 'আপনার লোকেশন শেয়ারিং' : 'Your location sharing'}</h1><p className="mt-1 text-sm text-slate-500">{user.displayName || user.email}</p></div><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">Owner account</span></div>
        <ShareLinksView lang={lang} shares={shares} permission={gps.permission} gpsAvailable={gps.gpsAvailable} isLocating={gps.isLocating} coords={gps.coords} geoError={gps.geoError} onClearGeoError={gps.clearGeoError} onCreateShare={async (expires) => { let initial = gps.coords ? {latitude:gps.coords.latitude,longitude:gps.coords.longitude,accuracy:gps.coords.accuracy} : null; try { const sample = await gps.requestPosition(); initial = {latitude:sample.latitude,longitude:sample.longitude,accuracy:sample.accuracy}; } catch { if (!initial) throw new Error('Allow location access before creating a sharing link, or press Refresh Location and try again.'); } return createPublicShare({user, expiresInHours: expires, initialCoords: initial}); }} onRefreshLocation={async () => { await gps.refreshLocation(); }} onToggleShareEnabled={setPublicShareEnabled} onDisableAllActive={() => disableAllPublicShares(activeTokens)} onDeleteShare={deletePublicShare} onPublishMessage={(message) => publishOwnerMessage(activeTokens, message)}/>
        <p className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-xs leading-5 text-blue-900">Location refresh works while this page is open and active. Browsers may suspend GPS when the page is closed or running in the background. Share links are private bearer links: anyone who receives a link can view your location until you disable it.</p>
        {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
      </>}
    </main>
  </div>;
}
