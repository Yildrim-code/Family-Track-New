import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, TileLayer, useMap, ZoomControl } from 'react-leaflet';
import { doc, onSnapshot, type Timestamp } from 'firebase/firestore';
import { AlertTriangle, Crosshair, Link2Off, MapPin, Moon, Sun } from 'lucide-react';
import { db, isFirebaseConfigured } from '../lib/firebase';
import {
  escapeHtml,
  formatAccuracy,
  formatCoord,
  formatExactTime,
  formatRelativeTime,
  getInitials,
  isLocationStale,
  timestampToMillis,
} from '../lib/helpers';
import { t } from '../lib/i18n';
import { isValidShareToken } from '../services/shareService';
import type { Language, MapStyle } from '../types';

const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

// Deliberately narrow public view shape — never expose ownerUid or any private fields in UI state.
interface PublicViewerData {
  displayName: string;
  hasLocation: boolean;
  latitude: number;
  longitude: number;
  accuracy: number;
  sharingEnabled: boolean;
  currentMessage?: string;
  messageUpdatedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
}

const ViewerMapController: React.FC<{
  lat: number;
  lng: number;
  recenterSeq: number;
}> = ({ lat, lng, recenterSeq }) => {
  const map = useMap();
  const initializedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 150);
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      map.setView([lat, lng], 15);
    } else {
      map.panTo([lat, lng], { animate: true, duration: 0.6 });
    }
  }, [map, lat, lng]);

  useEffect(() => {
    if (recenterSeq > 0) {
      map.flyTo([lat, lng], Math.max(map.getZoom(), 15), { duration: 0.6 });
    }
  }, [map, recenterSeq, lat, lng]);

  return null;
};

interface PublicShareViewerProps {
  token: string;
  lang: Language;
  onToggleLang: () => void;
  mapStyle: MapStyle;
  onToggleMapStyle: () => void;
}

export const PublicShareViewer: React.FC<PublicShareViewerProps> = ({
  token,
  lang,
  onToggleLang,
  mapStyle,
  onToggleMapStyle,
}) => {
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [shareData, setShareData] = useState<PublicViewerData | null>(null);
  const [recenterSeq, setRecenterSeq] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !isValidShareToken(token)) {
      setShareData(null);
      setUnavailable(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setUnavailable(false);

    const ref = doc(db, 'publicShares', token);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setShareData(null);
          setUnavailable(true);
          setLoading(false);
          return;
        }
        const raw = snap.data();
        const expiresAt = (raw.expiresAt as Timestamp | null | undefined) ?? null;
        const expMs = timestampToMillis(expiresAt);
        const expired = expMs !== null && expMs <= Date.now();
        const enabled = raw.sharingEnabled === true;

        if (!enabled || expired) {
          setShareData(null);
          setUnavailable(true);
          setLoading(false);
          return;
        }

        // Copy only strictly public display fields (never store or expose ownerUid or private info).
        setShareData({
          displayName: typeof raw.displayName === 'string' ? raw.displayName.slice(0, 100) : 'Shared Location',
          hasLocation: raw.hasLocation === true,
          latitude: typeof raw.latitude === 'number' ? raw.latitude : 0,
          longitude: typeof raw.longitude === 'number' ? raw.longitude : 0,
          accuracy: typeof raw.accuracy === 'number' ? raw.accuracy : 0,
          sharingEnabled: true,
          currentMessage: typeof raw.currentMessage === 'string' ? raw.currentMessage.slice(0, 500) : '',
          messageUpdatedAt: (raw.messageUpdatedAt as Timestamp | null | undefined) ?? null,
          updatedAt: (raw.updatedAt as Timestamp | null | undefined) ?? null,
          expiresAt,
        });
        setUnavailable(false);
        setLoading(false);
      },
      () => {
        // Permission denied occurs when the owner disables the link, it expires, or token is invalid.
        setShareData(null);
        setUnavailable(true);
        setLoading(false);
      }
    );

    return unsub;
  }, [token]);

  // Periodically check client-side expiry in case the page stays open past expiresAt
  useEffect(() => {
    if (!shareData?.expiresAt) return;
    const expMs = timestampToMillis(shareData.expiresAt);
    if (expMs !== null && expMs <= nowTick) {
      setShareData(null);
      setUnavailable(true);
    }
  }, [shareData?.expiresAt, nowTick]);

  const stale = shareData?.hasLocation ? isLocationStale(shareData.updatedAt, nowTick) : false;

  const buildOwnerMarkerIcon = (name: string, isStale: boolean) => {
    const color = isStale ? '#D97706' : '#2563EB';
    const initials = escapeHtml(getInitials(name));
    const safeName = escapeHtml(name.length > 18 ? `${name.slice(0, 18)}…` : name);
    const html = `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
        <div style="width:44px;height:44px;border-radius:9999px;border:3px solid ${color};background:#0F1F3D;color:#FFFFFF;font-weight:700;font-size:14px;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(15,31,61,0.35);">
          ${initials}
        </div>
        <div style="margin-top:4px;padding:2px 8px;border-radius:6px;background:${color};color:#FFFFFF;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.22);">
          ${safeName}
        </div>
      </div>
    `;
    return {
      color,
      icon: L.divIcon({
        html,
        className: 'ft-custom-marker',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      }),
    };
  };

  return (
    <div className={mapStyle === 'dark' ? 'dark' : ''}>
      <div className="min-h-screen flex flex-col bg-[#F4F6F9] dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
      {/* Compact Navy Top Header — Zero Login / Zero Registration */}
      <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-[#0F1F3D] text-white flex items-center justify-between gap-4 border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/25 border border-blue-400/30">
            <MapPin className="h-4 w-4 text-blue-300" />
          </div>
          <span className="text-base font-bold tracking-tight truncate">FamilyTrack</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMapStyle}
            aria-label={mapStyle === 'light' ? t(lang, 'darkMap') : t(lang, 'lightMap')}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-medium text-white whitespace-nowrap"
          >
            {mapStyle === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">
              {mapStyle === 'light' ? t(lang, 'darkMap') : t(lang, 'lightMap')}
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[36px] rounded-lg border border-white/20 bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
          >
            {lang === 'en' ? 'বাংলা' : 'English'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col">
        {loading && (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="text-center">
              <div className="mx-auto h-10 w-10 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-blue-600 animate-spin" />
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                {t(lang, 'viewerLoading')}
              </p>
            </div>
          </div>
        )}

        {!loading && unavailable && (
          <div className="flex-1 flex items-center justify-center p-5">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-7 text-center shadow-sm">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <Link2Off className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
                {t(lang, 'viewerUnavailableTitle')}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {t(lang, 'viewerUnavailableBody')}
              </p>
            </div>
          </div>
        )}

        {!loading && !unavailable && shareData && (
          <div className="flex-1 flex flex-col">
            {/* Stale Warning Banner (> 10 minutes old) */}
            {shareData.hasLocation && stale && (
              <div
                role="status"
                className="bg-amber-600 text-white px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 text-center"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{t(lang, 'viewerStaleWarning')}</span>
              </div>
            )}

            {/* Owner Info Summary Bar */}
            <div className="bg-white dark:bg-[#131D31] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5">
              <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
                    {shareData.displayName}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                    {shareData.hasLocation ? (
                      <>
                        <span
                          className={
                            stale
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : 'text-emerald-700 dark:text-emerald-400 font-medium'
                          }
                        >
                          {stale ? t(lang, 'staleLocation') : t(lang, 'viewerLiveStatus')}
                        </span>
                        {' · '}
                        {t(lang, 'lastUpdated')}: {formatRelativeTime(shareData.updatedAt, lang, nowTick)}
                        {' · '}
                        {t(lang, 'accuracy')}: {formatAccuracy(shareData.accuracy, lang)}
                      </>
                    ) : (
                      <span>{t(lang, 'viewerWaitingGps')}</span>
                    )}
                  </p>
                </div>

                {shareData.hasLocation && (
                  <button
                    type="button"
                    onClick={() => setRecenterSeq((s) => s + 1)}
                    className="self-start sm:self-auto min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    {t(lang, 'viewerCenterBtn')}
                  </button>
                )}
              </div>
            </div>

            {shareData.currentMessage && (
              <section aria-live="polite" className="mx-4 sm:mx-auto sm:w-full sm:max-w-5xl mt-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">Message from {shareData.displayName}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-900 dark:text-slate-100">{shareData.currentMessage}</p>
                {shareData.messageUpdatedAt && <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{formatRelativeTime(shareData.messageUpdatedAt, lang, nowTick)}</p>}
              </section>
            )}

            {/* Interactive Map Area */}
            {shareData.hasLocation ? (
              <div
                className={`relative flex-1 min-h-[420px] sm:min-h-[540px] ${
                  mapStyle === 'dark' ? 'ft-map-dark' : ''
                }`}
              >
                <MapContainer
                  center={[shareData.latitude, shareData.longitude]}
                  zoom={15}
                  zoomControl={false}
                  attributionControl={true}
                  className="h-full w-full absolute inset-0"
                >
                  <ZoomControl position="bottomright" />
                  <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} maxZoom={19} />
                  <ViewerMapController
                    lat={shareData.latitude}
                    lng={shareData.longitude}
                    recenterSeq={recenterSeq}
                  />
                  {(() => {
                    const { color, icon } = buildOwnerMarkerIcon(shareData.displayName, stale);
                    return (
                      <>
                        {shareData.accuracy > 5 && shareData.accuracy <= 25000 && (
                          <Circle
                            center={[shareData.latitude, shareData.longitude]}
                            radius={shareData.accuracy}
                            pathOptions={{
                              color,
                              fillColor: color,
                              fillOpacity: 0.1,
                              weight: 1.5,
                            }}
                          />
                        )}
                        <Marker position={[shareData.latitude, shareData.longitude]} icon={icon} />
                      </>
                    );
                  })()}
                </MapContainer>

                {/* Compact Floating Coordinate Card */}
                <div className="absolute left-3 right-3 sm:right-auto sm:w-80 bottom-3 z-20 rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 px-4 py-3 shadow-md text-xs">
                  <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                    <span className="text-slate-400 dark:text-slate-500">{t(lang, 'coordinates')}</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCoord(shareData.latitude)}, {formatCoord(shareData.longitude)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                    <span className="text-slate-400 dark:text-slate-500">{t(lang, 'lastUpdated')}</span>
                    <span className="tabular-nums text-slate-900 dark:text-white">
                      {formatExactTime(shareData.updatedAt, lang)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center p-6">
                <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 text-center">
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {t(lang, 'viewerWaitingGpsDesc')}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
      </div>
    </div>
  );
};
