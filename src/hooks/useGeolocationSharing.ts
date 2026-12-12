import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { UPDATE_INTERVAL_MS } from '../lib/helpers';
import {
  cleanupOldOwnHistory,
  setSharingStatus,
  uploadLocationSample,
} from '../services/familyService';
import type { GeoPermissionState, SharingStatus } from '../types';

export interface LocalCoords {
  latitude: number;
  longitude: number;
  accuracy: number;
  capturedAtMs: number;
}

interface UseGeolocationSharingOptions {
  user: User | null;
  familyId: string;
  serverSharingStatus: SharingStatus;
  isOnline: boolean;
}

export function useGeolocationSharing({
  user,
  familyId,
  serverSharingStatus,
  isOnline,
}: UseGeolocationSharingOptions) {
  const [permission, setPermission] = useState<GeoPermissionState>('unknown');
  const [gpsAvailable] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator
  );
  const [isLocating, setIsLocating] = useState(false);
  const [localCoords, setLocalCoords] = useState<LocalCoords | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [lastUploadMs, setLastUploadMs] = useState<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const cleanupRanForFamilyRef = useRef<string>('');
  const localCoordsRef = useRef<LocalCoords | null>(null);

  useEffect(() => {
    localCoordsRef.current = localCoords;
  }, [localCoords]);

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

  const requestCurrentPosition = useCallback((): Promise<LocalCoords> => {
    return new Promise((resolve, reject) => {
      if (!gpsAvailable) {
        reject(new Error('Geolocation is not supported on this device/browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const sample: LocalCoords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 0,
            capturedAtMs: pos.timestamp || Date.now(),
          };
          setPermission('granted');
          setLocalCoords(sample);
          setGeoError(null);
          resolve(sample);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setPermission('denied');
            reject(new Error('Location permission denied. Please enable it in your browser settings.'));
          } else if (err.code === err.POSITION_UNAVAILABLE) {
            reject(new Error('GPS signal is unavailable right now. Try moving near a window or outdoors.'));
          } else if (err.code === err.TIMEOUT) {
            reject(new Error('Timed out while getting your GPS position. Please try again.'));
          } else {
            reject(new Error(err.message || 'Unable to get device location.'));
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 30000,
        }
      );
    });
  }, [gpsAvailable]);

  const captureAndUpload = useCallback(
    async (recordHistory = true): Promise<boolean> => {
      if (!user || !familyId) return false;
      if (!isOnline) {
        setGeoError('You are offline. Location will upload once internet returns.');
        return false;
      }
      setIsLocating(true);
      setGeoError(null);
      try {
        const coords = await requestCurrentPosition();
        await uploadLocationSample({
          familyId,
          userId: user.uid,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          recordHistory,
        });
        setLastUploadMs(Date.now());
        if (cleanupRanForFamilyRef.current !== familyId) {
          cleanupRanForFamilyRef.current = familyId;
          cleanupOldOwnHistory(familyId, user.uid).catch(() => {});
        }
        return true;
      } catch (err) {
        setGeoError(err instanceof Error ? err.message : 'Location update failed.');
        return false;
      } finally {
        setIsLocating(false);
      }
    },
    [user, familyId, isOnline, requestCurrentPosition]
  );

  const startSharing = useCallback(async (): Promise<boolean> => {
    return captureAndUpload(true);
  }, [captureAndUpload]);

  const pauseSharing = useCallback(async (): Promise<void> => {
    if (!user || !familyId) return;
    setGeoError(null);
    const c = localCoordsRef.current;
    await setSharingStatus(
      familyId,
      user,
      'paused',
      c ? { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy } : null
    );
  }, [user, familyId]);

  const stopSharing = useCallback(async (): Promise<void> => {
    if (!user || !familyId) return;
    setGeoError(null);
    const c = localCoordsRef.current;
    await setSharingStatus(
      familyId,
      user,
      'stopped',
      c ? { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy } : null
    );
  }, [user, familyId]);

  // Foreground ~5-minute refresh while active & page is open
  useEffect(() => {
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (!user || !familyId || serverSharingStatus !== 'active' || !gpsAvailable) {
      return;
    }

    intervalRef.current = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        captureAndUpload(true).catch(() => {});
      }
    }, UPDATE_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        const last = lastUploadMs ?? 0;
        if (Date.now() - last >= UPDATE_INTERVAL_MS) {
          captureAndUpload(true).catch(() => {});
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, familyId, serverSharingStatus, gpsAvailable, lastUploadMs, captureAndUpload]);

  return {
    permission,
    gpsAvailable,
    isLocating,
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
