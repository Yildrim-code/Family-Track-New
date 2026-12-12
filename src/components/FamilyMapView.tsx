import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, TileLayer, useMap, ZoomControl } from 'react-leaflet';
import {
  Crosshair,
  History,
  Maximize2,
  Moon,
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
  escapeHtml,
  formatAccuracy,
  formatCoord,
  formatRelativeTime,
  getInitials,
  isLocationStale,
  sanitizeHttpsUrl,
} from '../lib/helpers';
import { t } from '../lib/i18n';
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
}> = ({ command, points }) => {
  const map = useMap();
  const initialFitDoneRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    if (points.length === 0 || initialFitDoneRef.current) return;
    initialFitDoneRef.current = true;
    if (points.length === 1) {
      map.setView(points[0], 15);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [52, 52], maxZoom: 16 });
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
        map.fitBounds(L.latLngBounds(command.points), { padding: [56, 56], maxZoom: 16 });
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
  geoError: string | null;
  onClearGeoError: () => void;
  onStartSharing: () => Promise<boolean>;
  onPauseSharing: () => Promise<void>;
  onStopSharing: () => Promise<void>;
  onRefreshNow: () => Promise<boolean>;
  onViewMemberHistory: (uid: string) => void;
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
  geoError,
  onClearGeoError,
  onStartSharing,
  onPauseSharing,
  onStopSharing,
  onRefreshNow,
  onViewMemberHistory,
}) => {
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [command, setCommand] = useState<MapCommand | null>(null);

  // Tick every 30s so relative times and >10min stale indicators stay accurate
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const locatedMembers = useMemo(() => {
    return members
      .map((member) => ({
        member,
        loc: locations[member.uid] || null,
      }))
      .sort((a, b) => {
        if (a.member.uid === currentUid) return -1;
        if (b.member.uid === currentUid) return 1;
        return a.member.displayName.localeCompare(b.member.displayName);
      });
  }, [members, locations, currentUid]);

  const allPoints = useMemo<[number, number][]>(() => {
    return locatedMembers
      .filter((e): e is { member: FamilyMember; loc: MemberLocation } => Boolean(e.loc))
      .map((e) => [e.loc.latitude, e.loc.longitude]);
  }, [locatedMembers]);

  const sharingCount = useMemo(
    () => members.filter((m) => m.sharingStatus === 'active').length,
    [members]
  );

  const myLocation = locations[currentUid] || null;
  const selectedEntry = selectedUid
    ? locatedMembers.find((e) => e.member.uid === selectedUid) || null
    : null;

  // External focus trigger (from SOS "View on Map" or Family list)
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
    if (!loc) return;
    setSelectedUid(uid);
    setCommand({
      seq: Date.now(),
      type: 'fly',
      coords: [loc.latitude, loc.longitude],
    });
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

  const buildMemberIcon = (member: FamilyMember, loc: MemberLocation) => {
    const stale = isLocationStale(loc.timestamp, nowTick);
    const isMe = member.uid === currentUid;
    const borderColor =
      member.sharingStatus === 'paused'
        ? '#D97706'
        : member.sharingStatus === 'stopped'
        ? '#64748B'
        : stale
        ? '#D97706'
        : isMe
        ? '#2563EB'
        : '#0F1F3D';

    const safePhoto = sanitizeHttpsUrl(member.photoURL);
    const safeName = escapeHtml(member.displayName);
    const initials = escapeHtml(getInitials(member.displayName));
    const displayLabel = safeName.length > 14 ? `${safeName.slice(0, 14)}…` : safeName;

    const html = `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);cursor:pointer;">
        <div style="width:42px;height:42px;border-radius:9999px;border:3px solid ${borderColor};background:#0F1F3D;overflow:hidden;box-shadow:0 4px 12px rgba(15,31,61,0.32);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:13px;">
          ${
            safePhoto
              ? `<img src="${escapeHtml(safePhoto)}" alt="${safeName}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;" />`
              : initials
          }
        </div>
        <div style="margin-top:3px;padding:2px 7px;border-radius:6px;background:${borderColor};color:#fff;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.2);">
          ${displayLabel}${stale ? ' · !' : ''}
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
    <div className="space-y-4">
      {/* Compact Dashboard Summary & Sharing Controls */}
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white truncate">
              {familyName}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
              {members.length} {t(lang, 'membersCount')}
              {' · '}
              {sharingCount} {t(lang, 'sharingCount')}
              {' · '}
              <span className={statusColor(mySharingStatus, myLocation)}>
                {statusText(mySharingStatus, myLocation)}
              </span>
              {myLocation && (
                <>
                  {' · '}
                  {formatRelativeTime(myLocation.timestamp, lang, nowTick)}
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {mySharingStatus !== 'active' ? (
              <button
                type="button"
                disabled={isLocating}
                onClick={() => setShowConsentModal(true)}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Play className="h-4 w-4" />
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
                  onClick={onRefreshNow}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`h-4 w-4 ${isLocating ? 'animate-spin' : ''}`} />
                  {isLocating ? t(lang, 'updatingGps') : t(lang, 'updateNow')}
                </button>
                <button
                  type="button"
                  onClick={onPauseSharing}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Pause className="h-4 w-4" />
                  {t(lang, 'pauseSharing')}
                </button>
                <button
                  type="button"
                  onClick={onStopSharing}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                >
                  <Square className="h-3.5 w-3.5" />
                  {t(lang, 'stopSharing')}
                </button>
              </>
            )}
          </div>
        </div>

        {geoError && (
          <div
            role="alert"
            className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
          >
            <span>{geoError}</span>
            <button type="button" onClick={onClearGeoError} className="shrink-0 font-semibold underline">
              {t(lang, 'close')}
            </button>
          </div>
        )}
      </div>

      {/* Interactive React-Leaflet OpenStreetMap + Member List Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div
          className={`xl:col-span-8 relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 h-[440px] sm:h-[520px] xl:h-[580px] ${
            mapStyle === 'dark' ? 'ft-map-dark' : ''
          }`}
        >
          <MapContainer
            center={[20, 0]}
            zoom={2}
            zoomControl={false}
            attributionControl={true}
            className="h-full w-full"
          >
            <ZoomControl position="bottomright" />
            <TileLayer
              url={OSM_TILE_URL}
              attribution={OSM_ATTRIBUTION}
              maxZoom={19}
            />
            <MapController command={command} points={allPoints} />

            {locatedMembers.map(({ member, loc }) => {
              if (!loc) return null;
              const { borderColor, icon } = buildMemberIcon(member, loc);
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
                        weight: 1,
                      }}
                    />
                  )}
                  <Marker
                    position={[loc.latitude, loc.longitude]}
                    icon={icon}
                    eventHandlers={{
                      click: () => handleLocateMember(member.uid),
                    }}
                  />
                </React.Fragment>
              );
            })}
          </MapContainer>

          {/* Floating Map Controls */}
          <div className="absolute top-3 right-3 z-20 flex flex-col gap-2">
            <button
              type="button"
              onClick={onToggleMapStyle}
              title={mapStyle === 'light' ? t(lang, 'darkMap') : t(lang, 'lightMap')}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {mapStyle === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              <span className="hidden sm:inline">
                {mapStyle === 'light' ? t(lang, 'darkMap') : t(lang, 'lightMap')}
              </span>
            </button>
            <button
              type="button"
              onClick={handleCenterOnMe}
              disabled={!myLocation}
              title={t(lang, 'centerOnMe')}
              className="min-h-[40px] inline-flex items-center justify-center rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 px-3 py-2 text-slate-800 dark:text-slate-100 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <Crosshair className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleFitAll}
              disabled={allPoints.length === 0}
              title={t(lang, 'fitFamily')}
              className="min-h-[40px] inline-flex items-center justify-center rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 px-3 py-2 text-slate-800 dark:text-slate-100 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>

          {/* Empty state overlay when nobody has shared coordinates yet */}
          {allPoints.length === 0 && (
            <div className="pointer-events-none absolute inset-x-4 bottom-12 z-20 flex justify-center">
              <div className="max-w-md rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 px-4 py-3 text-center text-xs sm:text-sm text-slate-700 dark:text-slate-200 shadow-md">
                {t(lang, 'noSharingMembers')}
              </div>
            </div>
          )}

          {/* Selected Member Info Card */}
          {selectedEntry && (
            <div className="absolute left-3 right-3 sm:right-auto sm:w-80 bottom-3 z-20 rounded-2xl bg-white/98 dark:bg-[#131D31]/98 border border-slate-200 dark:border-slate-700 p-4 shadow-lg">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={selectedEntry.member.displayName} photoURL={selectedEntry.member.photoURL} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {memberProfiles[selectedEntry.member.uid]?.displayName || selectedEntry.member.displayName}
                      {selectedEntry.member.uid === currentUid ? ` (${t(lang, 'you')})` : ''}
                    </p>
                    {memberProfiles[selectedEntry.member.uid]?.username && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{memberProfiles[selectedEntry.member.uid].username}
                      </p>
                    )}
                    <p className={`text-xs ${statusColor(selectedEntry.member.sharingStatus, selectedEntry.loc)}`}>
                      {statusText(selectedEntry.member.sharingStatus, selectedEntry.loc)}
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
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div>
                    <p className="text-slate-400 dark:text-slate-500">{t(lang, 'lastUpdated')}</p>
                    <p className="font-medium tabular-nums">
                      {formatRelativeTime(selectedEntry.loc.timestamp, lang, nowTick)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400 dark:text-slate-500">{t(lang, 'accuracy')}</p>
                    <p className="font-medium tabular-nums">
                      {formatAccuracy(selectedEntry.loc.accuracy, lang)}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-slate-400 dark:text-slate-500">{t(lang, 'coordinates')}</p>
                    <p className="font-mono text-[11px] tabular-nums">
                      {formatCoord(selectedEntry.loc.latitude)}, {formatCoord(selectedEntry.loc.longitude)}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onViewMemberHistory(selectedEntry.member.uid)}
                  className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F1F3D] dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                >
                  <History className="h-3.5 w-3.5" />
                  {t(lang, 'viewHistory')}
                </button>
                {buildTelHref(selectedEntry.member.phone) && (
                  <a
                    href={buildTelHref(selectedEntry.member.phone) || undefined}
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {t(lang, 'callMember')}
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Live Family Member List */}
        <div className="xl:col-span-4 rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t(lang, 'familyOverview')}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t(lang, 'foregroundWarning')}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 max-h-[360px] xl:max-h-[480px]">
            {locatedMembers.map(({ member, loc }) => {
              const isSelected = selectedUid === member.uid;
              return (
                <div
                  key={member.uid}
                  className={`px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-blue-50/70 dark:bg-blue-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => (loc ? handleLocateMember(member.uid) : setSelectedUid(member.uid))}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <Avatar name={member.displayName} photoURL={member.photoURL} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {memberProfiles[member.uid]?.displayName || member.displayName}
                        {member.uid === currentUid ? ` (${t(lang, 'you')})` : ''}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {memberProfiles[member.uid]?.username ? `@${memberProfiles[member.uid].username} · ` : ''}
                        <span className={statusColor(member.sharingStatus, loc)}>
                          {statusText(member.sharingStatus, loc)}
                        </span>
                        {loc ? ` · ${formatRelativeTime(loc.timestamp, lang, nowTick)}` : ''}
                      </p>
                    </div>
                  </button>
                  {loc && (
                    <button
                      type="button"
                      onClick={() => handleLocateMember(member.uid)}
                      className="min-h-[36px] shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      {t(lang, 'locateMember')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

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
