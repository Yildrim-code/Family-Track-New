import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { calculateDistanceKm, UPDATE_INTERVAL_MS } from '../lib/helpers';
import {
  cleanupOldOwnHistory,
  setSharingStatus,
  uploadLocationSample,
} from '../services/familyService';
import {
  browserLocationProvider,
  type LocationProvider,
  type PositionSample,
} from '../services/locationProvider';
import type { GeoPermissionState, SharingStatus } from '../types';

export type LocalCoords = PositionSample;

const MIN_MOVE_KM_FOR_LIVE_UPLOAD = 0.02; // 20 meters
const MIN_LIVE_UPLOAD_INTERVAL_MS = 12 * 1000; // 12 seconds throttle while moving
const MIN_MOVE_KM_FOR_HISTORY = 0.03; // 30 meters
const MIN_HISTORY_INTERVAL_MS = 60 * 1000; // 1 minute min between moving breadcrumbs
const MAX_HISTORY_INTERVAL_MS = 5 * 60 * 1000; // 5 minute stationary breadcrumb

interface UseGeolocationSharingOptions {
  user: User | null;
  familyId: string;
  serverSharingStatus: SharingStatus;
  isOnline: boolean;
  provider?: LocationProvider;
}

export function useGeolocationSharing({
  user,
  familyId,
  serverSharingStatus,
  isOnline,
  provider = browserLocationProvider,
}: UseGeolocationSharingOptions) {
  const [permission, setPermission] = useState<GeoPermissionState>('unknown');
  const [gpsAvailable] = useState<boolean>(() => provider.isSupported);
  const [isLocating, setIsLocating] = useState(false);
  const [isWatching, setIsWatching] = useState(false);
  const [localCoords, setLocalCoords] = useState<LocalCoords | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [lastUploadMs, setLastUploadMs] = useState<number | null>(null);

  const localCoordsRef = useRef<LocalCoords | null>(null);
  const lastUploadedCoordsRef = useRef<LocalCoords | null>(null);
  const lastUploadTimeRef = useRef<number>(0);
  const lastHistoryCoordsRef = useRef<LocalCoords | null>(null);
  const lastHistoryTimeRef = useRef<number>(0);
  const isOnlineRef = useRef<boolean>(isOnline);
  const cleanupRanForFamilyRef = useRef<string>('');
  const stopWatchRef = useRef<(() => void) | null>(null);
  const uploadInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    localCoordsRef.current = localCoords;
  }, [localCoords]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  // Monitor browser geolocation permission state when supported
  useEffect(() => {
    if (!gpsAvailable) {
      setPermission('unavailable');
      return;
    }
    let mounted = true;
    let statusObj: PermissionStatus | null = null;
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((res) => {
          if (!mounted) return;
          statusObj = res;
          setPermission(res.state as GeoPermissionState);
          res.onchange = () => {
            if (mounted) setPermission(res.state as GeoPermissionState);
          };
        })
        .catch(() => {
          if (mounted) setPermission('unknown');
        });
    } else {
      setPermission('unknown');
    }
    return () => {
      mounted = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, [gpsAvailable]);

  const stopWatcher = useCallback(() => {
    if (stopWatchRef.current) {
      stopWatchRef.current();
      stopWatchRef.current = null;
    }
    setIsWatching(false);
  }, []);

  const uploadSampleIfNeeded = useCallback(
    async (sample: PositionSample, force = false): Promise<boolean> => {
      if (!user || !familyId) return false;
      if (!isOnlineRef.current) {
        setGeoError('You are offline. Location will upload once internet returns.');
        return false;
      }
      if (uploadInFlightRef.current && !force) return false;

      const now = Date.now();
      const prevLoc = lastUploadedCoordsRef.current;
      const elapsedLive = now - lastUploadTimeRef.current;
      const movedLiveKm = prevLoc
        ? calculateDistanceKm(prevLoc.latitude, prevLoc.longitude, sample.latitude, sample.longitude)
        : Infinity;

      const shouldUploadLive =
        force ||
        !prevLoc ||
        (movedLiveKm >= MIN_MOVE_KM_FOR_LIVE_UPLOAD && elapsedLive >= MIN_LIVE_UPLOAD_INTERVAL_MS) ||
        elapsedLive >= UPDATE_INTERVAL_MS;

      if (!shouldUploadLive) return false;

      const prevHist = lastHistoryCoordsRef.current;
      const elapsedHist = now - lastHistoryTimeRef.current;
      const movedHistKm = prevHist
        ? calculateDistanceKm(prevHist.latitude, prevHist.longitude, sample.latitude, sample.longitude)
        : Infinity;
      const shouldRecordHistory =
        force ||
        !prevHist ||
        (movedHistKm >= MIN_MOVE_KM_FOR_HISTORY && elapsedHist >= MIN_HISTORY_INTERVAL_MS) ||
        elapsedHist >= MAX_HISTORY_INTERVAL_MS;

      uploadInFlightRef.current = true;
      try {
        await uploadLocationSample({
          familyId,
          userId: user.uid,
          latitude: sample.latitude,
          longitude: sample.longitude,
          accuracy: sample.accuracy,
          recordHistory: shouldRecordHistory,
        });
        lastUploadedCoordsRef.current = sample;
        lastUploadTimeRef.current = now;
        if (shouldRecordHistory) {
          lastHistoryCoordsRef.current = sample;
          lastHistoryTimeRef.current = now;
        }
        setLastUploadMs(now);
        setGeoError(null);

        if (cleanupRanForFamilyRef.current !== familyId) {
          cleanupRanForFamilyRef.current = familyId;
          cleanupOldOwnHistory(familyId, user.uid).catch(() => {});
        }
        return true;
      } catch (err) {
        setGeoError(err instanceof Error ? err.message : 'Location update failed.');
        return false;
      } finally {
        uploadInFlightRef.current = false;
      }
    },
    [user, familyId]
  );

  const requestCurrentPosition = useCallback(async (): Promise<LocalCoords> => {
    try {
      const sample = await provider.getCurrentPosition();
      setPermission('granted');
      setLocalCoords(sample);
      setGeoError(null);
      return sample;
    } catch (err) {
      const geoErr = err as { code?: string; message?: string };
      if (geoErr?.code === 'PERMISSION_DENIED') {
        setPermission('denied');
      }
      throw new Error(geoErr?.message || 'Unable to get device location.');
    }
  }, [provider]);

  const captureAndUpload = useCallback(
    async (recordHistory = true): Promise<boolean> => {
      if (!user || !familyId) return false;
      if (!isOnlineRef.current) {
        setGeoError('You are offline. Location will upload once internet returns.');
        return false;
      }
      setIsLocating(true);
      setGeoError(null);
      try {
        const coords = await requestCurrentPosition();
        await uploadSampleIfNeeded(coords, recordHistory);
        return true;
      } catch (err) {
        setGeoError(err instanceof Error ? err.message : 'Location update failed.');
        return false;
      } finally {
        setIsLocating(false);
      }
    },
    [user, familyId, requestCurrentPosition, uploadSampleIfNeeded]
  );

  const startSharing = useCallback(async (): Promise<boolean> => {
    return captureAndUpload(true);
  }, [captureAndUpload]);

  const pauseSharing = useCallback(async (): Promise<void> => {
    stopWatcher();
    if (!user || !familyId) return;
    setGeoError(null);
    const c = localCoordsRef.current;
    await setSharingStatus(
      familyId,
      user,
      'paused',
      c ? { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy } : null
    );
  }, [user, familyId, stopWatcher]);

  const stopSharing = useCallback(async (): Promise<void> => {
    stopWatcher();
    if (!user || !familyId) return;
    setGeoError(null);
    const c = localCoordsRef.current;
    await setSharingStatus(
      familyId,
      user,
      'stopped',
      c ? { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy } : null
    );
  }, [user, familyId, stopWatcher]);

  // Real-time continuous watchPosition() ONLY while serverSharingStatus === 'active'.
  // Immediately clears the watcher when paused, stopped, signed out, or unmounted.
  useEffect(() => {
    stopWatcher();
    if (!user || !familyId || serverSharingStatus !== 'active' || !gpsAvailable) {
      return;
    }

    setIsWatching(true);
    const stop = provider.watchPosition(
      (sample) => {
        setPermission('granted');
        setLocalCoords(sample);
        uploadSampleIfNeeded(sample, false).catch(() => {});
      },
      (err) => {
        if (err.code === 'PERMISSION_DENIED') {
          setPermission('denied');
        }
        setGeoError(err.message);
      }
    );
    stopWatchRef.current = stop;

    return () => {
      stopWatcher();
    };
  }, [user, familyId, serverSharingStatus, gpsAvailable, provider, stopWatcher, uploadSampleIfNeeded]);

  // Flush latest position as soon as internet reconnects while actively sharing
  useEffect(() => {
    if (isOnline && serverSharingStatus === 'active' && localCoordsRef.current && user && familyId) {
      uploadSampleIfNeeded(localCoordsRef.current, false).catch(() => {});
    }
  }, [isOnline, serverSharingStatus, user, familyId, uploadSampleIfNeeded]);

  return {
    permission,
    gpsAvailable,
    supportsBackgroundTracking: provider.supportsBackgroundTracking,
    isLocating,
    isWatching,
    localCoords,
    geoError,
    lastUploadMs,
    clearGeoError: () => setGeoError(null),
    requestCurrentPosition,
    captureAndUpload,
    startSharing,
    pauseSharing,
    stopSharing,
  };
}
