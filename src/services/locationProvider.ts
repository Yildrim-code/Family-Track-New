export interface PositionSample {
  latitude: number;
  longitude: number;
  accuracy: number;
  capturedAtMs: number;
}

export interface LocationProviderError {
  code: 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'UNSUPPORTED' | 'UNKNOWN';
  message: string;
}

/**
 * Platform-agnostic GPS provider boundary.
 * Web uses HTML5 navigator.geolocation.watchPosition().
 * A future native Android app (e.g., Capacitor / Kotlin foreground service)
 * can implement this same interface for continuous background GPS tracking.
 */
export interface LocationProvider {
  readonly isSupported: boolean;
  readonly supportsBackgroundTracking: boolean;
  getCurrentPosition(): Promise<PositionSample>;
  watchPosition(
    onPosition: (sample: PositionSample) => void,
    onError: (error: LocationProviderError) => void
  ): () => void;
}

function mapGeoError(err: GeolocationPositionError): LocationProviderError {
  if (err.code === err.PERMISSION_DENIED) {
    return {
      code: 'PERMISSION_DENIED',
      message: 'Location permission denied. Please enable it in your browser settings.',
    };
  }
  if (err.code === err.POSITION_UNAVAILABLE) {
    return {
      code: 'POSITION_UNAVAILABLE',
      message: 'GPS signal is unavailable right now. Try moving near a window or outdoors.',
    };
  }
  if (err.code === err.TIMEOUT) {
    return {
      code: 'TIMEOUT',
      message: 'Timed out while getting your GPS position. Please try again.',
    };
  }
  return {
    code: 'UNKNOWN',
    message: err.message || 'Unable to get device location.',
  };
}

export const browserLocationProvider: LocationProvider = {
  isSupported: typeof navigator !== 'undefined' && 'geolocation' in navigator,
  supportsBackgroundTracking: false,

  getCurrentPosition(): Promise<PositionSample> {
    return new Promise((resolve, reject) => {
      if (!this.isSupported) {
        reject({
          code: 'UNSUPPORTED',
          message: 'Geolocation is not supported on this device/browser.',
        } satisfies LocationProviderError);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 0,
            capturedAtMs: pos.timestamp || Date.now(),
          });
        },
        (err) => reject(mapGeoError(err)),
        {
          enableHighAccuracy: true,
          timeout: 20000,
          maximumAge: 10000,
        }
      );
    });
  },

  watchPosition(onPosition, onError): () => void {
    if (!this.isSupported) {
      onError({
        code: 'UNSUPPORTED',
        message: 'Geolocation is not supported on this device/browser.',
      });
      return () => {};
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        onPosition({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? 0,
          capturedAtMs: pos.timestamp || Date.now(),
        });
      },
      (err) => onError(mapGeoError(err)),
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 10000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  },
};
