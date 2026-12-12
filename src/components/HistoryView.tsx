import React, { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Lock, Trash2 } from 'lucide-react';
import { db } from '../lib/firebase';
import {
  calculateDistanceKm,
  formatAccuracy,
  formatCoord,
  formatExactTime,
  formatRouteLength,
  HISTORY_RETENTION_MS,
  parseFriendlyError,
  timestampToMillis,
  toLocalDateKey,
} from '../lib/helpers';
import { t } from '../lib/i18n';
import type { FamilyMember, Language, LocationHistoryPoint, MapStyle } from '../types';

const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

interface HistoryCommand {
  seq: number;
  coords: [number, number];
}

const HistoryMapController: React.FC<{
  positions: [number, number][];
  command: HistoryCommand | null;
}> = ({ positions, command }) => {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 150);
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    if (positions.length === 0) return;
    if (positions.length === 1) {
      map.setView(positions[0], 15);
    } else {
      map.fitBounds(L.latLngBounds(positions), { padding: [44, 44], maxZoom: 16 });
    }
  }, [map, positions]);

  useEffect(() => {
    if (!command) return;
    map.flyTo(command.coords, 16, { duration: 0.5 });
  }, [map, command]);

  return null;
};

interface HistoryViewProps {
  lang: Language;
  familyId: string;
  currentUid: string;
  members: FamilyMember[];
  selectedMemberUid: string;
  onSelectMemberUid: (uid: string) => void;
  mapStyle: MapStyle;
  onCleanupOldHistory: () => Promise<number>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  lang,
  familyId,
  currentUid,
  members,
  selectedMemberUid,
  onSelectMemberUid,
  mapStyle,
  onCleanupOldHistory,
}) => {
  const todayKey = useMemo(() => toLocalDateKey(Date.now()), []);
  const yesterdayKey = useMemo(() => toLocalDateKey(Date.now() - 24 * 60 * 60 * 1000), []);
  const [dateFilter, setDateFilter] = useState<string>(todayKey);
  const [points, setPoints] = useState<LocationHistoryPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [command, setCommand] = useState<HistoryCommand | null>(null);

  const selectedMember = useMemo(
    () => members.find((m) => m.uid === selectedMemberUid) || null,
    [members, selectedMemberUid]
  );
  const memberAllowsHistory =
    selectedMemberUid === currentUid ||
    selectedMember?.shareHistory !== false;

  // Query history strictly scoped to selectedMemberUid so Firestore rules can verify shareHistory permission.
  // Sorting and date filtering run client-side to avoid requiring custom composite indexes.
  useEffect(() => {
    if (!familyId || !selectedMemberUid) {
      setPoints([]);
      setPermissionBlocked(false);
      return;
    }
    if (!memberAllowsHistory) {
      setPoints([]);
      setPermissionBlocked(true);
      return;
    }

    setLoading(true);
    setPermissionBlocked(false);
    const q = query(
      collection(db, 'families', familyId, 'locationHistory'),
      where('userId', '==', selectedMemberUid),
      limit(300)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPoints(snap.docs.map((d) => d.data() as LocationHistoryPoint));
        setLoading(false);
      },
      (err) => {
        if (String(err).includes('permission-denied')) {
          setPermissionBlocked(true);
          setPoints([]);
        } else {
          setStatusMsg(parseFriendlyError(err, lang));
        }
        setLoading(false);
      }
    );
    return unsub;
  }, [familyId, selectedMemberUid, memberAllowsHistory, lang]);

  const filteredPoints = useMemo(() => {
    const cutoff = Date.now() - HISTORY_RETENTION_MS;
    return points
      .filter((p) => {
        const ms = timestampToMillis(p.recordedAt);
        if (ms === null) return dateFilter === todayKey || dateFilter === 'all';
        if (ms < cutoff) return false;
        if (dateFilter === 'all') return true;
        return toLocalDateKey(ms) === dateFilter;
      })
      .sort((a, b) => (timestampToMillis(b.recordedAt) ?? 0) - (timestampToMillis(a.recordedAt) ?? 0));
  }, [points, dateFilter, todayKey]);

  const chronologicalPoints = useMemo(() => [...filteredPoints].reverse(), [filteredPoints]);
  const linePositions = useMemo<[number, number][]>(
    () => chronologicalPoints.map((p) => [p.latitude, p.longitude]),
    [chronologicalPoints]
  );

  const totalDistanceKm = useMemo(() => {
    let total = 0;
    for (let i = 1; i < chronologicalPoints.length; i++) {
      total += calculateDistanceKm(
        chronologicalPoints[i - 1].latitude,
        chronologicalPoints[i - 1].longitude,
        chronologicalPoints[i].latitude,
        chronologicalPoints[i].longitude
      );
    }
    return total;
  }, [chronologicalPoints]);

  const handleCleanup = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const count = await onCleanupOldHistory();
      setStatusMsg(`${t(lang, 'cleanedMsg')}: ${count}`);
    } catch (err) {
      setStatusMsg(parseFriendlyError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {t(lang, 'historyTitle')}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredPoints.length} {t(lang, 'historyPoints')}
              {filteredPoints.length > 1 && (
                <>
                  {' · '}
                  {t(lang, 'routeDistanceLabel')}: {formatRouteLength(totalDistanceKm, lang)}
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label={t(lang, 'selectMember')}
              value={selectedMemberUid}
              onChange={(e) => onSelectMemberUid(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            >
              {members.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName}
                  {m.uid === currentUid ? ` (${t(lang, 'you')})` : ''}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label={t(lang, 'historyDateLabel')}
              max={todayKey}
              value={dateFilter === 'all' ? todayKey : dateFilter}
              onChange={(e) => setDateFilter(e.target.value || todayKey)}
              className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
              <button
                type="button"
                onClick={() => setDateFilter(todayKey)}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  dateFilter === todayKey
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t(lang, 'todayBtn')}
              </button>
              <button
                type="button"
                onClick={() => setDateFilter(yesterdayKey)}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  dateFilter === yesterdayKey
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t(lang, 'yesterdayBtn')}
              </button>
              <button
                type="button"
                onClick={() => setDateFilter('all')}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  dateFilter === 'all'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t(lang, 'all7DaysBtn')}
              </button>
            </div>

            {selectedMemberUid === currentUid && (
              <button
                type="button"
                disabled={busy}
                onClick={handleCleanup}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t(lang, 'cleanupNow')}
              </button>
            )}
          </div>
        </div>
        {statusMsg && (
          <p className="mt-3 text-xs font-medium text-blue-600 dark:text-blue-400">{statusMsg}</p>
        )}
      </div>

      {permissionBlocked ? (
        <div className="rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            <Lock className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t(lang, 'historyPrivateTitle')}
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t(lang, 'historyPrivateDesc')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          <div
            className={`xl:col-span-7 relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 h-[380px] sm:h-[460px] ${
              mapStyle === 'dark' ? 'ft-map-dark' : ''
            }`}
          >
            <MapContainer
              center={[23.8103, 90.4125]}
              zoom={7}
              zoomControl={true}
              attributionControl={true}
              className="h-full w-full"
            >
              <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} maxZoom={19} />
              <HistoryMapController positions={linePositions} command={command} />

              {linePositions.length > 1 && (
                <Polyline
                  positions={linePositions}
                  pathOptions={{
                    color: '#2563EB',
                    weight: 3.5,
                    opacity: 0.85,
                  }}
                />
              )}

              {chronologicalPoints.map((pt, idx) => {
                const isFirst = idx === 0 && chronologicalPoints.length > 1;
                const isLatest = idx === chronologicalPoints.length - 1;
                return (
                  <CircleMarker
                    key={pt.id}
                    center={[pt.latitude, pt.longitude]}
                    radius={isLatest ? 8 : isFirst ? 7 : 4.5}
                    pathOptions={{
                      color: isLatest || isFirst ? '#FFFFFF' : '#2563EB',
                      weight: 2,
                      fillColor: isLatest ? '#2563EB' : isFirst ? '#059669' : '#FFFFFF',
                      fillOpacity: 1,
                    }}
                  >
                    <Popup>
                      <div className="text-xs leading-relaxed">
                        <p className="font-semibold">{formatExactTime(pt.recordedAt, lang)}</p>
                        <p className="font-mono">
                          {formatCoord(pt.latitude)}, {formatCoord(pt.longitude)}
                        </p>
                        <p>{formatAccuracy(pt.accuracy, lang)}</p>
                      </div>
                    </Popup>
                  </CircleMarker>
                );
              })}
            </MapContainer>

            {!loading && filteredPoints.length === 0 && (
              <div className="pointer-events-none absolute inset-x-4 bottom-8 z-20 flex justify-center">
                <div className="rounded-xl bg-white/95 dark:bg-[#131D31]/95 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200 shadow-sm">
                  {t(lang, 'historyEmpty')}
                </div>
              </div>
            )}
          </div>

          <div className="xl:col-span-5 rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t(lang, 'historyPoints')}
              </h3>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredPoints.length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px]">
              {loading ? (
                <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
                  {t(lang, 'loading')}
                </p>
              ) : filteredPoints.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
                  {t(lang, 'historyEmpty')}
                </p>
              ) : (
                filteredPoints.map((pt, idx) => (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() =>
                      setCommand({
                        seq: Date.now(),
                        coords: [pt.latitude, pt.longitude],
                      })
                    }
                    className="w-full px-5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-white tabular-nums">
                      {formatExactTime(pt.recordedAt, lang)}
                      {idx === 0 && (
                        <span className="ml-2 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                          · Latest
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatCoord(pt.latitude)}, {formatCoord(pt.longitude)} ·{' '}
                      {formatAccuracy(pt.accuracy, lang)}
                    </p>
                  </button>
                ))
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {t(lang, 'historyRetentionNote')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
