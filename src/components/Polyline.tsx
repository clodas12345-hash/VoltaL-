import { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';

interface PolylineProps {
  path: google.maps.LatLng[] | google.maps.LatLngLiteral[];
  options?: google.maps.PolylineOptions;
}

export function Polyline({ path, options }: PolylineProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    const PolylineCtor =
      mapsLib?.Polyline ||
      (typeof google !== 'undefined' ? google.maps?.Polyline : undefined);

    if (!map || !PolylineCtor) return;

    const validPath = Array.isArray(path)
      ? path.filter((pt: any) => {
          if (!pt) return false;
          const lat = typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat);
          const lng = typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng);
          return Number.isFinite(lat) && Number.isFinite(lng);
        })
      : [];

    if (validPath.length < 2) {
      if (polylineRef.current) {
        try {
          polylineRef.current.setMap(null);
        } catch {}
        polylineRef.current = null;
      }
      return;
    }

    try {
      if (!polylineRef.current) {
        polylineRef.current = new PolylineCtor({
          map,
          path: validPath,
          ...options,
        });
      } else {
        polylineRef.current.setPath(validPath);
        if (options) {
          polylineRef.current.setOptions(options);
        }
        polylineRef.current.setMap(map);
      }
    } catch (err) {
      console.warn('Polyline render error:', err);
    }

    return () => {
      if (polylineRef.current) {
        try {
          polylineRef.current.setMap(null);
        } catch {}
        polylineRef.current = null;
      }
    };
  }, [map, mapsLib, path, options]);

  return null;
}
