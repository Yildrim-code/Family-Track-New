import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { UPDATE_INTERVAL_MS } from '../lib/helpers';
import { updateActiveSharesLocation } from '../services/shareService';
import { uploadLocationSample } from '../services/familyService';
import type { GeoPermissionState } from '../types';

export interface OwnerCoords {
  latitude: number;
  longitude: number;
  accuracy: number;
  capturedAtMs: number;
}

interface UsePublicShareGpsOptions {
  user: User | null;
  activeShareTokens: string[];
  activeFamilyId: string;
  isOnline: boolean;
}

export function usePublicShareGps({
  user,
  activeShareTokens,
  activeFamilyId,
  isOnline,
}: UsePublicShareGpsOptions) {
  const [permission, setPermission] = useState<GeoPermissionState>('unknown');
  const [gpsAvailable] = useState<boolean>(
    () => typeof navigator !== 'undefined' && 'geolocation' in navigator
  );
  const [isLocating, setIsLocating] = useState(false);
  const [coords, setCoords] = useState<OwnerCoords | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);

  const tokensRef = useRef<string[]>(activeShareTokens);
  const lastUpdatedRef = useRef<number | null>(null);

  useEffect(() => {
    tokensRef.current = activeShareTokens;
  }, [activeShareTokens]);

  useEffect(() => {
    lastUpdatedRef.current = lastUpdatedMs;
  }, [lastUpdatedMs]);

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

  const requestPosition = useCallback((): Promise<OwnerCoords> => {
    return new Promise((resolve, reject) => {
      if (!gpsAvailable) {
        reject(new Error('Geolocation is not supported on this device/browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const sample: OwnerCoords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 0,
            capturedAtMs: pos.timestamp || Date.now(),
          };
          setPermission('granted');
          setCoords(sample);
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
          maximumAge: 20000,
        }
      );
    });
  }, [gpsAvailable]);

  const refreshLocation = useCallback(
    async (explicitTokens?: string[]): Promise<OwnerCoords | null> => {
      if (!user) return null;
      if (!isOnline) {
        setGeoError('You are offline. Location will refresh once internet returns.');
        return null;
      }
      setIsLocating(true);
      setGeoError(null);
      try {
        const sample = await requestPosition();
        const targets = explicitTokens ?? tokensRef.current;
        if (targets.length > 0) {
          await updateActiveSharesLocation({
            tokens: targets,
            ownerUid: user.uid,
            coords: {
              latitude: sample.latitude,
              longitude: sample.longitude,
              accuracy: sample.accuracy,
            },
            displayName: user.displayName || 'Owner',
          });
        }
        // Also keep existing family live location updated if the owner belongs to a family
        if (activeFamilyId) {
          uploadLocationSample({
            familyId: activeFamilyId,
            userId: user.uid,
            latitude: sample.latitude,
            longitude: sample.longitude,
            accuracy: sample.accuracy,
            recordHistory: true,
          }).catch(() => {});
        }
        setLastUpdatedMs(Date.now());
        return sample;
      } catch (err) {
        setGeoError(err instanceof Error ? err.message : 'Unable to refresh GPS location.');
        return null;
      } finally {
        setIsLocating(false);
      }
    },
    [user, isOnline, activeFamilyId, requestPosition]
  );

  // Foreground ~5-minute refresh while at least one sharing link is active
  useEffect(() => {
    if (!user || activeShareTokens.length === 0 || !gpsAvailable) return;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        refreshLocation().catch(() => {});
      }
    }, UPDATE_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        const last = lastUpdatedRef.current ?? 0;
        if (Date.now() - last >= UPDATE_INTERVAL_MS) {
          refreshLocation().catch(() => {});
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, activeShareTokens.length, gpsAvailable, refreshLocation]);

  return {
    permission,
    gpsAvailable,
    isLocating,
    coords,
    geoError,
    lastUpdatedMs,
    clearGeoError: () => setGeoError(null),
    requestPosition,
    refreshLocation,
  };
}
