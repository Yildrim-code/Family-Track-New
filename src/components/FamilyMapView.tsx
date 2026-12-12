import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, TileLayer, useMap, ZoomControl } from 'react-leaflet';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  History,
  Maximize2,
  MessageSquare,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Phone,
  Play,
  RefreshCw,
  Square,
  Sun,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import {
  buildTelHref,
  calculateDistanceKm,
  escapeHtml,
  formatAccuracy,
  formatCoord,
  formatDistance,
  formatExactTime,
  formatRelativeTime,
  getInitials,
  isLocationStale,
  sanitizeHttpsUrl,
} from '../lib/helpers';
import { t } from '../lib/i18n';
import { isUserOnline } from '../services/profileService';
import type {
  FamilyMember,
  Language,
  MapStyle,
  MemberLocation,
  PublicProfile,
  SharingStatus,
} from '../types';

const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

interface MapCommand {
  seq: number;
  type: 'fly' | 'fit';
  coords?: [number, number];
  points?: [number, number][];
}

const MapController: React.FC<{
  command: MapCommand | null;
  points: [number, number][];
  panelOpen: boolean;
}> = ({ command, points, panelOpen }) => {
  const map = useMap();
  const initialFitDoneRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [map, panelOpen]);

  useEffect(() => {
    if (initialFitDoneRef.current || points.length === 0) return;
    initialFitDoneRef.current = true;
    if (points.length === 1) {
      map.setView(points[0], 15);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [64, 64], maxZoom: 16 });
    }
  }, [map, points]);

  useEffect(() => {
    if (!command) return;
    if (command.type === 'fly' && command.coords) {
      map.flyTo(command.coords, Math.max(map.getZoom(), 15), { duration: 0.6 });
    } else if (command.type === 'fit' && command.points && command.points.length > 0) {
      if (command.points.length === 1) {
        map.flyTo(command.points[0], 15, { duration: 0.6 });
      } else {
        map.fitBounds(L.latLngBounds(command.points), { padding: [64, 64], maxZoom: 16 });
      }
    }
  }, [map, command]);

  return null;
};

interface FamilyMapViewProps {
  lang: Language;
  familyName: string;
  currentUid: string;
  members: FamilyMember[];
  memberProfiles?: Record<string, PublicProfile>;
  locations: Record<string, MemberLocation>;
  mapStyle: MapStyle;
  onToggleMapStyle: () => void;
  focusUid: string | null;
  onClearFocusUid: () => void;
  mySharingStatus: SharingStatus;
  isLocating: boolean;
  isWatching?: boolean;
  geoError: string | null;
  onClearGeoError: () => void;
  onStartSharing: () => Promise<boolean>;
  onPauseSharing: () => Promise<void>;
  onStopSharing: () => Promise<void>;
  onRefreshNow: () => Promise<boolean>;
  onViewMemberHistory: (uid: string) => void;
  onMessageMember?: (uid: string) => void;
}

export const FamilyMapView: React.FC<FamilyMapViewProps> = ({
  lang,
  familyName,
  currentUid,
  members,
  memberProfiles = {},
  locations,
  mapStyle,
  onToggleMapStyle,
  focusUid,
  onClearFocusUid,
  mySharingStatus,
  isLocating,
  isWatching = false,
  geoError,
  onClearGeoError,
  onStartSharing,
  onPauseSharing,
  onStopSharing,
  onRefreshNow,
  onViewMemberHistory,
  onMessageMember,
}) => {
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [command, setCommand] = useState<MapCommand | null>(null);
  const [panelOpen, setPanelOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);

  // Tick every 30s so relative times, online presence, and >10min stale indicators stay honest
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const locatedMembers = useMemo(() => {
    return members
      .map((member) => ({
        member,
        profile: memberProfiles[member.uid] || null,
        loc: locations[member.uid] || null,
      }))
      .sort((a, b) => {
        if (a.member.uid === currentUid) return -1;
        if (b.member.uid === currentUid) return 1;
        const aLive = a.member.sharingStatus === 'active' && Boolean(a.loc);
        const bLive = b.member.sharingStatus === 'active' && Boolean(b.loc);
        if (aLive !== bLive) return aLive ? -1 : 1;
        return (a.profile?.displayName || a.member.displayName).localeCompare(
          b.profile?.displayName || b.member.displayName
        );
      });
  }, [members, memberProfiles, locations, currentUid]);

  const allPoints = useMemo<[number, number][]>(() => {
    const pts: [number, number][] = [];
    for (const entry of locatedMembers) {
      if (entry.loc) {
        pts.push([entry.loc.latitude, entry.loc.longitude]);
      }
    }
    return pts;
  }, [locatedMembers]);

  const liveSharingCount = useMemo(
    () =>
      locatedMembers.filter(
        (e) => e.member.sharingStatus === 'active' && e.loc && !isLocationStale(e.loc.timestamp, nowTick)
      ).length,
    [locatedMembers, nowTick]
  );

  const myLocation = locations[currentUid] || null;
  const selectedEntry = selectedUid
    ? locatedMembers.find((e) => e.member.uid === selectedUid) || null
    : null;

  useEffect(() => {
    if (!focusUid) return;
    const loc = locations[focusUid];
    if (loc) {
      setSelectedUid(focusUid);
      setCommand({
        seq: Date.now(),
        type: 'fly',
        coords: [loc.latitude, loc.longitude],
      });
    }
    onClearFocusUid();
  }, [focusUid, locations, onClearFocusUid]);

  const handleCenterOnMe = () => {
    if (!myLocation) return;
    setSelectedUid(currentUid);
    setCommand({
      seq: Date.now(),
      type: 'fly',
      coords: [myLocation.latitude, myLocation.longitude],
    });
  };

  const handleFitAll = () => {
    if (allPoints.length === 0) return;
    setCommand({
      seq: Date.now(),
      type: 'fit',
      points: allPoints,
    });
  };

  const handleLocateMember = (uid: string) => {
    const loc = locations[uid];
    setSelectedUid(uid);
    if (loc) {
      setCommand({
        seq: Date.now(),
        type: 'fly',
        coords: [loc.latitude, loc.longitude],
      });
    }
  };

  const statusText = (status: SharingStatus, loc: MemberLocation | null) => {
    if (status === 'paused') return t(lang, 'sharingPaused');
    if (status === 'stopped') return t(lang, 'sharingStopped');
    if (!loc) return t(lang, 'noLocationYet');
    if (isLocationStale(loc.timestamp, nowTick)) return t(lang, 'staleLocation');
    return t(lang, 'sharingActive');
  };

  const statusColor = (status: SharingStatus, loc: MemberLocation | null) => {
    if (status === 'paused') return 'text-amber-700 dark:text-amber-400';
    if (status === 'stopped' || !loc) return 'text-slate-500 dark:text-slate-400';
    if (isLocationStale(loc.timestamp, nowTick)) return 'text-amber-700 dark:text-amber-400';
    return 'text-emerald-700 dark:text-emerald-400';
  };

  const getDistanceFromMe = (uid: string, loc: MemberLocation | null): string | null => {
    if (!myLocation || !loc || uid === currentUid) return null;
    const km = calculateDistanceKm(
      myLocation.latitude,
      myLocation.longitude,
      loc.latitude,
      loc.longitude
    );
    return formatDistance(km, lang);
  };

  const buildMemberIcon = (
    member: FamilyMember,
    profile: PublicProfile | null,
    loc: MemberLocation
  ) => {
    const stale = isLocationStale(loc.timestamp, nowTick);
    const isMe = member.uid === currentUid;
    const borderColor = isMe
      ? member.sharingStatus === 'active' && !stale
        ? '#2563EB'
        : '#D97706'
      : member.sharingStatus === 'paused' || stale
      ? '#D97706'
      : member.sharingStatus === 'stopped'
      ? '#64748B'
      : '#059669';

    const displayName = profile?.displayName || member.displayName;
    const safePhoto = sanitizeHttpsUrl(profile?.photoURL || member.photoURL);
    const safeName = escapeHtml(displayName);
    const initials = escapeHtml(getInitials(displayName));
    const shortName = safeName.length > 14 ? `${safeName.slice(0, 14)}…` : safeName;
    const labelText = isMe ? `${shortName} (${escapeHtml(t(lang, 'you'))})` : shortName;
    const pulseHtml = isMe && member.sharingStatus === 'active' && !stale ? '<span class="ft-me-pulse"></span>' : '';

    const html = `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);cursor:pointer;">
        ${pulseHtml}
        <div style="position:relative;z-index:2;width:44px;height:44px;border-radius:9999px;border:3px solid ${borderColor};background:#0F1F3D;overflow:hidden;box-shadow:0 4px 14px rgba(15,31,61,0.36);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:13px;">
          ${
            safePhoto
              ? `<img src="${escapeHtml(safePhoto)}" alt="${safeName}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;" />`
              : initials
          }
        </div>
        <div style="position:relative;z-index:2;margin-top:3px;padding:2px 8px;border-radius:6px;background:${borderColor};color:#fff;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.24);">
          ${labelText}${stale ? ' · !' : ''}
        </div>
      </div>
    `;

    return {
      borderColor,
      icon: L.divIcon({
        html,
        className: 'ft-custom-marker',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      }),
    };
  };

  return (
    <div className="relative flex w-full h-[calc(100vh-3.5rem-4rem)] lg:h-[calc(100vh-3.5rem)] overflow-hidden bg-slate-100 dark:bg-slate-950">
      {/* Main Full-Bleed Live Map */}
      <div
        className={`relative flex-1 min-w-0 ft-live-map ${
          mapStyle === 'dark' ? 'ft-map-dark' : ''
        }`}
      >
        <MapContainer
          center={[23.8103, 90.4125]}
          zoom={7}
          zoomControl={false}
          attributionControl={true}
          className="h-full w-full"
        >
          <ZoomControl position="bottomright" />
          <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} maxZoom={19} />
          <MapController command={command} points={allPoints} panelOpen={panelOpen} />

          {locatedMembers.map(({ member, profile, loc }) => {
            if (!loc) return null;
            const { borderColor, icon } = buildMemberIcon(member, profile, loc);
            return (
              <React.Fragment key={member.uid}>
                {loc.accuracy > 5 && loc.accuracy <= 25000 && (
                  <Circle
                    center={[loc.latitude, loc.longitude]}
                    radius={loc.accuracy}
                    pathOptions={{
                      color: borderColor,
                      fillColor: borderColor,
                      fillOpacity: 0.08,
                      weight: 1.5,
                    }}
                  />
                )}
                <Marker
                  position={[loc.latitude, loc.longitude]}
                  icon={icon}
                  zIndexOffset={member.uid === currentUid ? 500 : 100}
                  eventHandlers={{
                    click: () => handleLocateMember(member.uid),
                  }}
                />
              </React.Fragment>
            );
          })}
        </MapContainer>

        {/* TrainKothay-inspired Floating Top Status & Sharing Control Bar */}
        <div className="absolute top-3 left-3 right-16 sm:right-auto z-20 max-w-xl">
          <div className="rounded-xl bg-white/95 dark:bg-[#131D31]/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/90 px-3.5 py-2.5 shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {familyName}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap truncate">
                  <span>{members.length} {t(lang, 'membersCount')}</span>
                  <span aria-hidden="true"> · </span>
                  <span className={liveSharingCount > 0 ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                    {liveSharingCount} {t(lang, 'sharingCount')}
                  </span>
                  {isWatching && mySharingStatus === 'active' && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="text-blue-700 dark:text-blue-400 font-medium">
                        {t(lang, 'watchingLiveGps')}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {mySharingStatus !== 'active' ? (
                  <button
                    type="button"
                    disabled={isLocating}
                    onClick={() => setShowConsentModal(true)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isLocating
                      ? t(lang, 'updatingGps')
                      : mySharingStatus === 'paused'
                      ? t(lang, 'resumeSharing')
                      : t(lang, 'startSharing')}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isLocating}
                      onClick={() => onRefreshNow()}
                      aria-label={t(lang, 'updateNow')}
                      title={t(lang, 'updateNow')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isLocating ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">{t(lang, 'updateNow')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onPauseSharing}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      {t(lang, 'pauseSharing')}
                    </button>
                    <button
                      type="button"
                      onClick={onStopSharing}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                    >
                      <Square className="h-3 w-3" />
                      {t(lang, 'stopSharing')}
                    </button>
                  </>
                )}
              </div>
            </div>

            {geoError && (
              <div
                role="alert"
                className="mt-2 flex items-start justify-between gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200"
              >
                <span>{geoError}</span>
                <button type="button" onClick={onClearGeoError} className="shrink-0 font-semibold underline">
                  {t(lang, 'close')}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Floating Right-Side Map Controls */}
        <div className="absolute top-3 right-3 z-20 flex flex-col gap-2">
          <button
            type="button"
            onClick={onToggleMapStyle}
            title={mapStyle === 'light' ? t(lang, 'darkMap') : t(lang, 'lightMap')}
            aria-label={mapStyle === 'light' ? t(lang, 'darkMap') : t(lang, 'lightMap')}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 shadow-md hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {mapStyle === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleCenterOnMe}
            disabled={!myLocation}
            title={t(lang, 'centerOnMe')}
            aria-label={t(lang, 'centerOnMe')}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 shadow-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Crosshair className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleFitAll}
            disabled={allPoints.length === 0}
            title={t(lang, 'fitFamily')}
            aria-label={t(lang, 'fitFamily')}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 shadow-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setPanelOpen((o) => !o)}
            title={t(lang, 'toggleMembersPanel')}
            aria-label={t(lang, 'toggleMembersPanel')}
            className="hidden lg:inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 shadow-md hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {panelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </button>
        </div>

        {/* Empty overlay when nobody has shared coordinates yet */}
        {allPoints.length === 0 && (
          <div className="pointer-events-none absolute inset-x-4 bottom-24 lg:bottom-10 z-20 flex justify-center">
            <div className="max-w-md rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 px-4 py-3 text-center text-xs sm:text-sm text-slate-700 dark:text-slate-200 shadow-md">
              {t(lang, 'noSharingMembers')}
            </div>
          </div>
        )}

        {/* Selected Member Details Card */}
        {selectedEntry && (
          <div className="absolute left-3 right-3 sm:right-auto sm:w-80 bottom-16 lg:bottom-4 z-30 rounded-xl bg-white/98 dark:bg-[#131D31]/98 border border-slate-200 dark:border-slate-700 p-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  name={selectedEntry.profile?.displayName || selectedEntry.member.displayName}
                  photoURL={selectedEntry.profile?.photoURL || selectedEntry.member.photoURL}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {selectedEntry.profile?.displayName || selectedEntry.member.displayName}
                    {selectedEntry.member.uid === currentUid ? ` (${t(lang, 'you')})` : ''}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {selectedEntry.profile?.username ? `@${selectedEntry.profile.username}` : ''}
                    {selectedEntry.profile?.username ? ' · ' : ''}
                    <span className={statusColor(selectedEntry.member.sharingStatus, selectedEntry.loc)}>
                      {statusText(selectedEntry.member.sharingStatus, selectedEntry.loc)}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={t(lang, 'close')}
                onClick={() => setSelectedUid(null)}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedEntry.loc && (
              <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3">
                <div>
                  <p className="text-slate-400 dark:text-slate-500">{t(lang, 'lastUpdated')}</p>
                  <p className="font-medium tabular-nums">
                    {formatRelativeTime(selectedEntry.loc.timestamp, lang, nowTick)}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                    {formatExactTime(selectedEntry.loc.timestamp, lang)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 dark:text-slate-500">{t(lang, 'accuracy')}</p>
                  <p className="font-medium tabular-nums">
                    {formatAccuracy(selectedEntry.loc.accuracy, lang)}
                  </p>
                  {getDistanceFromMe(selectedEntry.member.uid, selectedEntry.loc) && (
                    <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400 tabular-nums">
                      {getDistanceFromMe(selectedEntry.member.uid, selectedEntry.loc)}
                    </p>
                  )}
                </div>
                <div className="col-span-2">
                  <p className="text-slate-400 dark:text-slate-500">{t(lang, 'coordinates')}</p>
                  <p className="font-mono text-[11px] tabular-nums">
                    {formatCoord(selectedEntry.loc.latitude)}, {formatCoord(selectedEntry.loc.longitude)}
                  </p>
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onViewMemberHistory(selectedEntry.member.uid)}
                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F1F3D] dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <History className="h-3.5 w-3.5" />
                {t(lang, 'viewHistory')}
              </button>
              {onMessageMember && selectedEntry.member.uid !== currentUid && (
                <button
                  type="button"
                  onClick={() => onMessageMember(selectedEntry.member.uid)}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  {t(lang, 'messageMemberBtn')}
                </button>
              )}
              {buildTelHref(selectedEntry.member.phone) && selectedEntry.member.uid !== currentUid && (
                <a
                  href={buildTelHref(selectedEntry.member.phone) || undefined}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Phone className="h-3.5 w-3.5" />
                  {t(lang, 'callMember')}
                </a>
              )}
            </div>
          </div>
        )}

        {/* Mobile Floating Family Status Strip */}
        <div className="lg:hidden absolute left-0 right-0 bottom-0 z-20 bg-white/95 dark:bg-[#131D31]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setMobileSheetExpanded((v) => !v)}
            className="w-full min-h-[44px] px-4 py-2 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <span>
              {t(lang, 'familyOverview')} · {liveSharingCount}/{members.length} {t(lang, 'sharingCount')}
            </span>
            {mobileSheetExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>

          {mobileSheetExpanded && (
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {locatedMembers.map(({ member, profile, loc }) => {
                const online = isUserOnline(profile, nowTick);
                const dist = getDistanceFromMe(member.uid, loc);
                return (
                  <button
                    key={member.uid}
                    type="button"
                    onClick={() => {
                      handleLocateMember(member.uid);
                      setMobileSheetExpanded(false);
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={profile?.displayName || member.displayName}
                        photoURL={profile?.photoURL || member.photoURL}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {profile?.displayName || member.displayName}
                          {member.uid === currentUid ? ` (${t(lang, 'you')})` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          <span className={online ? 'text-emerald-700 dark:text-emerald-400' : ''}>
                            {online ? t(lang, 'onlineLabel') : t(lang, 'offlineLabel')}
                          </span>
                          {' · '}
                          <span className={statusColor(member.sharingStatus, loc)}>
                            {statusText(member.sharingStatus, loc)}
                          </span>
                          {dist ? ` · ${dist}` : ''}
                        </p>
                      </div>
                    </div>
                    {loc && (
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {formatRelativeTime(loc.timestamp, lang, nowTick)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Desktop Collapsible Family Status Sidebar */}
      {panelOpen && (
        <aside className="hidden lg:flex lg:w-80 lg:flex-col shrink-0 bg-white dark:bg-[#131D31] border-l border-slate-200 dark:border-slate-800">
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t(lang, 'familyOverview')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {members.length} {t(lang, 'membersCount')} · {liveSharingCount} {t(lang, 'sharingCount')}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {locatedMembers.map(({ member, profile, loc }) => {
              const isSelected = selectedUid === member.uid;
              const online = isUserOnline(profile, nowTick);
              const dist = getDistanceFromMe(member.uid, loc);
              const displayName = profile?.displayName || member.displayName;
              return (
                <button
                  key={member.uid}
                  type="button"
                  onClick={() => handleLocateMember(member.uid)}
                  className={`w-full px-4 py-3 flex items-start gap-3 text-left transition-colors ${
                    isSelected
                      ? 'bg-blue-50/75 dark:bg-blue-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <Avatar name={displayName} photoURL={profile?.photoURL || member.photoURL} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {displayName}
                        {member.uid === currentUid ? ` (${t(lang, 'you')})` : ''}
                      </p>
                      {loc && (
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {formatRelativeTime(loc.timestamp, lang, nowTick)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {profile?.username ? `@${profile.username} · ` : ''}
                      <span className={online ? 'text-emerald-700 dark:text-emerald-400' : ''}>
                        {online ? t(lang, 'onlineLabel') : t(lang, 'offlineLabel')}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums truncate">
                      <span className={statusColor(member.sharingStatus, loc)}>
                        {statusText(member.sharingStatus, loc)}
                      </span>
                      {dist ? (
                        <span className="text-slate-500 dark:text-slate-400"> · {dist}</span>
                      ) : null}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {t(lang, 'foregroundWarning')}
          </div>
        </aside>
      )}

      <ConfirmModal
        open={showConsentModal}
        title={t(lang, 'gpsConsentTitle')}
        body={t(lang, 'gpsConsentBody')}
        confirmLabel={t(lang, 'gpsConsentConfirm')}
        cancelLabel={t(lang, 'cancel')}
        busy={isLocating}
        onCancel={() => setShowConsentModal(false)}
        onConfirm={async () => {
          setShowConsentModal(false);
          await onStartSharing();
        }}
      />
    </div>
  );
};
