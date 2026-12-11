
import React, { useEffect, useState, useRef, useMemo } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin, InfoWindow, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { Polyline } from './Polyline';
import { motion, AnimatePresence } from 'motion/react';
import { ApiKeySplash } from './ApiKeySplash';
import { SavedPlace, MapPin as MapPinType, PlaceCategory, RadarConfig, SearchAnchor, getZoomForRadius } from '../types';
import { getPlacePhoto } from '../utils/photoUtils';
import { useCachedPhoto } from '../utils/photoCache';
import { Star, MapPin as PinIcon, Navigation, Bookmark, ExternalLink, X, Volume2, VolumeX, CornerUpLeft, CornerUpRight, ArrowUp, Compass, LocateFixed, Plus, Minus, Radio, RefreshCw, List, RotateCcw, RotateCw } from 'lucide-react';
import { getDefaultOpeningHoursForCategory } from '../utils/openingHours';
import {
  buildQuadrantSearchCenters,
  selectSpatiallyUniformPlaces,
  disperseMarkersWithControlledJitter,
} from '../utils/spatialDispersion';

export const DEFAULT_GOOGLE_MAPS_KEY = 'AIzaSyAIJinnkUYTK9D-JfUkvUci-c2vDOVaQDo';

export const getActiveGoogleMapsKey = (): string => {
  try {
    const saved = localStorage.getItem('user_custom_maps_api_key');
    if (saved && saved.trim().length > 10) return saved.trim();
  } catch (e) {}
  return (
    process.env.GOOGLE_MAPS_PLATFORM_KEY ||
    (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
    (globalThis as any).GOOGLE_MAPS_PLATFORM_KEY ||
    DEFAULT_GOOGLE_MAPS_KEY
  );
};

export const isGoogleMapsConfigured = (): boolean => {
  const k = getActiveGoogleMapsKey();
  return Boolean(k) && k !== 'YOUR_API_KEY';
};

interface MapComponentProps {
  savedPlaces: SavedPlace[];
  searchQuery: string;
  userLocation: { lat: number; lng: number; heading?: number | null } | null;
  mapHeading?: number;
  isTrackingLocation?: boolean;
  onLocateUser?: () => void;
  selectedCategoryFilter: PlaceCategory | 'Todos';
  onSelectPlaceToView: (placeData: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    rating?: number;
    userRatingsTotal?: number;
    phoneNumber?: string;
    website?: string;
    photoUrl?: string;
    placeId?: string;
    priceLevel?: string;
    openingHours?: string[];
    googleMapsUri?: string;
    description?: string;
  }) => void;
  activeSelectedPlace: SavedPlace | MapPinType | null;
  onClearActiveSelect: () => void;
  onMapClickToAdd: (latLng: { lat: number; lng: number; exactAddress?: string }) => void;
  searchResults: MapPinType[];
  onSearchResultsUpdate: (results: MapPinType[]) => void;
  isDemoMode: boolean;
  onEnableDemo: () => void;
  focusLocationTrigger?: { lat: number; lng: number; zoom?: number; timestamp: number } | null;
  pendingPin?: { lat: number; lng: number; exactAddress?: string } | null;
  onPendingPinDragEnd?: (latLng: { lat: number; lng: number }) => void;
  onPendingPinResolvedAddress?: (latLng: { lat: number; lng: number }, address: string) => void;
  searchAnchor?: SearchAnchor | null;
  onSearchAnchorDragEnd?: (latLng: { lat: number; lng: number }) => void;
  onSearchAnchorResolvedLabel?: (latLng: { lat: number; lng: number }, label: string) => void;
  onMapDragStart?: () => void;
  onMapDoubleClick?: () => void;
  onStreetViewChange?: (isActive: boolean) => void;
  navigationTarget?: { lat: number; lng: number } | null;
  onStopNavigation?: () => void;
  resetNorthTrigger?: number;
  onMapHeadingChange?: (heading: number) => void;
  onRecenter?: () => void;
  onZoomChange?: (zoom: number) => void;
  radarConfig?: RadarConfig;
  onOpenRadar?: () => void;
  searchRadiusMeters?: number;
  searchSubmitTrigger?: number;
  showToast?: (message: string) => void;
  isPinningMode?: boolean;
}

const CATEGORY_COLORS: Record<string, string> = {
  'Padaria': '#f59e0b',     // amber
  'Restaurante': '#ef4444', // red
  'Cafeteria': '#84cc16',   // lime
  'Supermercado': '#3b82f6', // blue
  'Farmácia': '#10b981',    // emerald
  'Shopping': '#8b5cf6',    // purple
  'Boate': '#ec4899',       // pink
  'Automotivo': '#2563eb',  // royal blue
  'Outros': '#64748b',      // slate
};

const FALLBACK_POLYLINE_OPTIONS: google.maps.PolylineOptions = {
  strokeColor: '#3b82f6',
  strokeOpacity: 0.8,
  strokeWeight: 6,
  zIndex: 100,
};

const supportsWebGL = (): boolean => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
};

const getManeuverIcon = (maneuver?: string, instructions?: string) => {
  const text = ((maneuver || '') + ' ' + (instructions || '')).toLowerCase();
  if (text.includes('left') || text.includes('esquerda')) {
    return <CornerUpLeft className="w-6 h-6 text-white" />;
  }
  if (text.includes('right') || text.includes('direita')) {
    return <CornerUpRight className="w-6 h-6 text-white" />;
  }
  if (text.includes('u-turn') || text.includes('retorno')) {
    return <CornerUpLeft className="w-6 h-6 text-white rotate-90" />;
  }
  return <ArrowUp className="w-6 h-6 text-white" />;
};

// Marker dispersion is handled by disperseMarkersWithControlledJitter in utils/spatialDispersion.ts

const getCategorySvgIcon = (category?: string, title?: string, isSaved?: boolean) => {
  if (isSaved) {
    return <path d="M17 9.5L18.8 13.2L23 13.8L20 16.7L20.7 20.8L17 18.8L13.3 20.8L14 16.7L11 13.8L15.2 13.2L17 9.5Z" fill="#ffffff" />;
  }

  const cat = (category || "").toLowerCase();
  const name = (title || "").toLowerCase();

  // Padaria / Bakery
  if (cat.includes("padaria") || name.includes("padaria") || name.includes("pao") || name.includes("confeitaria") || name.includes("panificadora")) {
    return (
      <g fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform="translate(8.5, 7.5) scale(0.72)">
        <path d="M2 12a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#ffffff" fillOpacity="0.25"/>
        <path d="M7 8l2 6M12 8l1 6M17 8l-1 6"/>
      </g>
    );
  }

  // Restaurante / Food
  if (cat.includes("restaurante") || name.includes("restaurante") || name.includes("bar ") || name.includes("grill") || name.includes("sushi") || name.includes("pizz")) {
    return (
      <g fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform="translate(8.5, 7.5) scale(0.72)">
        <path d="M18 2v6a3 3 0 0 1-3 3 3 3 0 0 1-3-3V2M15 2v18M6 2v8a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V2M8 12v8" />
      </g>
    );
  }

  // Cafeteria / Coffee
  if (cat.includes("cafe") || name.includes("cafe") || name.includes("espresso") || name.includes("starbucks")) {
    return (
      <g fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform="translate(8.5, 7.5) scale(0.72)">
        <path d="M18 8h1a4 4 0 0 1 0 8h-1M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8zM6 1v3M10 1v3M14 1v3" />
      </g>
    );
  }

  // Farmacia / Drogaria
  if (cat.includes("farmacia") || name.includes("farmacia") || name.includes("drogaria") || name.includes("saude") || name.includes("remedio")) {
    return (
      <g fill="#ffffff" transform="translate(10.5, 9.5) scale(0.55)">
        <path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7V2z" />
      </g>
    );
  }

  // Supermercado / Shopping
  if (cat.includes("mercado") || cat.includes("shopping") || name.includes("mercado") || name.includes("supermercado") || name.includes("shopping")) {
    return (
      <g fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform="translate(8.5, 7.5) scale(0.72)">
        <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0" />
      </g>
    );
  }

  // Automotivo / Oficina
  if (cat.includes("auto") || name.includes("auto") || name.includes("posto") || name.includes("mecanic") || name.includes("pneu")) {
    return (
      <g fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform="translate(8.5, 7.5) scale(0.72)">
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
        <circle cx="7" cy="17" r="2" />
        <circle cx="17" cy="17" r="2" />
      </g>
    );
  }

  // Default Pin Point icon
  return (
    <g fill="#ffffff" transform="translate(10.5, 9.5) scale(0.55)">
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
    </g>
  );
};

const ThinPin = ({ color, isSaved, title, photoUrl, coords, category }: { color?: string; isSaved?: boolean; title?: string; photoUrl?: string; coords?: { lat: number, lng: number }; category?: string }) => {
  const pinColor = isSaved ? '#f59e0b' : (color || '#2563eb');
  const rawPhoto = getPlacePhoto(title, photoUrl, coords);
  const { src: cachedPhoto } = useCachedPhoto(rawPhoto);
  const [imgError, setImgError] = useState(false);
  const displayPhoto = (!imgError && cachedPhoto) ? cachedPhoto : undefined;
  
  return (
    <div 
      className="relative group cursor-pointer transform hover:scale-125 active:scale-95 transition-transform origin-bottom flex flex-col items-center select-none" 
      style={{ filter: 'drop-shadow(0px 6px 12px rgba(0,0,0,0.42))' }}
    >
      {/* Crisp Hover / Tap Tooltip Badge with full name */}
      {title && (
        <div className="absolute -top-9 px-2.5 py-1 bg-slate-900/95 text-white rounded-lg text-xs font-bold shadow-xl border border-slate-700 whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 flex items-center gap-1.5 backdrop-blur-xs">
          {isSaved && <Star className="w-3 h-3 fill-amber-400 text-amber-400" />}
          <span>{title}</span>
        </div>
      )}

      <div className="relative flex flex-col items-center">
        {/* Needle Stem & Shadow Structure */}
        <div className="relative w-10 h-13 flex flex-col items-center">
          {/* Photo or Category Circle Head */}
          <div 
            className="w-10 h-10 rounded-full border-[2.5px] bg-white flex items-center justify-center overflow-hidden shadow-md relative z-10"
            style={{ borderColor: pinColor }}
          >
            {displayPhoto ? (
              <img 
                src={displayPhoto} 
                alt={title || ""} 
                className="w-full h-full object-cover rounded-full"
                onError={() => setImgError(true)}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div 
                className="w-full h-full flex items-center justify-center text-white"
                style={{ backgroundColor: pinColor }}
              >
                <svg width="22" height="22" viewBox="0 0 34 46" fill="none" className="w-5 h-5">
                  {getCategorySvgIcon(category, title, isSaved)}
                </svg>
              </div>
            )}
          </div>

          {/* Stem needle */}
          <div className="w-1 h-3 -mt-0.5 bg-gradient-to-b from-slate-300 via-slate-500 to-slate-700 rounded-b shadow-sm z-0" />
          {/* Ground Contact Shadow */}
          <div className="w-3.5 h-1 bg-black/40 rounded-full blur-[0.5px] -mt-0.5" />
        </div>

        {/* Saved Star Badge */}
        {isSaved && (
          <div className="absolute -top-1 -right-1 w-4.5 h-4.5 bg-amber-400 rounded-full border-1.5 border-white flex items-center justify-center shadow-md z-20">
            <Star className="w-2.5 h-2.5 fill-slate-900 text-slate-900" />
          </div>
        )}
      </div>
    </div>
  );
};

function InnerMapController({
  userLocation,
  searchQuery,
  searchResults,
  onSearchResultsUpdate,
  savedPlaces,
  selectedCategoryFilter,
  onSelectPlaceToView,
  activeSelectedPlace,
  onMapClickToAdd,
  onClearActiveSelect,
  focusLocationTrigger,
  pendingPin,
  onPendingPinDragEnd,
  onPendingPinResolvedAddress,
  searchAnchor = null,
  onSearchAnchorDragEnd,
  onSearchAnchorResolvedLabel,
  onMapDragStart,
  onMapDoubleClick,
  onStreetViewChange,
  mapHeading,
  isTrackingLocation,
  onLocateUser,
  navigationTarget,
  onStopNavigation,
  resetNorthTrigger,
  onMapHeadingChange,
  onRecenter,
  onZoomChange,
  radarConfig,
  onOpenRadar,
  searchRadiusMeters = 1500,
  searchSubmitTrigger = 0,
  showToast,
  isPinningMode = false,
}: MapComponentProps & {
  navigationTarget?: { lat: number; lng: number } | null;
  onStopNavigation?: () => void;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const [hoveredPin, setHoveredPin] = useState<string | null>(null);
  const [isStreetViewActive, setIsStreetViewActive] = useState(false);
  const [currentStreetName, setCurrentStreetName] = useState<string | null>(null);
  const [isFollowingUser, setIsFollowingUser] = useState<boolean>(true);
  const [isScanning, setIsScanning] = useState(false);

  useEffect(() => {
    if (radarConfig?.isActive) {
      setIsScanning(true);
    } else if (!isExecutingSearchRef.current) {
      setIsScanning(false);
    }
  }, [radarConfig?.isActive]);

  // Static map mode (no automatic rotation or auto-following)
  const radiusCircleRef = useRef<google.maps.Circle | null>(null);

  // Draw radius circle around searchAnchor (if pinned), Radar user location, or current GPS location
  useEffect(() => {
    const isRadar = Boolean(radarConfig?.isActive);
    const circleTarget = isRadar ? userLocation : (searchAnchor || userLocation);

    if (!map || !mapsLib || !circleTarget) {
      if (radiusCircleRef.current) {
        radiusCircleRef.current.setMap(null);
        radiusCircleRef.current = null;
      }
      return;
    }

    const center = { lat: circleTarget.lat, lng: circleTarget.lng };
    const circleRadius = isRadar ? (radarConfig?.radiusMeters || 1000) : searchRadiusMeters;
    const strokeColor = isRadar ? '#059669' : searchAnchor ? '#4f46e5' : '#2563EB';
    const fillColor = isRadar ? '#10b981' : searchAnchor ? '#6366f1' : '#3B82F6';
    const fillOpacity = isRadar ? 0.14 : searchAnchor ? 0.11 : 0.08;

    if (!radiusCircleRef.current) {
      radiusCircleRef.current = new mapsLib.Circle({
        strokeColor,
        strokeOpacity: 0.8,
        strokeWeight: isRadar ? 2.5 : searchAnchor ? 2 : 1.5,
        fillColor,
        fillOpacity,
        map: map,
        center: center,
        radius: circleRadius,
        clickable: false,
        zIndex: 1,
      });
    } else {
      radiusCircleRef.current.setCenter(center);
      radiusCircleRef.current.setRadius(circleRadius);
      radiusCircleRef.current.setOptions({
        strokeColor,
        fillColor,
        fillOpacity,
        strokeWeight: isRadar ? 2.5 : searchAnchor ? 2 : 1.5,
      });
      radiusCircleRef.current.setMap(map);
    }

    return () => {
      if (radiusCircleRef.current) {
        radiusCircleRef.current.setMap(null);
        radiusCircleRef.current = null;
      }
    };
  }, [map, mapsLib, userLocation?.lat, userLocation?.lng, searchAnchor?.lat, searchAnchor?.lng, radarConfig?.isActive, radarConfig?.radiusMeters, searchRadiusMeters]);

  // Adjust map viewport and zoom automatically whenever searchRadiusMeters is changed
  const prevSearchRadiusRef = useRef<number>(searchRadiusMeters);
  useEffect(() => {
    if (!map) return;
    if (prevSearchRadiusRef.current !== searchRadiusMeters) {
      prevSearchRadiusRef.current = searchRadiusMeters;

      const centerCoords = searchAnchor
        ? { lat: searchAnchor.lat, lng: searchAnchor.lng }
        : userLocation
          ? { lat: userLocation.lat, lng: userLocation.lng }
          : (map.getCenter() ? { lat: map.getCenter()!.lat(), lng: map.getCenter()!.lng() } : { lat: -23.5505, lng: -46.6333 });

      const targetZoom = getZoomForRadius(searchRadiusMeters || 1500);
      safePanTo(centerCoords);
      map.setZoom(targetZoom);
    }
  }, [searchRadiusMeters, map, userLocation, searchAnchor?.lat, searchAnchor?.lng]);

  // Reverse geocode pendingPin or searchAnchor when coordinates change without an address label
  useEffect(() => {
    if (!pendingPin || pendingPin.exactAddress || typeof google === 'undefined') return;
    let cancelled = false;
    (async () => {
      try {
        const geocodingLib = (await google.maps.importLibrary('geocoding')) as google.maps.GeocodingLibrary;
        const geocoder = new geocodingLib.Geocoder();
        const { results } = await geocoder.geocode({
          location: { lat: pendingPin.lat, lng: pendingPin.lng },
        });
        if (!cancelled && results && results[0]?.formatted_address) {
          onPendingPinResolvedAddress?.({ lat: pendingPin.lat, lng: pendingPin.lng }, results[0].formatted_address);
        }
      } catch {
        // Ignore reverse geocoding failures
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pendingPin?.lat, pendingPin?.lng, pendingPin?.exactAddress]);

  useEffect(() => {
    if (!searchAnchor || searchAnchor.label || typeof google === 'undefined') return;
    let cancelled = false;
    (async () => {
      try {
        const geocodingLib = (await google.maps.importLibrary('geocoding')) as google.maps.GeocodingLibrary;
        const geocoder = new geocodingLib.Geocoder();
        const { results } = await geocoder.geocode({
          location: { lat: searchAnchor.lat, lng: searchAnchor.lng },
        });
        if (!cancelled && results && results[0]?.formatted_address) {
          onSearchAnchorResolvedLabel?.({ lat: searchAnchor.lat, lng: searchAnchor.lng }, results[0].formatted_address);
        }
      } catch {
        // Ignore reverse geocoding failures
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchAnchor?.lat, searchAnchor?.lng, searchAnchor?.label]);

  // Keep following mode active when radar is on or tracking is requested (unless searching a pinned area)
  useEffect(() => {
    if (searchAnchor) {
      setIsFollowingUser(false);
    } else if (radarConfig?.isActive || isTrackingLocation) {
      setIsFollowingUser(true);
    }
  }, [radarConfig?.isActive, isTrackingLocation, searchAnchor?.lat, searchAnchor?.lng]);

  // Reset to following mode when navigation starts or stops
  const wasNavigatingRef = useRef(false);
  useEffect(() => {
    if (navigationTarget) {
      wasNavigatingRef.current = true;
      setIsFollowingUser(true);
    } else {
      if (wasNavigatingRef.current && map) {
        markProgrammaticCamera(400);
        try {
          if (typeof (map as any).moveCamera === 'function') {
            (map as any).moveCamera({ heading: 0, tilt: 0 });
          } else {
            if (typeof map.setHeading === 'function') map.setHeading(0);
            if (typeof map.setTilt === 'function') map.setTilt(0);
          }
          currentMapHeadingRef.current = 0;
          setCurrentMapHeading(0);
        } catch {}
      }
      wasNavigatingRef.current = false;
      if (!searchAnchor && isTrackingLocation && map) {
        setIsFollowingUser(true);
        markProgrammaticCamera(350);
        if (typeof map.setTilt === 'function') map.setTilt(0);
      }
    }
  }, [navigationTarget, map]);

  const handleRecenter = () => {
    setIsFollowingUser(true);
    if (onRecenter) onRecenter();
    if (!map) return;

    const targetTilt = 0;
    const navH = navigationTarget
      ? (userLocation && Number.isFinite(userLocation.heading as number)
          ? (((userLocation.heading as number) % 360) + 360) % 360
          : userLocation
            ? getRouteAheadBearing(userLocation, activeRouteRef.current?.path, navigationTarget)
            : (mapHeading ?? 0))
      : (userLocation?.heading ?? 0);

    // Center immediately in the exact middle of the viewport
    const currentPos = userLocation || (navigationTarget ? { lat: navigationTarget.lat, lng: navigationTarget.lng } : null);
    try {
      if (currentPos && Number.isFinite(currentPos.lat) && Number.isFinite(currentPos.lng)) {
        markProgrammaticCamera(400);
        if (navigationTarget && typeof (map as any).moveCamera === 'function') {
          const dist = getDistance(currentPos, navigationTarget);
          (map as any).moveCamera({
            center: { lat: currentPos.lat, lng: currentPos.lng },
            zoom: getNavigationZoomByDistance(dist),
            heading: navH,
            tilt: targetTilt,
          });
          currentMapHeadingRef.current = Math.round(navH);
          setCurrentMapHeading(Math.round(navH));
        } else {
          map.setCenter({ lat: currentPos.lat, lng: currentPos.lng });
          if (userLocation && navigationTarget) {
            const dist = getDistance(userLocation, navigationTarget);
            map.setZoom(getNavigationZoomByDistance(dist));
          } else {
            map.setZoom(17);
          }
          if (Number.isFinite(navH) && typeof map.setHeading === 'function') {
            map.setHeading(navH);
          }
          if (typeof map.setTilt === 'function') map.setTilt(targetTilt);
        }
      }
    } catch {}

    // Query live real-time GPS position from device hardware to ensure exact real coordinates
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const realLat = pos.coords.latitude;
          const realLng = pos.coords.longitude;
          if (!Number.isFinite(realLat) || !Number.isFinite(realLng)) return;

          try {
            markProgrammaticCamera(400);
            map.panTo({ lat: realLat, lng: realLng });
            if (navigationTarget) {
              const dist = getDistance({ lat: realLat, lng: realLng }, navigationTarget);
              map.setZoom(getNavigationZoomByDistance(dist));
            } else {
              map.setZoom(17);
            }
            if (pos.coords.heading && Number.isFinite(pos.coords.heading) && typeof map.setHeading === 'function') {
              map.setHeading(pos.coords.heading);
            }
            if (typeof map.setTilt === 'function') map.setTilt(targetTilt);
          } catch {}
        },
        (err) => console.warn('Could not query direct GPS in handleRecenter:', err),
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
      );
    }
  };

  interface ActiveNavStep {
    instructions: string;
    maneuver: string;
    endLat: number;
    endLng: number;
    distanceText: string;
    durationText: string;
  }

  interface ActiveNavRoute {
    path: Array<{ lat: number; lng: number }>;
    distanceText: string;
    durationText: string;
    durationSeconds: number;
    steps: ActiveNavStep[];
    isFallback?: boolean;
  }

  const routePolylinesRef = useRef<google.maps.Polyline[]>([]);
  const [activeRoute, setActiveRoute] = useState<ActiveNavRoute | null>(null);
  const activeRouteRef = useRef<ActiveNavRoute | null>(null);
  useEffect(() => {
    activeRouteRef.current = activeRoute;
  }, [activeRoute]);

  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [manualRecalcCount, setManualRecalcCount] = useState(0);
  const lastSpokenStepRef = useRef<number>(-1);
  const lastSpokenTimeRef = useRef<number>(0);
  const lastRecalcSpeechTimeRef = useRef<number>(0);
  const isRoutingInProgressRef = useRef(false);
  const lastRecalculateTimeRef = useRef<number>(0);

  const clearRoutePolylines = () => {
    routePolylinesRef.current.forEach((p) => {
      try {
        p.setMap(null);
      } catch {}
    });
    routePolylinesRef.current = [];
  };

  const toSafeText = (val: unknown, fallback = ''): string => {
    if (typeof val === 'string') return val;
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    if (val && typeof val === 'object' && 'text' in val && typeof (val as any).text === 'string') {
      return (val as any).text;
    }
    return fallback;
  };

  const toSafeCoord = (pt: any): { lat: number; lng: number } | null => {
    if (!pt) return null;
    const lat = typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat);
    const lng = typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  };

  const toFiniteNumber = (val: unknown, fallback: number): number => {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  };

  // Helper function to strip HTML from directions safely
  const stripHtml = (html: unknown): string => {
    const str = toSafeText(html, '');
    if (!str) return '';
    try {
      const tmp = document.createElement('DIV');
      tmp.innerHTML = str;
      return tmp.textContent || tmp.innerText || '';
    } catch {
      return str.replace(/<[^>]*>/g, '');
    }
  };

  // Shortest angular difference (0..180)
  const shortestAngleDiff = (a: number, b: number) =>
    Math.abs(((a - b + 540) % 360) - 180);

  // Compute compass bearing (0 = North, 90 = East, 180 = South, 270 = West)
  function getBearing(p1: { lat: number; lng: number }, p2: { lat: number; lng: number }): number {
    const φ1 = (p1.lat * Math.PI) / 180;
    const φ2 = (p2.lat * Math.PI) / 180;
    const Δλ = ((p2.lng - p1.lng) * Math.PI) / 180;
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    const brng = (Math.atan2(y, x) * 180) / Math.PI;
    return ((brng % 360) + 360) % 360;
  }

  // Compute forward travel bearing along active route path (~20m ahead) or toward destination
  function getRouteAheadBearing(
    user: { lat: number; lng: number },
    path: Array<{ lat: number; lng: number }> | undefined,
    dest: { lat: number; lng: number }
  ): number {
    if (path && path.length >= 2) {
      let closestIdx = 0;
      let minDist = Infinity;
      for (let i = 0; i < path.length; i++) {
        const d = getDistance(user, path[i]);
        if (d < minDist) {
          minDist = d;
          closestIdx = i;
        }
      }
      for (let i = closestIdx + 1; i < path.length; i++) {
        if (getDistance(user, path[i]) >= 20) {
          return getBearing(user, path[i]);
        }
      }
      const lastPt = path[path.length - 1];
      if (getDistance(user, lastPt) >= 3) {
        return getBearing(user, lastPt);
      }
    }
    return getBearing(user, dest);
  }

  // Helper for coordinates distance
  function getDistance(p1: { lat: number; lng: number }, p2: { lat: number; lng: number }) {
    const R = 6371e3;
    const φ1 = (p1.lat * Math.PI) / 180;
    const φ2 = (p2.lat * Math.PI) / 180;
    const Δφ = ((p2.lat - p1.lat) * Math.PI) / 180;
    const Δλ = ((p2.lng - p1.lng) * Math.PI) / 180;
    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  // Helper for perpendicular distance to route line segment (meters)
  function getDistanceToSegmentMeters(
    p: { lat: number; lng: number },
    a: { lat: number; lng: number },
    b: { lat: number; lng: number }
  ): number {
    const latMid = ((a.lat + b.lat + p.lat) / 3) * (Math.PI / 180);
    const mPerLat = 111132;
    const mPerLng = 111320 * Math.cos(latMid);

    const px = (p.lng - a.lng) * mPerLng;
    const py = (p.lat - a.lat) * mPerLat;
    const bx = (b.lng - a.lng) * mPerLng;
    const by = (b.lat - a.lat) * mPerLat;

    const segLenSq = bx * bx + by * by;
    if (segLenSq === 0) {
      return Math.hypot(px, py);
    }

    const t = Math.max(0, Math.min(1, (px * bx + py * by) / segLenSq));
    const projX = t * bx;
    const projY = t * by;

    return Math.hypot(px - projX, py - projY);
  }

  // Calculate true minimum perpendicular distance from user to route path segments
  function getMinDistanceToRoutePath(
    user: { lat: number; lng: number },
    path: Array<{ lat: number; lng: number }>
  ): number {
    if (!path || path.length === 0) return Infinity;
    if (path.length === 1) {
      return getDistance(user, path[0]);
    }

    let min = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const d = getDistanceToSegmentMeters(user, path[i], path[i + 1]);
      if (d < min) {
        min = d;
        if (min < 5) return min;
      }
    }
    return min;
  }

  // Dynamic zoom based on approach distance to destination (18, 19, 20)
  function getNavigationZoomByDistance(distanceMeters: number): number {
    if (distanceMeters <= 100) {
      return 20;
    } else if (distanceMeters <= 400) {
      return 19;
    } else {
      return 18;
    }
  }

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
    const now = Date.now();
    if (now - lastSpokenTimeRef.current < 2000) return;
    lastSpokenTimeRef.current = now;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors on restricted WebViews
    }
  };

  // Cleanup polylines on unmount
  useEffect(() => {
    return () => {
      clearRoutePolylines();
    };
  }, []);

  const lastRoutedTargetRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastManualRecalcCountRef = useRef<number>(0);

  // Compute route via modern Routes API (Route.computeRoutes) with safe fallback & zero legacy APIs
  useEffect(() => {
    if (!map) return;

    const validDest = toSafeCoord(navigationTarget);
    if (!validDest) {
      clearRoutePolylines();
      setActiveRoute(null);
      lastRoutedTargetRef.current = null;
      setIsRecalculating(false);
      isRoutingInProgressRef.current = false;
      return;
    }

    const validUserLoc = toSafeCoord(userLocation);
    const mapCenterObj = map.getCenter();
    const mapCenterCoords = mapCenterObj ? toSafeCoord(mapCenterObj) : null;
    const originCoords = validUserLoc || mapCenterCoords;

    if (!originCoords) {
      return;
    }

    const manualTriggered = manualRecalcCount !== lastManualRecalcCountRef.current;
    lastManualRecalcCountRef.current = manualRecalcCount;

    const targetChanged =
      !lastRoutedTargetRef.current ||
      lastRoutedTargetRef.current.lat !== validDest.lat ||
      lastRoutedTargetRef.current.lng !== validDest.lng;

    // Off-route detection with realistic mobile GPS threshold (45m)
    let isOffRoute = false;
    const currentRoute = activeRouteRef.current;
    if (validUserLoc && currentRoute && !currentRoute.isFallback && currentRoute.path.length > 1) {
      const minSegmentDistance = getMinDistanceToRoutePath(validUserLoc, currentRoute.path);
      if (minSegmentDistance > 45) {
        isOffRoute = true;
      }
    }

    // Recompute if we previously drew a fallback using mapCenter and real GPS just arrived
    const upgradedFromMissingGps = Boolean(validUserLoc && currentRoute?.isFallback && targetChanged === false && manualTriggered === false && (Date.now() - lastRecalculateTimeRef.current > 4000));

    if (!targetChanged && !isOffRoute && !manualTriggered && !upgradedFromMissingGps && currentRoute) {
      return;
    }

    const now = Date.now();
    if (!targetChanged && isRoutingInProgressRef.current && now - lastRecalculateTimeRef.current < 8000) {
      return;
    }
    if (!targetChanged && !manualTriggered && !upgradedFromMissingGps && now - lastRecalculateTimeRef.current < 10000) {
      return;
    }

    let cancelled = false;
    lastRecalculateTimeRef.current = now;
    isRoutingInProgressRef.current = true;
    lastRoutedTargetRef.current = { lat: validDest.lat, lng: validDest.lng };

    if (isOffRoute || manualTriggered) {
      setIsRecalculating(true);
      if (voiceEnabled && now - lastRecalcSpeechTimeRef.current > 12000) {
        lastRecalcSpeechTimeRef.current = now;
        speakText('Recalculando rota.');
      }
    }

    const computeModernRoute = async () => {
      try {
        const activeRoutesLib =
          routesLib ||
          ((await google.maps.importLibrary('routes')) as google.maps.RoutesLibrary);

        if (cancelled) return;

        if (!activeRoutesLib?.Route?.computeRoutes) {
          throw new Error('Route.computeRoutes unavailable');
        }

        let response: { routes?: google.maps.routes.Route[] } | null = null;
        try {
          response = await activeRoutesLib.Route.computeRoutes({
            origin: originCoords,
            destination: validDest,
            travelMode: 'DRIVING',
            language: 'pt-BR',
            region: 'br',
            fields: ['path', 'distanceMeters', 'durationMillis', 'localizedValues', 'legs'],
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          });
        } catch (primaryErr) {
          console.warn('Primary Route.computeRoutes failed, retrying minimal fields:', primaryErr);
          response = await activeRoutesLib.Route.computeRoutes({
            origin: originCoords,
            destination: validDest,
            travelMode: 'DRIVING',
            fields: ['path', 'distanceMeters', 'durationMillis', 'legs'],
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          });
        }

        if (cancelled) return;

        const routes = response?.routes;
        if (!routes || routes.length === 0) {
          throw new Error('No routes returned');
        }

        const route = routes[0];
        const leg = route.legs?.[0];
        const rawPath: any[] = (route.path && route.path.length > 0 ? route.path : leg?.path) || [];
        const path = rawPath
          .map((pt: any) => toSafeCoord(pt))
          .filter((pt): pt is { lat: number; lng: number } => pt !== null);

        clearRoutePolylines();

        let drawnPolylines: google.maps.Polyline[] = [];
        try {
          if (typeof route.createPolylines === 'function') {
            drawnPolylines = route.createPolylines() || [];
            drawnPolylines.forEach((polyline) => {
              polyline.setOptions({
                strokeColor: '#1d4ed8',
                strokeWeight: 9,
                strokeOpacity: 0.9,
                zIndex: 50,
              });
              polyline.setMap(map);
            });
          }
        } catch (polyErr) {
          console.warn('route.createPolylines fallback to manual Polyline:', polyErr);
          drawnPolylines = [];
        }

        if (drawnPolylines.length === 0 && path.length > 1) {
          const PolylineCtor =
            mapsLib?.Polyline ||
            (typeof google !== 'undefined' ? google.maps?.Polyline : undefined);
          if (PolylineCtor) {
            const manualPolyline = new PolylineCtor({
              path,
              strokeColor: '#1d4ed8',
              strokeWeight: 9,
              strokeOpacity: 0.9,
              zIndex: 50,
              map,
            });
            drawnPolylines = [manualPolyline];
          }
        }

        routePolylinesRef.current = drawnPolylines;

        const steps: ActiveNavStep[] = (leg?.steps || []).map((s: any) => {
          const endCoord = toSafeCoord(s.endLocation) || validDest;
          const stepMeters = toFiniteNumber(s.distanceMeters, 0);
          const stepDurMillis = toFiniteNumber(s.staticDurationMillis, 0);
          return {
            instructions: toSafeText(s.instructions, 'Siga em frente'),
            maneuver: toSafeText(s.maneuver, ''),
            endLat: endCoord.lat,
            endLng: endCoord.lng,
            distanceText:
              toSafeText(s.localizedValues?.distance) ||
              (stepMeters > 0
                ? stepMeters < 1000
                  ? `${Math.round(stepMeters)} m`
                  : `${(stepMeters / 1000).toFixed(1)} km`
                : ''),
            durationText:
              toSafeText(s.localizedValues?.staticDuration) ||
              (stepDurMillis > 0 ? `${Math.max(1, Math.round(stepDurMillis / 60000))} min` : ''),
          };
        });

        const totalMeters = toFiniteNumber(
          route.distanceMeters ?? leg?.distanceMeters,
          getDistance(originCoords, validDest)
        );
        const durationMillis = toFiniteNumber(route.durationMillis ?? leg?.durationMillis, 0);
        const durationSeconds =
          durationMillis > 0
            ? Math.max(30, Math.round(durationMillis / 1000))
            : Math.max(60, Math.round(totalMeters / 8.33));

        const distanceText =
          toSafeText(route.localizedValues?.distance) ||
          toSafeText(leg?.localizedValues?.distance) ||
          (totalMeters < 1000 ? `${Math.round(totalMeters)} m` : `${(totalMeters / 1000).toFixed(1)} km`);

        const durationText =
          toSafeText(route.localizedValues?.duration) ||
          toSafeText(leg?.localizedValues?.duration) ||
          `${Math.max(1, Math.round(durationSeconds / 60))} min`;

        const safePath = path.length > 1 ? path : [originCoords, validDest];

        setActiveRoute({
          path: safePath,
          distanceText,
          durationText,
          durationSeconds,
          steps:
            steps.length > 0
              ? steps
              : [
                  {
                    instructions: 'Siga em direção ao destino',
                    maneuver: '',
                    endLat: validDest.lat,
                    endLng: validDest.lng,
                    distanceText,
                    durationText,
                  },
                ],
          isFallback: drawnPolylines.length === 0,
        });
        setCurrentStepIndex(0);
        lastSpokenStepRef.current = -1;
      } catch (e) {
        if (cancelled) return;
        console.warn('Routes API computeRoutes failed, drawing safe direct-line fallback:', e);

        clearRoutePolylines();
        const directMeters = toFiniteNumber(getDistance(originCoords, validDest), 100);
        const distText =
          directMeters < 1000 ? `${Math.round(directMeters)} m` : `${(directMeters / 1000).toFixed(1)} km`;
        const estSeconds = Math.max(60, Math.round(directMeters / 8.33));
        const durText = `${Math.max(1, Math.round(estSeconds / 60))} min`;

        // Draw safe direct-line route via Google Maps Polyline without legacy DirectionsService
        setActiveRoute({
          path: [originCoords, validDest],
          distanceText: distText,
          durationText: durText,
          durationSeconds: estSeconds,
          steps: [
            {
              instructions: 'Siga em direção ao destino marcado no mapa',
              maneuver: '',
              endLat: validDest.lat,
              endLng: validDest.lng,
              distanceText: distText,
              durationText: durText,
            },
          ],
          isFallback: true,
        });
        setCurrentStepIndex(0);
        if (targetChanged || manualTriggered) {
          showToast?.('Rota direta exibida. Verifique a conexão ou a Routes API para rotas pelas ruas.');
        }
      } finally {
        if (!cancelled) {
          setIsRecalculating(false);
          isRoutingInProgressRef.current = false;
        }
      }
    };

    computeModernRoute();

    return () => {
      cancelled = true;
      isRoutingInProgressRef.current = false;
    };
  }, [navigationTarget?.lat, navigationTarget?.lng, routesLib, mapsLib, map, userLocation?.lat, userLocation?.lng, voiceEnabled, manualRecalcCount]);

  // Handle Pro Turn-by-Turn logic
  useEffect(() => {
    if (!activeRoute || !userLocation || !navigationTarget) return;

    const steps = activeRoute.steps;
    if (!steps || steps.length === 0) return;
    const safeIdx = Math.min(currentStepIndex, steps.length - 1);
    const currentStep = steps[safeIdx];
    if (!currentStep || !Number.isFinite(currentStep.endLat) || !Number.isFinite(currentStep.endLng)) return;

    const stepEnd = { lat: currentStep.endLat, lng: currentStep.endLng };
    const distToStepEnd = getDistance(userLocation, stepEnd);

    if (voiceEnabled) {
      const stepText = stripHtml(currentStep.instructions);
      if (stepText && lastSpokenStepRef.current !== safeIdx) {
        lastSpokenStepRef.current = safeIdx;
        speakText(stepText);
      } else if (stepText && distToStepEnd < 150 && distToStepEnd > 110 && !lastSpokenProximityRef.current) {
        lastSpokenProximityRef.current = true;
        speakText(`Em 150 metros, ${stepText}`);
      }
    }

    if (distToStepEnd < 25 && safeIdx < steps.length - 1) {
      setCurrentStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
      lastSpokenProximityRef.current = false;
    }
  }, [userLocation?.lat, userLocation?.lng, activeRoute, currentStepIndex, voiceEnabled, navigationTarget]);

  const [lastSpokenProximityRef, setLastSpokenProximityRef] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if (!map) return;
    const sv = map.getStreetView();
    if (!sv) return;
    
    const listener = sv.addListener('visible_changed', () => {
      const isVisible = sv.getVisible();
      setIsStreetViewActive(isVisible);
      if (onStreetViewChange) {
        onStreetViewChange(isVisible);
      }
    });

    return () => {
      google.maps.event.removeListener(listener);
    };
  }, [map]);

  useEffect(() => {
    if (!map || !onZoomChange) return;
    const listener = map.addListener('zoom_changed', () => {
      const z = map.getZoom();
      if (z !== undefined) {
        onZoomChange(z);
      }
    });
    return () => {
      google.maps.event.removeListener(listener);
    };
  }, [map, onZoomChange]);

  const isProgrammaticPanRef = useRef(false);
  const programmaticTimerRef = useRef<number | null>(null);

  const markProgrammaticCamera = (durationMs = 350) => {
    isProgrammaticPanRef.current = true;
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current);
    }
    programmaticTimerRef.current = window.setTimeout(() => {
      isProgrammaticPanRef.current = false;
      programmaticTimerRef.current = null;
    }, durationMs);
  };

  const getOffsetLatLng = (latLng: { lat: number; lng: number }, targetZoom: number) => {
    if (!map) return latLng;
    try {
      const projection = map.getProjection();
      if (projection) {
        const point = projection.fromLatLngToPoint(new google.maps.LatLng(latLng.lat, latLng.lng));
        if (point) {
          const scale = Math.pow(2, targetZoom);
          const mapDiv = map.getDiv();
          const height = mapDiv ? mapDiv.clientHeight : 800;
          const pixelOffsetDown = height * (1 / 6);
          const worldPoint = new google.maps.Point(point.x, point.y - pixelOffsetDown / scale);
          const shiftedLatLng = projection.fromPointToLatLng(worldPoint);
          if (shiftedLatLng) {
            return { lat: shiftedLatLng.lat(), lng: shiftedLatLng.lng() };
          }
        }
      }
    } catch {
      // Fallback to exact coordinates
    }
    return latLng;
  };

  const safePanTo = (latLng: { lat: number; lng: number }, withOffset = false) => {
    if (!map) return;
    markProgrammaticCamera(350);
    if (withOffset) {
      const zoom = map.getZoom() || 19;
      map.panTo(getOffsetLatLng(latLng, zoom));
    } else {
      map.panTo(latLng);
    }
  };

  // Native map listeners for user drag start
  useEffect(() => {
    if (!map) return;
    const handleDragStart = () => {
      if (isProgrammaticPanRef.current) return;
      setIsFollowingUser(false);
      if (onMapDragStart) {
        onMapDragStart();
      }
    };

    const dragStartListener = map.addListener('dragstart', handleDragStart);

    return () => {
      google.maps.event.removeListener(dragStartListener);
    };
  }, [map, onMapDragStart]);

  // Current map heading state
  const [currentMapHeading, setCurrentMapHeading] = useState(0);
  const currentMapHeadingRef = useRef(0);

  useEffect(() => {
    if (!map) return;
    const headingListener = map.addListener('heading_changed', () => {
      const rawH = map.getHeading() || 0;
      const h = ((Math.round(rawH) % 360) + 360) % 360;
      if (shortestAngleDiff(h, currentMapHeadingRef.current) >= 2) {
        currentMapHeadingRef.current = h;
        setCurrentMapHeading(h);
        // Only notify parent when user manually rotates map (avoid camera feedback loop)
        if (!isProgrammaticPanRef.current && onMapHeadingChange) {
          onMapHeadingChange(h);
        }
      }
    });
    return () => {
      google.maps.event.removeListener(headingListener);
    };
  }, [map, onMapHeadingChange]);

  // Align / reset map to North (pointing straight UP: 0° heading, 0° tilt)
  const resetToNorth = () => {
    if (!map) return;
    markProgrammaticCamera(400);
    try {
      if (typeof (map as any).moveCamera === 'function') {
        (map as any).moveCamera({ heading: 0, tilt: 0 });
      } else {
        if (typeof map.setHeading === 'function') map.setHeading(0);
        if (typeof map.setTilt === 'function') map.setTilt(0);
      }
    } catch (e) {
      console.error('Error resetting north:', e);
    }
    currentMapHeadingRef.current = 0;
    setCurrentMapHeading(0);
    if (onMapHeadingChange) onMapHeadingChange(0);
  };

  // Respond to resetNorthTrigger from Header or external trigger
  useEffect(() => {
    if (!map || !resetNorthTrigger) return;
    resetToNorth();
  }, [resetNorthTrigger, map]);

  // When a place is clicked/selected in the list, search or map, pan the map and zoom in closely to the establishment
  const lastSelectedPlaceIdRef = useRef<string | null>(null);
  const wasViewingPlaceRef = useRef(false);
  useEffect(() => {
    if (!activeSelectedPlace) {
      lastSelectedPlaceIdRef.current = null;
      if (wasViewingPlaceRef.current) {
        wasViewingPlaceRef.current = false;
        if (!searchAnchor && (isTrackingLocation || navigationTarget)) {
          setIsFollowingUser(true);
          lastCameraPosRef.current = null;
        }
      }
      return;
    }

    wasViewingPlaceRef.current = true;
    if (!map) return;
    const placeId = (activeSelectedPlace as any).id || (activeSelectedPlace as any).placeId || `${activeSelectedPlace.lat}_${activeSelectedPlace.lng}`;
    if (lastSelectedPlaceIdRef.current === placeId) return;
    lastSelectedPlaceIdRef.current = placeId;

    setIsFollowingUser(false);
    safePanTo({ lat: activeSelectedPlace.lat, lng: activeSelectedPlace.lng });
    map.setZoom(17);
  }, [activeSelectedPlace, map, searchAnchor, isTrackingLocation, navigationTarget]);

  // Handle programmatic focus (like search selection or manual locate button)
  useEffect(() => {
    if (!map || !focusLocationTrigger) return;
    safePanTo({ lat: focusLocationTrigger.lat, lng: focusLocationTrigger.lng });
    if (focusLocationTrigger.zoom !== undefined) {
      map.setZoom(focusLocationTrigger.zoom);
    }
  }, [focusLocationTrigger, map]);

  // Throttled atomic camera following keeping user position always centered in the middle of the page
  const lastAppliedHeadingRef = useRef<number>(-999);
  const lastCameraUpdateTimeRef = useRef<number>(0);
  const lastCameraPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastCameraZoomRef = useRef<number | null>(null);
  const lastCameraTiltRef = useRef<number | null>(null);
  const followTrailingTimerRef = useRef<number | null>(null);

  // Effective forward heading for the vehicle during navigation:
  // Prioritizes GPS travel direction, then active route bearing ahead, then compass fallback
  const effectiveNavigationHeading = useMemo<number | null>(() => {
    if (!navigationTarget) return null;
    if (
      userLocation?.heading !== undefined &&
      userLocation?.heading !== null &&
      Number.isFinite(userLocation.heading)
    ) {
      return ((Math.round(userLocation.heading) % 360) + 360) % 360;
    }
    if (
      userLocation &&
      Number.isFinite(userLocation.lat) &&
      Number.isFinite(userLocation.lng)
    ) {
      return Math.round(getRouteAheadBearing(userLocation, activeRoute?.path, navigationTarget)) % 360;
    }
    if (mapHeading !== undefined && mapHeading !== null && Number.isFinite(mapHeading)) {
      return ((Math.round(mapHeading) % 360) + 360) % 360;
    }
    return 0;
  }, [
    navigationTarget?.lat,
    navigationTarget?.lng,
    userLocation?.lat,
    userLocation?.lng,
    userLocation?.heading,
    activeRoute,
    mapHeading,
  ]);

  useEffect(() => {
    if (isFollowingUser) {
      // Force immediate re-centering when following mode turns back on
      lastCameraPosRef.current = null;
    }
  }, [isFollowingUser]);

  useEffect(() => {
    if (navigationTarget) {
      // Force immediate heading-up alignment when navigation starts or route updates
      lastAppliedHeadingRef.current = -999;
      lastCameraPosRef.current = null;
    }
  }, [navigationTarget?.lat, navigationTarget?.lng, activeRoute]);

  useEffect(() => {
    if (!map || !userLocation || !isFollowingUser) return;
    if (searchAnchor || activeSelectedPlace) return;

    const applyCenterCamera = () => {
      const now = Date.now();
      const rawHeading = navigationTarget
        ? effectiveNavigationHeading
        : (mapHeading ?? userLocation.heading);
      const normalizedHeading =
        rawHeading !== undefined && rawHeading !== null && !isNaN(rawHeading)
          ? ((Math.round(rawHeading) % 360) + 360) % 360
          : null;

      const posMovedMeters = lastCameraPosRef.current
        ? getDistance(lastCameraPosRef.current, userLocation)
        : Infinity;

      const targetZoom = navigationTarget
        ? getNavigationZoomByDistance(getDistance(userLocation, navigationTarget))
        : undefined;
      // Keep tilt at 0 to prevent WebGL GPU context loss / white screen on Android WebView
      const targetTilt = 0;

      const headingChanged =
        normalizedHeading !== null &&
        (lastAppliedHeadingRef.current === -999 ||
          shortestAngleDiff(normalizedHeading, lastAppliedHeadingRef.current) >= 2);
      const zoomChanged = targetZoom !== undefined && lastCameraZoomRef.current !== targetZoom;
      const tiltChanged = lastCameraTiltRef.current !== targetTilt;

      if (posMovedMeters < 1 && !headingChanged && !zoomChanged && !tiltChanged) {
        return;
      }

      lastCameraUpdateTimeRef.current = now;
      lastCameraPosRef.current = { lat: userLocation.lat, lng: userLocation.lng };
      if (normalizedHeading !== null) lastAppliedHeadingRef.current = normalizedHeading;
      if (targetZoom !== undefined) lastCameraZoomRef.current = targetZoom;
      lastCameraTiltRef.current = targetTilt;

      markProgrammaticCamera(350);

      // Keep user's exact position centered in the middle of the page
      const centerToApply = { lat: userLocation.lat, lng: userLocation.lng };
      if (!Number.isFinite(centerToApply.lat) || !Number.isFinite(centerToApply.lng)) return;

      try {
        if (typeof (map as any).moveCamera === 'function') {
          const cameraOptions: google.maps.CameraOptions = { center: centerToApply };
          if (targetZoom !== undefined) cameraOptions.zoom = targetZoom;
          if (tiltChanged) cameraOptions.tilt = targetTilt;
          if (normalizedHeading !== null && (navigationTarget || headingChanged)) {
            cameraOptions.heading = normalizedHeading;
          }
          (map as any).moveCamera(cameraOptions);
        } else {
          map.panTo(centerToApply);
          if (zoomChanged && targetZoom !== undefined) map.setZoom(targetZoom);
          if (tiltChanged && typeof map.setTilt === 'function') map.setTilt(targetTilt);
          if (headingChanged && normalizedHeading !== null && typeof map.setHeading === 'function') {
            map.setHeading(normalizedHeading);
          }
        }
        if (normalizedHeading !== null && (navigationTarget || headingChanged)) {
          currentMapHeadingRef.current = normalizedHeading;
          setCurrentMapHeading(normalizedHeading);
        }
      } catch (camErr) {
        try {
          map.setCenter(centerToApply);
        } catch {}
      }
    };

    const now = Date.now();
    const minInterval = navigationTarget ? 250 : 400;
    const elapsed = now - lastCameraUpdateTimeRef.current;

    if (followTrailingTimerRef.current !== null) {
      window.clearTimeout(followTrailingTimerRef.current);
      followTrailingTimerRef.current = null;
    }

    if (elapsed >= minInterval || lastCameraPosRef.current === null || lastAppliedHeadingRef.current === -999) {
      applyCenterCamera();
    } else {
      followTrailingTimerRef.current = window.setTimeout(() => {
        followTrailingTimerRef.current = null;
        applyCenterCamera();
      }, minInterval - elapsed);
    }

    return () => {
      if (followTrailingTimerRef.current !== null) {
        window.clearTimeout(followTrailingTimerRef.current);
        followTrailingTimerRef.current = null;
      }
    };
  }, [userLocation?.lat, userLocation?.lng, userLocation?.heading, mapHeading, effectiveNavigationHeading, map, navigationTarget, isFollowingUser, searchAnchor?.lat, searchAnchor?.lng, activeSelectedPlace]);

  // Keep user position centered in the middle of the page when the viewport resizes
  useEffect(() => {
    if (!map || !userLocation || !isFollowingUser || searchAnchor || activeSelectedPlace) return;
    const handleViewportResize = () => {
      markProgrammaticCamera(300);
      map.setCenter({ lat: userLocation.lat, lng: userLocation.lng });
    };
    window.addEventListener('resize', handleViewportResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleViewportResize);
    };
  }, [map, userLocation?.lat, userLocation?.lng, isFollowingUser, searchAnchor?.lat, searchAnchor?.lng, activeSelectedPlace]);

  // Throttled reverse geocode (skipped while navigating to avoid API/render overhead)
  const lastGeocodedLocRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastGeocodeTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!userLocation || navigationTarget || typeof google === 'undefined') return;

    const now = Date.now();
    if (now - lastGeocodeTimeRef.current < 20000) return;
    if (lastGeocodedLocRef.current && getDistance(lastGeocodedLocRef.current, userLocation) < 50) {
      return;
    }

    lastGeocodeTimeRef.current = now;
    lastGeocodedLocRef.current = { lat: userLocation.lat, lng: userLocation.lng };

    let cancelled = false;
    (async () => {
      try {
        const geocodingLib = (await google.maps.importLibrary('geocoding')) as google.maps.GeocodingLibrary;
        const geocoder = new geocodingLib.Geocoder();
        const { results } = await geocoder.geocode({
          location: { lat: userLocation.lat, lng: userLocation.lng },
        });
        if (!cancelled && results && results[0]) {
          setCurrentStreetName(results[0].formatted_address);
        }
      } catch {
        // Ignore reverse geocoding failures
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userLocation?.lat, userLocation?.lng, navigationTarget]);

  // Stable user location ref to prevent continuous GPS updates from re-triggering search
  const userLocationRef = useRef(userLocation);
  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);

  // Execute text & address search using Places API (New) with AutocompleteSuggestion and Geocoding fallback
  const lastExecutedSearchRef = useRef<string>('');
  const isExecutingSearchRef = useRef<boolean>(false);

  useEffect(() => {
    if (!placesLib || !placesLib.Place || !map) return;

    if (!searchQuery || !searchQuery.trim()) {
      onSearchResultsUpdate([]);
      lastExecutedSearchRef.current = '';
      isExecutingSearchRef.current = false;
      return;
    }

    const trimmedQuery = searchQuery.trim();
    const anchorKey = searchAnchor
      ? `${searchAnchor.lat.toFixed(5)}_${searchAnchor.lng.toFixed(5)}`
      : 'gps';
    const searchKey = `${trimmedQuery.toLowerCase()}_${searchRadiusMeters}_${anchorKey}_${searchSubmitTrigger}`;
    if (lastExecutedSearchRef.current === searchKey) {
      return;
    }
    lastExecutedSearchRef.current = searchKey;

    let cancelled = false;
    isExecutingSearchRef.current = true;
    setIsScanning(true);

    const radius = searchRadiusMeters || 1500;
    const maxRadiusLimit = Math.max(radius * 1.5, 3000);
    const mapCenter = map.getCenter();
    const mapCenterCoords = mapCenter ? { lat: mapCenter.lat(), lng: mapCenter.lng() } : null;
    const userCoords = userLocationRef.current
      ? { lat: userLocationRef.current.lat, lng: userLocationRef.current.lng }
      : null;

    // Anchor search around pinned searchAnchor if set, otherwise current user coordinate unless intentionally panned far away
    const centerCoords = searchAnchor
      ? { lat: searchAnchor.lat, lng: searchAnchor.lng }
      : userCoords
        ? (mapCenterCoords && getDistance(userCoords, mapCenterCoords) > maxRadiusLimit * 2
            ? mapCenterCoords
            : userCoords)
        : (mapCenterCoords ?? { lat: -23.5505, lng: -46.6333 });

    const normalizedQuery = trimmedQuery.toLowerCase();

    const isAddressQuery =
      /\b(rua|r\.|av|av\.|avenida|alameda|al\.|travessa|tv\.|estrada|est\.|rodovia|rod\.|pra[cç]a|largo|viaduto|viela|beco|cep|marginal|quadra|loteamento)\b/i.test(normalizedQuery) ||
      /\d{5}-?\d{3}/.test(normalizedQuery) ||
      /,\s*\d+/.test(normalizedQuery) ||
      (/\s+\d{1,5}(?:\s|$|,|-)/.test(normalizedQuery) && !/\b24h\b/i.test(normalizedQuery)) ||
      normalizedQuery.includes(',');

    const isGenericCategoryQuery = [
      'supermercado', 'mercado', 'posto', 'gasolina', 'bar', 'boteco',
      'restaurante', 'padaria', 'cafeteria', 'cafe', 'café', 'farmacia',
      'farmácia', 'shopping', 'boate', 'balada', 'oficina', 'hotel', 'parque',
      'hospital', 'academia', 'estacionamento', 'pet shop'
    ].includes(normalizedQuery);

    let queryText = trimmedQuery;
    if (
      normalizedQuery.includes('constru') ||
      normalizedQuery.includes('material de') ||
      normalizedQuery.includes('ferragem') ||
      normalizedQuery.includes('madeira') ||
      normalizedQuery.includes('tinta') ||
      normalizedQuery.includes('gesso') ||
      normalizedQuery.includes('cimento') ||
      normalizedQuery.includes('tijolo') ||
      normalizedQuery.includes('encanamento') ||
      normalizedQuery.includes('reforma') ||
      normalizedQuery.includes('obra') ||
      normalizedQuery.includes('hidraul') ||
      normalizedQuery.includes('eletric')
    ) {
      queryText = 'material de construção depósito ferragens madeireira tintas ferramentas hidraulica eletrica';
    } else if (normalizedQuery === 'boate' || normalizedQuery === 'boates') {
      queryText = 'boate balada casa noturna nightclub danceteria';
    } else if (normalizedQuery === 'balada' || normalizedQuery === 'baladas') {
      queryText = 'balada boate casa noturna nightclub';
    }

    const mapPlaceToPin = (p: any, idx: number): MapPinType => {
      let photoUrl: string | undefined = undefined;
      try {
        if (p.photos && p.photos.length > 0) {
          const ph = p.photos[0] as any;
          if (typeof ph.getURI === 'function') {
            photoUrl = ph.getURI({ maxWidth: 600, maxHeight: 400 });
          } else if (typeof ph.getUrl === 'function') {
            photoUrl = ph.getUrl({ maxWidth: 600, maxHeight: 400 });
          }
        }
      } catch (e) {
        console.error('Error fetching photo URI', e);
      }

      let priceEst = 'R$ 30 - R$ 60 por pessoa';
      if (p.priceLevel) {
        const pl = String(p.priceLevel).toUpperCase();
        if (pl.includes('INEXPENSIVE') || pl === '1') priceEst = 'R$ 15 - R$ 30 por pessoa';
        else if (pl.includes('MODERATE') || pl === '2') priceEst = 'R$ 40 - R$ 80 por pessoa';
        else if (pl.includes('EXPENSIVE') || pl === '3' || pl === '4') priceEst = 'R$ 90 - R$ 200+ por pessoa';
      }

      const rawDisplayName = p.displayName?.text || p.displayName || p.name || '';
      const nameStr = String(rawDisplayName || p.formattedAddress || trimmedQuery || 'Local sem nome');
      const nameLower = nameStr.toLowerCase();
      const lat = typeof p.location?.lat === 'function' ? p.location.lat() : (p.location?.lat || 0);
      const lng = typeof p.location?.lng === 'function' ? p.location.lng() : (p.location?.lng || 0);

      photoUrl = getPlacePhoto(nameStr, photoUrl, { lat, lng });
      const types: string[] = p.types || [];

      let placeCategory: PlaceCategory = 'Outros';
      if (
        nameLower.includes('car') ||
        nameLower.includes('auto') ||
        nameLower.includes('oficina') ||
        nameLower.includes('veículo') ||
        nameLower.includes('veiculo') ||
        nameLower.includes('mecânica') ||
        nameLower.includes('mecanica') ||
        nameLower.includes('estética automotiva') ||
        nameLower.includes('estetica automotiva') ||
        nameLower.includes('lava rápido') ||
        nameLower.includes('lava rapido') ||
        nameLower.includes('concessionária') ||
        nameLower.includes('concessionaria') ||
        types.includes('car_repair') ||
        types.includes('car_dealer') ||
        types.includes('car_wash')
      ) {
        placeCategory = 'Automotivo';
      } else if (normalizedQuery.includes('restaurante') || nameLower.includes('restaurante') || types.includes('restaurant') || types.includes('food')) {
        placeCategory = 'Restaurante';
      } else if (normalizedQuery.includes('padaria') || nameLower.includes('padaria') || types.includes('bakery')) {
        placeCategory = 'Padaria';
      } else if (normalizedQuery.includes('café') || normalizedQuery.includes('cafe') || normalizedQuery.includes('cafeteria') || nameLower.includes('café') || nameLower.includes('cafe') || types.includes('cafe')) {
        placeCategory = 'Cafeteria';
      } else if (normalizedQuery.includes('supermercado') || normalizedQuery.includes('mercado') || types.includes('supermarket') || types.includes('grocery_store')) {
        placeCategory = 'Supermercado';
      } else if (normalizedQuery.includes('farmácia') || normalizedQuery.includes('farmacia') || types.includes('pharmacy') || types.includes('drugstore')) {
        placeCategory = 'Farmácia';
      } else if (normalizedQuery.includes('posto') || nameLower.includes('posto') || types.includes('gas_station')) {
        placeCategory = 'Posto de Gasolina';
      } else if (normalizedQuery.includes('shopping') || types.includes('shopping_mall')) {
        placeCategory = 'Shopping';
      } else if (normalizedQuery.includes('bar') || nameLower.includes('bar') || types.includes('bar')) {
        placeCategory = 'Bar';
      } else if (normalizedQuery.includes('boate') || normalizedQuery.includes('balada') || nameLower.includes('boate') || types.includes('night_club')) {
        placeCategory = 'Boate';
      }

      const extractedHours = (p.regularOpeningHours?.weekdayDescriptions && p.regularOpeningHours.weekdayDescriptions.length > 0)
        ? p.regularOpeningHours.weekdayDescriptions
        : (p.currentOpeningHours?.weekdayDescriptions && p.currentOpeningHours.weekdayDescriptions.length > 0)
          ? p.currentOpeningHours.weekdayDescriptions
          : getDefaultOpeningHoursForCategory(placeCategory, nameStr);

      const stableId = p.id || `place_${lat}_${lng}_${idx}`;

      return {
        id: stableId,
        name: nameStr,
        address: p.formattedAddress || '',
        lat,
        lng,
        category: placeCategory,
        rating: p.rating,
        userRatingsTotal: p.userRatingCount,
        phoneNumber: p.internationalPhoneNumber,
        website: p.websiteURI,
        priceLevel: priceEst,
        peakHours: 'Pico das 23h00 às 04h00',
        photoUrl,
        placeId: p.id,
        openingHours: extractedHours,
        googleMapsUri: p.googleMapsURI || (p.id ? `https://www.google.com/maps/place/?q=place_id:${p.id}` : undefined),
        description: p.editorialSummary ? (typeof p.editorialSummary === 'string' ? p.editorialSummary : p.editorialSummary.text) : undefined,
      };
    };

    const runSearch = async () => {
      const fields = [
        'displayName', 'location', 'formattedAddress', 'rating', 'userRatingCount',
        'internationalPhoneNumber', 'websiteURI', 'photos', 'id', 'priceLevel',
        'editorialSummary', 'types', 'regularOpeningHours', 'currentOpeningHours', 'googleMapsURI'
      ];

      let pins: MapPinType[] = [];

      // 1. Primary search via Places API (New) Place.searchByText
      try {
        if (isAddressQuery) {
          const searchRequest: any = {
            textQuery: queryText,
            fields,
            locationBias: centerCoords,
            language: 'pt-BR',
            region: 'br',
            maxResultCount: 20,
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          };

          const { places } = await placesLib.Place.searchByText(searchRequest);
          if (cancelled) return;

          if (places && places.length > 0) {
            const locatedPlaces = places.filter((p: any) => Boolean(p.location));
            pins = locatedPlaces.map(mapPlaceToPin);
          }
        } else {
          // Multi-sector spatial search across center + 4 quadrants (NE, NW, SW, SE)
          // to prevent Places API prominence bias from clustering all results in one corner
          const quadrantCenters = buildQuadrantSearchCenters(centerCoords, radius);
          const sectorRadius = Math.max(400, Math.round(radius * 0.65));

          const sectorRequests = [
            { center: centerCoords, rad: radius, count: 14 },
            ...quadrantCenters.map((qCenter) => ({ center: qCenter, rad: sectorRadius, count: 10 })),
          ];

          const settled = await Promise.allSettled(
            sectorRequests.map(({ center, rad, count }) =>
              placesLib.Place.searchByText({
                textQuery: queryText,
                fields,
                locationBias: { center, radius: rad },
                language: 'pt-BR',
                region: 'br',
                maxResultCount: count,
                internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
              } as any)
            )
          );

          if (cancelled) return;

          const combinedRawPlaces: any[] = [];
          for (const res of settled) {
            if (res.status === 'fulfilled' && res.value?.places) {
              combinedRawPlaces.push(...res.value.places);
            }
          }

          if (combinedRawPlaces.length > 0) {
            const locatedPlaces = combinedRawPlaces.filter((p: any) => Boolean(p.location));
            const withinRadius = locatedPlaces.filter((p: any) => {
              const dist = getDistance(centerCoords, { lat: p.location.lat(), lng: p.location.lng() });
              if (dist > maxRadiusLimit) return false;

              const nameLower = String(p.displayName || '').toLowerCase();
              if (isGenericCategoryQuery) {
                if (normalizedQuery === 'supermercado' || normalizedQuery === 'mercado') {
                  if (nameLower.includes('posto') || nameLower.includes('gasolina') || nameLower.includes('bar') || nameLower.includes('boteco') || nameLower.includes('pub')) {
                    return false;
                  }
                }
                if (normalizedQuery === 'posto' || normalizedQuery === 'gasolina') {
                  if (nameLower.includes('supermercado') || nameLower.includes('mercado') || nameLower.includes('bar') || nameLower.includes('restaurante')) {
                    return false;
                  }
                }
                if (normalizedQuery === 'bar') {
                  if (nameLower.includes('supermercado') || nameLower.includes('mercado') || nameLower.includes('posto') || nameLower.includes('gasolina')) {
                    return false;
                  }
                }
              }
              return true;
            });

            const finalPlaces =
              withinRadius.length > 0 || isGenericCategoryQuery
                ? withinRadius
                : locatedPlaces;

            const mappedPins = finalPlaces.map(mapPlaceToPin);
            // Select uniformly across 8 angular sectors (360° coverage around current coordinate)
            pins = selectSpatiallyUniformPlaces(mappedPins, centerCoords, 20, 8);
          }
        }
      } catch (err) {
        console.error('Search by text error:', err);
      }

      if (cancelled) return;

      // 2. Fallback via AutocompleteSuggestion (Places API New) if text search returned 0 results
      if (pins.length === 0 && placesLib.AutocompleteSuggestion) {
        try {
          const { suggestions } = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: queryText,
            locationBias: { center: centerCoords, radius },
            language: 'pt-BR',
            region: 'br',
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          } as any);

          if (cancelled) return;

          if (suggestions && suggestions.length > 0) {
            const topPredictions = suggestions.slice(0, 3).filter((s: any) => Boolean(s.placePrediction));
            const fetchedPlaces = await Promise.all(
              topPredictions.map(async (s: any) => {
                try {
                  const place = s.placePrediction.toPlace();
                  await place.fetchFields({ fields });
                  return place;
                } catch {
                  return null;
                }
              })
            );
            if (cancelled) return;
            const validFetched = fetchedPlaces.filter((p: any) => p && p.location);
            pins = validFetched.map(mapPlaceToPin);
          }
        } catch (err) {
          console.warn('AutocompleteSuggestion fallback failed:', err);
        }
      }

      if (cancelled) return;

      // 3. Fallback via Geocoding API for exact street numbers, residential addresses, and CEPs
      if (pins.length === 0) {
        try {
          const geocodingLib = await google.maps.importLibrary('geocoding') as google.maps.GeocodingLibrary;
          const geocoder = new geocodingLib.Geocoder();
          const { results } = await geocoder.geocode({ address: queryText, region: 'br' });
          if (cancelled) return;

          if (results && results.length > 0) {
            pins = results.slice(0, 5).map((r, idx) => {
              const lat = r.geometry.location.lat();
              const lng = r.geometry.location.lng();
              const formatted = r.formatted_address || trimmedQuery;
              const shortTitle = formatted.split(',')[0]?.trim() || trimmedQuery;
              return {
                id: r.place_id || `geocode_${lat}_${lng}_${idx}`,
                name: shortTitle,
                address: formatted,
                lat,
                lng,
                category: 'Outros' as PlaceCategory,
                photoUrl: getPlacePhoto(shortTitle, undefined, { lat, lng }),
                placeId: r.place_id,
                googleMapsUri: r.place_id
                  ? `https://www.google.com/maps/place/?q=place_id:${r.place_id}`
                  : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
              };
            });
          }
        } catch (err) {
          console.warn('Geocoding fallback failed:', err);
        }
      }

      if (cancelled) return;

      onSearchResultsUpdate(pins);
      // Keep user's position centered when searching nearby around their own GPS,
      // and only pause auto-centering when pinning another area or jumping to a distant address
      const closestDistPreview = pins.reduce((min, pin) => {
        const d = getDistance(centerCoords, { lat: pin.lat, lng: pin.lng });
        return d < min ? d : min;
      }, Infinity);
      if (searchAnchor || isAddressQuery || closestDistPreview > maxRadiusLimit) {
        setIsFollowingUser(false);
      } else {
        setIsFollowingUser(true);
      }

      if (pins.length === 0) {
        showToast?.(`Nenhum endereço ou local encontrado para "${trimmedQuery}"`);
        return;
      }

      // Check if results are far from current map center or query was an address
      const closestPinDist = pins.reduce((min, pin) => {
        const d = getDistance(centerCoords, { lat: pin.lat, lng: pin.lng });
        return d < min ? d : min;
      }, Infinity);

      const shouldFocusResults = isAddressQuery || closestPinDist > maxRadiusLimit;

      if (shouldFocusResults) {
        if (pins.length === 1) {
          safePanTo({ lat: pins[0].lat, lng: pins[0].lng });
          map.setZoom(17);
          showToast?.(`Localizado: ${pins[0].address || pins[0].name}`);
        } else {
          try {
            const bounds = new google.maps.LatLngBounds();
            pins.slice(0, 8).forEach((pin) => bounds.extend({ lat: pin.lat, lng: pin.lng }));
            map.fitBounds(bounds, { top: 130, right: 40, bottom: 90, left: 40 });
            setTimeout(() => {
              if (!cancelled && map) {
                const z = map.getZoom();
                if (z && z > 17) map.setZoom(17);
              }
            }, 150);
          } catch {
            safePanTo({ lat: pins[0].lat, lng: pins[0].lng });
            map.setZoom(16);
          }
        }
      } else {
        const targetZoom = getZoomForRadius(searchRadiusMeters || 1500);
        safePanTo(centerCoords);
        map.setZoom(targetZoom);
      }
    };

    runSearch().finally(() => {
      if (!cancelled) {
        isExecutingSearchRef.current = false;
        setIsScanning(Boolean(radarConfig?.isActive));
      }
    });

    return () => {
      cancelled = true;
      isExecutingSearchRef.current = false;
      setIsScanning(Boolean(radarConfig?.isActive));
    };
  }, [placesLib, searchQuery, searchRadiusMeters, searchSubmitTrigger, searchAnchor?.lat, searchAnchor?.lng, map]);

  // Filter saved places by category if a specific category is selected
  const visibleSavedPlaces = useMemo(
    () =>
      selectedCategoryFilter === 'Todos'
        ? savedPlaces
        : savedPlaces.filter((p) => p.category === selectedCategoryFilter),
    [savedPlaces, selectedCategoryFilter]
  );

  // Controlled marker dispersion (jittering controlada) to prevent overlapping/clustering at a single point
  const dispersedSavedPositions = useMemo(
    () =>
      disperseMarkersWithControlledJitter(visibleSavedPlaces, {
        minSeparationMeters: 42,
        maxDisplacementMeters: 110,
        coincidentThresholdMeters: 28,
      }),
    [visibleSavedPlaces]
  );

  const dispersedSearchPositions = useMemo(() => {
    const r = searchRadiusMeters || 1500;
    const minSeparationMeters = Math.max(45, Math.min(220, r * 0.055));
    const maxDisplacementMeters = Math.max(85, Math.min(320, r * 0.14));
    return disperseMarkersWithControlledJitter(searchResults, {
      minSeparationMeters,
      maxDisplacementMeters,
      coincidentThresholdMeters: 35,
    });
  }, [searchResults, searchRadiusMeters]);

  // 1 km region bounding calculation around user location or default center
  const centerLat = userLocation?.lat ?? -23.5505;
  const centerLng = userLocation?.lng ?? -46.6333;
  const latDelta = 1000 / 111320; // ~0.009 graus (1km)
  const lngDelta = 1000 / (111320 * Math.cos((centerLat * Math.PI) / 180)); // ~0.010 graus

  const canUseVectorMap = useMemo(() => supportsWebGL(), []);

  return (
    <>
      {/* Real-time Radar Scan Animation (Varredura) */}
      <AnimatePresence>
        {isScanning && (
          <div className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center overflow-hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 0.15, scale: 2 }}
              exit={{ opacity: 0 }}
              transition={{ 
                duration: 2, 
                repeat: Infinity, 
                ease: "linear" 
              }}
              className="w-full h-full border-[20px] border-emerald-400 rounded-full"
              style={{
                background: 'conic-gradient(from 0deg, rgba(52, 211, 153, 0.4) 0deg, transparent 90deg)',
              }}
            />
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-2">
               <div className="bg-emerald-500/80 text-white text-[10px] font-bold px-3 py-1 rounded-full shadow-lg backdrop-blur-md animate-pulse">
                 VARRENDO ÁREA...
               </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Map Click Listener to pin/save location */}
      <Map
        defaultCenter={{ lat: centerLat, lng: centerLng }}
        defaultZoom={19}
        defaultHeading={0}
        defaultTilt={0}
        mapId="DEMO_MAP_ID"
        renderingType={canUseVectorMap ? 'VECTOR' : undefined}
        gestureHandling="greedy"
        minZoom={3}
        maxZoom={21}
        tiltInteractionEnabled={false}
        headingInteractionEnabled={true}
        disableDoubleClickZoom={false}
        zoomControl={false}
        rotateControl={true}
        cameraControl={false}
        scaleControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        streetViewControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100vh', cursor: isPinningMode ? 'crosshair' : 'grab' }}
        onClick={(e) => {
          if (e.detail && e.detail.latLng) {
            const placeId = e.detail.placeId;
            const lat = e.detail.latLng.lat;
            const lng = e.detail.latLng.lng;

            // When Pinning Mode is active, any tap on the map drops the custom pin
            if (isPinningMode) {
              try {
                if (typeof (e.detail as any).stop === 'function') {
                  (e.detail as any).stop();
                }
              } catch (err) {}
              onMapClickToAdd({ lat, lng });
              return;
            }

            if (placeId) {
              try {
                if (typeof (e.detail as any).stop === 'function') {
                  (e.detail as any).stop();
                }
                if (e.detail && (e.detail as any).domEvent && typeof (e.detail as any).domEvent.preventDefault === 'function') {
                  (e.detail as any).domEvent.preventDefault();
                }
                if ((e as any).domEvent && typeof (e as any).domEvent.preventDefault === 'function') {
                  (e as any).domEvent.preventDefault();
                }
              } catch (err) {}

              if (placesLib && placesLib.Place) {
                const place = new placesLib.Place({ id: placeId });
                place.fetchFields({ 
                  fields: ['displayName', 'formattedAddress', 'rating', 'userRatingCount', 'internationalPhoneNumber', 'websiteURI', 'photos', 'priceLevel', 'regularOpeningHours', 'currentOpeningHours', 'googleMapsURI', 'editorialSummary', 'types'] 
                }).then(() => {
                  let priceEst = 'R$ 30 - R$ 60 por pessoa';
                  if (place.priceLevel) {
                    const pl = String(place.priceLevel).toUpperCase();
                    if (pl.includes('INEXPENSIVE') || pl === '1') priceEst = 'R$ 15 - R$ 30 por pessoa';
                    else if (pl.includes('MODERATE') || pl === '2') priceEst = 'R$ 40 - R$ 80 por pessoa';
                    else if (pl.includes('EXPENSIVE') || pl === '3' || pl === '4') priceEst = 'R$ 90 - R$ 200+ por pessoa';
                  }

                  let photoUrl = undefined;
                  try {
                    if (place.photos && place.photos.length > 0) {
                      const ph = place.photos[0] as any;
                      if (typeof ph.getURI === "function") {
                        photoUrl = ph.getURI({ maxWidth: 600, maxHeight: 400 });
                      } else if (typeof ph.getUrl === "function") {
                        photoUrl = ph.getUrl({ maxWidth: 600, maxHeight: 400 });
                      }
                    }
                  } catch (err) {}

                  // Apply professional fallback (Street View) if no official photo
                  photoUrl = getPlacePhoto(place.displayName, photoUrl, { lat, lng });

                  const extractedHours = (place.regularOpeningHours?.weekdayDescriptions && place.regularOpeningHours.weekdayDescriptions.length > 0)
                    ? place.regularOpeningHours.weekdayDescriptions
                    : (place.currentOpeningHours?.weekdayDescriptions && place.currentOpeningHours.weekdayDescriptions.length > 0)
                      ? place.currentOpeningHours.weekdayDescriptions
                      : getDefaultOpeningHoursForCategory(undefined, place.displayName);

                  onSelectPlaceToView({
                    name: place.displayName || 'Local sem nome',
                    address: place.formattedAddress || '',
                    lat,
                    lng,
                    rating: place.rating,
                    userRatingsTotal: place.userRatingCount,
                    phoneNumber: place.internationalPhoneNumber,
                    website: place.websiteURI,
                    priceLevel: priceEst,
                    photoUrl,
                    placeId,
                    openingHours: extractedHours,
                    googleMapsUri: place.googleMapsURI || `https://www.google.com/maps/place/?q=place_id:${placeId}`,
                    description: place.editorialSummary ? (typeof place.editorialSummary === 'string' ? place.editorialSummary : (place.editorialSummary as any).text) : undefined,
                  });
                }).catch(err => {
                  console.error('Error fetching POI details:', err);
                  onMapClickToAdd({ lat, lng });
                });
                return;
              }
            }

            // If a place card is currently open, first click dismisses it
            if (activeSelectedPlace) {
              onClearActiveSelect();
              if (onMapDragStart) onMapDragStart();
              return;
            }

            // Otherwise, clicking on the map drops a pin so the user can search nearby or save it
            if (!navigationTarget && !isStreetViewActive) {
              onMapClickToAdd({ lat, lng });
            }
          }
        }}
        onContextmenu={(e) => {
          if (e.detail && e.detail.latLng) {
            const lat = e.detail.latLng.lat;
            const lng = e.detail.latLng.lng;
            
            const performContextGeocode = async () => {
              try {
                if (typeof google !== 'undefined') {
                  const geocodingLib = (await google.maps.importLibrary('geocoding')) as google.maps.GeocodingLibrary;
                  const geocoder = new geocodingLib.Geocoder();
                  const { results } = await geocoder.geocode({ location: { lat, lng } });
                  if (results && results[0]?.formatted_address) {
                    onMapClickToAdd({ lat, lng, exactAddress: results[0].formatted_address });
                    return;
                  }
                }
                onMapClickToAdd({ lat, lng });
              } catch {
                onMapClickToAdd({ lat, lng });
              }
            };

            performContextGeocode();
          }
        }}
      >
        {/* Fallback direct route line when Routes API fails */}
        {activeRoute?.isFallback && activeRoute.path.length > 1 && (
          <Polyline
            path={activeRoute.path}
            options={FALLBACK_POLYLINE_OPTIONS}
          />
        )}

        {/* User Current Location / Car Navigation Marker */}
        {userLocation && Number.isFinite(userLocation.lat) && Number.isFinite(userLocation.lng) && (
          <AdvancedMarker position={{ lat: userLocation.lat, lng: userLocation.lng }} title={navigationTarget ? "Seu Veículo" : "Sua Localização"} zIndex={200}>
            {navigationTarget ? (
              <div
                className="relative flex items-center justify-center pointer-events-none transition-transform duration-100 ease-out"
                style={{
                  transform: `rotate(${
                    isFollowingUser
                      ? 0
                      : (effectiveNavigationHeading ?? 0) - currentMapHeading
                  }deg)`,
                  transformOrigin: '50% 50%',
                }}
              >
                {/* Forward navigation beam pointing straight up */}
                <div
                  className="absolute -top-12 w-24 h-24 pointer-events-none opacity-65"
                  style={{
                    background: 'radial-gradient(circle at 50% 100%, rgba(37, 99, 235, 0.5) 0%, rgba(37, 99, 235, 0.16) 45%, transparent 75%)',
                    clipPath: 'polygon(50% 50%, 16% 0%, 84% 0%)',
                  }}
                />
                <div className="absolute w-12 h-12 bg-blue-500/30 rounded-full animate-ping" />
                {/* Upward-pointing navigation car/arrow puck */}
                <div className="w-10 h-10 rounded-full bg-white border-[3px] border-blue-600 shadow-2xl flex items-center justify-center relative z-10">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 2.5L19.5 19.5L12 15.8L4.5 19.5L12 2.5Z"
                      fill="#2563EB"
                      stroke="#1E3A8A"
                      strokeWidth="1.2"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>
            ) : (
              <div className="relative flex items-center justify-center pointer-events-none">
                {/* Dynamic Directional Field-of-View Cone (Facing beam) */}
                {(mapHeading !== undefined || userLocation.heading !== undefined) && (
                  <div 
                    className="absolute -top-14 w-28 h-28 pointer-events-none flex items-center justify-center transition-transform duration-75 ease-out"
                    style={{
                      transform: `rotate(${(mapHeading ?? userLocation.heading ?? 0) - currentMapHeading}deg)`,
                      transformOrigin: '50% 50%',
                    }}
                  >
                    <div 
                      className="w-full h-full opacity-60"
                      style={{
                        background: 'radial-gradient(circle at 50% 100%, rgba(16, 185, 129, 0.45) 0%, rgba(16, 185, 129, 0.15) 45%, transparent 75%)',
                        clipPath: 'polygon(50% 50%, 15% 0%, 85% 0%)',
                      }}
                    />
                  </div>
                )}

                <div className="absolute w-12 h-12 bg-emerald-500/40 rounded-full animate-ping" />

                {/* Distinctive Custom Shape: Glowing Emerald Shield / Diamond */}
                <div className="w-8 h-8 bg-gradient-to-tr from-emerald-600 to-teal-400 border-2 border-white rounded-2xl shadow-xl flex items-center justify-center relative z-10 rotate-45">
                  <div className="w-3 h-3 bg-white rounded-full -rotate-45 shadow-inner" />
                </div>
              </div>
            )}
          </AdvancedMarker>
        )}

        {/* Active Search Anchor Marker (draggable region center) */}
        {searchAnchor && !navigationTarget && (
          <AdvancedMarker
            position={{ lat: searchAnchor.lat, lng: searchAnchor.lng }}
            draggable={true}
            title={searchAnchor.label ? `Área de busca: ${searchAnchor.label}` : 'Área de busca alfinetada (arraste para mover)'}
            onDragEnd={(e) => {
              if (e.latLng && onSearchAnchorDragEnd) {
                onSearchAnchorDragEnd({ lat: e.latLng.lat(), lng: e.latLng.lng() });
              }
            }}
            zIndex={210}
          >
            <div className="relative flex flex-col items-center cursor-grab active:cursor-grabbing select-none">
              <div className="px-2 py-0.5 mb-1 rounded-full bg-indigo-700 text-white text-[10px] font-bold shadow-lg border border-indigo-300/60 whitespace-nowrap">
                Área de busca
              </div>
              <div className="relative flex items-center justify-center">
                <div className="absolute w-10 h-10 bg-indigo-500/35 rounded-full animate-ping" />
                <div className="w-8 h-8 rounded-full bg-indigo-600 border-2 border-white shadow-xl flex items-center justify-center text-white relative z-10">
                  <PinIcon className="w-4 h-4" />
                </div>
              </div>
              <div className="w-1 h-2.5 bg-indigo-700 rounded-b shadow-sm -mt-0.5" />
            </div>
          </AdvancedMarker>
        )}

        {/* Pending Custom Pin */}
        {pendingPin && (
          <AdvancedMarker 
            position={{ lat: pendingPin.lat, lng: pendingPin.lng }} 
            draggable={true}
            onDragEnd={(e) => {
              if (e.latLng && onPendingPinDragEnd) {
                onPendingPinDragEnd({ lat: e.latLng.lat(), lng: e.latLng.lng() });
              }
            }}
            zIndex={220}
          >
            <ThinPin color="#2563eb" />
          </AdvancedMarker>
        )}

        {/* Saved Favorite Places Markers */}
        {visibleSavedPlaces.map((place, idx) => {
          const color = CATEGORY_COLORS[place.category] || '#f59e0b';
          const pos = dispersedSavedPositions[idx] || { lat: place.lat, lng: place.lng };
          return (
            <AdvancedMarker
              key={`saved-${place.id}`}
              position={pos}
              title={place.name}
              zIndex={150}
              onClick={() => {
                onSelectPlaceToView(place);
              }}
            >
              <ThinPin 
                color={color} 
                isSaved={true} 
                title={place.name} 
                category={place.category}
                photoUrl={place.photoUrl} 
                coords={{ lat: place.lat, lng: place.lng }}
              />
            </AdvancedMarker>
          );
        })}

        {/* Search Result Markers */}
        {searchResults.map((pin, idx) => {
          // Check if already saved
          const isAlreadySaved = savedPlaces.some((s) => (s.placeId && pin.placeId && s.placeId === pin.placeId) || (Math.abs(s.lat - pin.lat) < 0.0001 && Math.abs(s.lng - pin.lng) < 0.0001));
          const pinCategory = pin.category || selectedCategoryFilter;
          const color = CATEGORY_COLORS[pinCategory as string] || '#2563eb';
          const pos = dispersedSearchPositions[idx] || { lat: pin.lat, lng: pin.lng };
          return (
            <AdvancedMarker
              key={`search-${pin.id}`}
              position={pos}
              title={pin.name}
              zIndex={isAlreadySaved ? 140 : 80}
              onClick={() => {
                onSelectPlaceToView(pin);
              }}
            >
              <ThinPin 
                color={isAlreadySaved ? '#f59e0b' : color} 
                isSaved={isAlreadySaved} 
                title={pin.name} 
                category={pinCategory}
                photoUrl={pin.photoUrl} 
                coords={{ lat: pin.lat, lng: pin.lng }}
              />
            </AdvancedMarker>
          );
        })}
      </Map>
      
      {/* Current Street Name Display - elevated above bottom attribution */}
      {currentStreetName && !isStreetViewActive && userLocation && !navigationTarget && (
        <div className="absolute bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none transition-all duration-500 ease-out max-w-[85vw]">
          <div className="bg-slate-900/90 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-xl border border-slate-700/70 flex items-center gap-1.5">
            <PinIcon className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="text-white font-medium text-xs truncate max-w-[65vw]">{currentStreetName}</span>
          </div>
        </div>
      )}

      {/* PRO-NAVIGATION HUD: Loading state when route is still initializing */}
      {navigationTarget && !activeRoute && (
        <div className="absolute top-0 left-0 right-0 z-[300] pointer-events-none flex flex-col items-center">
          <div className="w-full max-w-lg bg-emerald-600 text-white shadow-2xl pointer-events-auto border-b border-emerald-500/30 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 bg-emerald-800/40 rounded-2xl flex items-center justify-center shrink-0">
                <RefreshCw className="w-5 h-5 animate-spin text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-widest text-emerald-100/80">
                  Navegação
                </div>
                <div className="text-sm font-bold truncate">
                  Calculando melhor rota...
                </div>
              </div>
            </div>
            {onStopNavigation && (
              <button
                type="button"
                onClick={onStopNavigation}
                className="bg-white/15 text-white p-2 rounded-full hover:bg-white/25 transition-colors cursor-pointer shrink-0"
                title="Parar Navegação"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* PRO-NAVIGATION HUD: Professional Google Maps Interface */}
      {navigationTarget && activeRoute && (() => {
        const safeSteps = Array.isArray(activeRoute.steps) && activeRoute.steps.length > 0
          ? activeRoute.steps
          : [{
              instructions: 'Siga em direção ao destino',
              maneuver: '',
              endLat: navigationTarget.lat,
              endLng: navigationTarget.lng,
              distanceText: activeRoute.distanceText || '',
              durationText: activeRoute.durationText || '',
            }];
        const safeStepIdx = Math.min(currentStepIndex, safeSteps.length - 1);
        const currentStep = safeSteps[safeStepIdx];
        const safeInstrText = stripHtml(currentStep?.instructions) || 'Siga na direção indicada';
        const instrLower = safeInstrText.toLowerCase();
        const maneuverLower = toSafeText(currentStep?.maneuver, '').toLowerCase();
        const safeDurSecs = Number.isFinite(activeRoute.durationSeconds) && activeRoute.durationSeconds > 0
          ? activeRoute.durationSeconds
          : 60;

        return (
        <div className="absolute top-0 left-0 right-0 z-[300] pointer-events-none flex flex-col items-center">
          {/* Main Direction Card */}
          <div className="w-full max-w-lg bg-emerald-600 text-white shadow-2xl overflow-hidden pointer-events-auto border-b border-emerald-500/30">
            <div className="p-4 flex items-center gap-4">
              {/* Maneuver Icon Box */}
              <div className="w-16 h-16 bg-emerald-800/40 rounded-2xl flex items-center justify-center shrink-0 border border-white/10 shadow-inner">
                {(() => {
                  if (maneuverLower.includes('right') || instrLower.includes('direita')) return <div className="flex flex-col items-center"><Navigation className="w-9 h-9 rotate-90 text-white" /><span className="text-[8px] font-black mt-1">DIREITA</span></div>;
                  if (maneuverLower.includes('left') || instrLower.includes('esquerda')) return <div className="flex flex-col items-center"><Navigation className="w-9 h-9 -rotate-90 text-white" /><span className="text-[8px] font-black mt-1">ESQUERDA</span></div>;
                  if (maneuverLower.includes('uturn') || maneuverLower.includes('u-turn') || instrLower.includes('retorno')) return <div className="flex flex-col items-center"><RotateCcw className="w-8 h-8 text-white" /><span className="text-[8px] font-black mt-1">RETORNO</span></div>;
                  if (maneuverLower.includes('roundabout') || instrLower.includes('rotatória') || instrLower.includes('roundabout')) return <div className="flex flex-col items-center"><RotateCw className="w-8 h-8 text-white" /><span className="text-[8px] font-black mt-1">ROTATÓRIA</span></div>;
                  if (maneuverLower.includes('straight') || instrLower.includes('reto') || instrLower.includes('straight')) return <div className="flex flex-col items-center"><Navigation className="w-8 h-8 text-white" /><span className="text-[8px] font-black mt-1">RETO</span></div>;
                  
                  return <div className="flex flex-col items-center"><Navigation className="w-9 h-9 text-white" /><span className="text-[8px] font-black mt-1">SIGA</span></div>;
                })()}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-emerald-100 text-[10px] font-black tracking-[0.2em] uppercase opacity-70">
                      {safeStepIdx >= safeSteps.length - 1 ? 'Chegada' : 'Siga'}
                    </span>
                    <span className="text-xl font-black tabular-nums">
                      {(() => {
                        if (!currentStep || !userLocation || !Number.isFinite(currentStep.endLat) || !Number.isFinite(currentStep.endLng)) return '--';
                        const dist = getDistance(userLocation, { lat: currentStep.endLat, lng: currentStep.endLng });
                        if (!Number.isFinite(dist)) return '--';
                        return dist < 1000 ? `${Math.round(dist)} m` : `${(dist / 1000).toFixed(1)} km`;
                      })()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => setVoiceEnabled(!voiceEnabled)}
                      className={`p-2 rounded-full transition-all ${voiceEnabled ? 'bg-white/20 text-white' : 'bg-red-500/30 text-red-100'}`}
                      title="Voz Ativada"
                    >
                      {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                    </button>
                    {onStopNavigation && (
                      <button
                        onClick={onStopNavigation}
                        className="bg-white/10 text-white p-2 rounded-full hover:bg-white/20 transition-colors"
                        title="Parar Navegação"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-[17px] font-bold leading-tight line-clamp-2 pr-2">
                  {safeInstrText}
                </div>
                
                <div className="flex items-center gap-3 mt-1.5">
                  <button 
                    onClick={() => setShowSteps(!showSteps)}
                    className="text-[9px] font-black text-emerald-100/60 flex items-center gap-1 hover:text-white transition-colors bg-black/10 px-2 py-0.5 rounded-full"
                  >
                    <List className="w-2.5 h-2.5" />
                    {showSteps ? 'OCULTAR PASSOS' : 'LISTA DE PASSOS'}
                  </button>
                  
                  {/* Manually trigger recalculation if user feels off-track */}
                  <button 
                    onClick={() => {
                      lastRecalculateTimeRef.current = 0;
                      setManualRecalcCount((c) => c + 1);
                      if (onLocateUser) onLocateUser();
                    }}
                    className="text-[9px] font-black text-emerald-100/60 flex items-center gap-1 hover:text-white transition-colors bg-black/10 px-2 py-0.5 rounded-full"
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    RECALCULAR
                  </button>
                </div>
              </div>
            </div>
            
            {/* Steps Panel */}
            {showSteps && (
              <div className="bg-emerald-900/95 overflow-hidden">
                <div className="max-h-60 overflow-y-auto p-4 flex flex-col gap-3">
                  {safeSteps.map((step, idx) => (
                    <div 
                      key={idx} 
                      className={`flex gap-3 items-start p-2 rounded-xl transition-colors ${idx === safeStepIdx ? 'bg-emerald-500/30 border border-white/20' : 'opacity-60'}`}
                    >
                      <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                        <Navigation className={`w-4 h-4 ${idx === safeStepIdx ? 'text-white' : 'text-emerald-300'}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`text-xs ${idx === safeStepIdx ? 'font-bold text-white' : 'text-emerald-100'}`}>
                          {stripHtml(step.instructions) || 'Siga em frente'}
                        </div>
                        <div className="text-[10px] text-emerald-300 mt-0.5">
                          {toSafeText(step.distanceText)} {step.durationText ? `• ${toSafeText(step.durationText)}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* Progress Bar */}
            <div className="h-1.5 w-full bg-emerald-900/30">
              <div 
                className="h-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.5)] transition-all duration-300"
                style={{ width: `${((safeStepIdx + 1) / Math.max(1, safeSteps.length)) * 100}%` }}
              />
            </div>
          </div>

          {/* Secondary Stats Info Bar */}
          <div className="mt-2 bg-slate-900/95 border border-white/10 px-6 py-2 rounded-full shadow-2xl flex items-center gap-8 text-white pointer-events-auto">
            <div className="flex flex-col items-center">
              <span className="text-[10px] text-slate-400 font-bold uppercase">Distância</span>
              <span className="text-base font-black">{toSafeText(activeRoute.distanceText, '--')}</span>
            </div>
            <div className="w-px h-8 bg-white/10" />
            <div className="flex flex-col items-center">
              <span className="text-[10px] text-slate-400 font-bold uppercase text-emerald-400">Tempo</span>
              <span className="text-base font-black text-emerald-400">{toSafeText(activeRoute.durationText, '--')}</span>
            </div>
            <div className="w-px h-8 bg-white/10" />
            <div className="flex flex-col items-center">
              <span className="text-[10px] text-slate-400 font-bold uppercase">Chegada</span>
              <span className="text-base font-black">
                {(() => {
                  const now = new Date();
                  const arrival = new Date(now.getTime() + safeDurSecs * 1000);
                  return isNaN(arrival.getTime())
                    ? '--:--'
                    : arrival.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                })()}
              </span>
            </div>
          </div>
          
          {/* Recalculating Overlay */}
          {isRecalculating && (
            <div className="mt-4 bg-red-600/95 text-white px-6 py-2 rounded-2xl shadow-xl flex items-center gap-3 font-black text-sm uppercase tracking-widest border border-red-500">
              <RefreshCw className="w-5 h-5 animate-spin" />
              Recalculando Rota...
            </div>
          )}
        </div>
        );
      })()}



      {/* Small, discreet floating zoom, compass rose and tempo real buttons on the map */}
      {!isStreetViewActive && (
        <div className="absolute right-3 bottom-16 sm:right-4 sm:bottom-20 z-20 flex flex-col items-end gap-1.5 sm:gap-2 pointer-events-auto">
          {/* Floating Compass Rose (Bússola / Indicador Norte) */}
          <button
            onClick={() => {
              if (currentMapHeading !== 0) {
                resetToNorth();
              } else if (mapHeading !== undefined && mapHeading !== 0) {
                // If already at North, align directly to phone compass
                if (map) {
                  if (typeof (map as any).moveCamera === 'function') {
                    (map as any).moveCamera({ heading: mapHeading });
                  } else {
                    map.setHeading(mapHeading);
                  }
                }
              }
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 sm:py-2 rounded-xl shadow-lg border text-xs font-semibold backdrop-blur-sm bg-white/95 hover:bg-white text-slate-700 border-slate-200 active:scale-95 transition-all cursor-pointer group"
            title={currentMapHeading !== 0 ? `Mapa inclinado a ${currentMapHeading}°. Clique para alinhar ao Norte.` : "Apontando para o Norte (0°)"}
            aria-label="Alinhar mapa ao Norte"
          >
            {/* Real-time rotating needle icon */}
            <div 
              className="relative w-4 h-4 flex items-center justify-center transition-transform duration-100 ease-out"
              style={{
                transform: `rotate(${-currentMapHeading}deg)`,
                transformOrigin: '50% 50%',
              }}
            >
              <div className="w-1 h-3.5 flex flex-col items-center">
                {/* Red North Point */}
                <div className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[6px] border-b-rose-600" />
                {/* Silver/Slate South Point */}
                <div className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-t-[6px] border-t-slate-400" />
              </div>
            </div>
            <span className="font-mono text-[11px] font-bold text-slate-800">
              {currentMapHeading === 0 ? 'Norte' : `${currentMapHeading}°`}
            </span>
          </button>

          <button
            onClick={() => {
              const nextVal = !isFollowingUser;
              setIsFollowingUser(nextVal);
              if (map) {
                markProgrammaticCamera(400);
                const targetTilt = 0;
                try {
                  if (nextVal) {
                    if (userLocation && Number.isFinite(userLocation.lat) && Number.isFinite(userLocation.lng)) {
                      const heading = navigationTarget
                        ? (effectiveNavigationHeading ?? 0)
                        : (mapHeading ?? userLocation?.heading ?? 0);
                      lastAppliedHeadingRef.current = heading;
                      currentMapHeadingRef.current = heading;
                      setCurrentMapHeading(heading);
                      if (typeof (map as any).moveCamera === 'function') {
                        (map as any).moveCamera({ center: { lat: userLocation.lat, lng: userLocation.lng }, heading, tilt: targetTilt });
                      } else {
                        map.setCenter({ lat: userLocation.lat, lng: userLocation.lng });
                        if (typeof map.setTilt === 'function') map.setTilt(targetTilt);
                        if (typeof map.setHeading === 'function') map.setHeading(heading);
                      }
                    } else if (typeof map.setTilt === 'function') {
                      map.setTilt(targetTilt);
                    }
                  } else if (typeof map.setTilt === 'function') {
                    map.setTilt(0);
                  }
                } catch {}
              }
            }}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl shadow-lg border text-xs font-semibold backdrop-blur-sm active:scale-95 transition-all cursor-pointer ${
              isFollowingUser 
                ? 'bg-blue-600 text-white border-blue-500 shadow-blue-500/25' 
                : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-white'
            }`}
            title="Alternar modo Tempo Real (Manter posição no centro do mapa)"
            aria-label="Ativar modo Tempo Real"
          >
            <Compass className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isFollowingUser ? 'animate-spin text-white' : 'text-blue-600'}`} style={{ animationDuration: isFollowingUser ? '6s' : '0s' }} />
            <span>{isFollowingUser ? 'Tempo Real: Ativo' : 'Tempo Real: Fixo'}</span>
          </button>
          
          <button
            onClick={() => {
              setIsFollowingUser(true);
              lastAppliedHeadingRef.current = -999;
              lastCameraPosRef.current = null;
              if (onLocateUser) {
                onLocateUser();
              }
              if (map && userLocation) {
                if (navigationTarget && typeof (map as any).moveCamera === 'function') {
                  const heading = effectiveNavigationHeading ?? 0;
                  markProgrammaticCamera(400);
                  try {
                    (map as any).moveCamera({
                      center: { lat: userLocation.lat, lng: userLocation.lng },
                      heading,
                      tilt: 0,
                    });
                    currentMapHeadingRef.current = heading;
                    setCurrentMapHeading(heading);
                  } catch {
                    safePanTo({ lat: userLocation.lat, lng: userLocation.lng }, false);
                  }
                } else {
                  safePanTo({ lat: userLocation.lat, lng: userLocation.lng }, false);
                }
              }
            }}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl shadow-lg border text-xs font-semibold backdrop-blur-sm active:scale-95 transition-all bg-white/95 text-slate-700 border-slate-200 hover:bg-white cursor-pointer"
            title="Centralizar na localização atual (zoom livre)"
            aria-label="Centralizar na localização atual"
          >
            <LocateFixed className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600" />
            <span>Localizar</span>
          </button>

          {/* Explicit Floating Zoom In (+) and Zoom Out (-) Buttons */}
          <div className="flex flex-col bg-white/95 backdrop-blur-sm rounded-xl shadow-lg border border-slate-200 overflow-hidden">
            <button
              onClick={() => {
                if (map) {
                  const currentZ = map.getZoom() || 17;
                  const nextZ = Math.min(21, currentZ + 1);
                  if (isFollowingUser && userLocation && !searchAnchor && !activeSelectedPlace) {
                    markProgrammaticCamera(350);
                    map.setCenter({ lat: userLocation.lat, lng: userLocation.lng });
                  }
                  map.setZoom(nextZ);
                }
              }}
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center hover:bg-slate-100 text-slate-800 font-bold text-lg sm:text-xl border-b border-slate-200 active:bg-slate-200 transition-all cursor-pointer select-none"
              title="Aproximar Zoom (+)"
              aria-label="Aproximar Zoom"
            >
              +
            </button>
            <button
              onClick={() => {
                if (map) {
                  const currentZ = map.getZoom() || 17;
                  const nextZ = Math.max(3, currentZ - 1);
                  if (isFollowingUser && userLocation && !searchAnchor && !activeSelectedPlace) {
                    markProgrammaticCamera(350);
                    map.setCenter({ lat: userLocation.lat, lng: userLocation.lng });
                  }
                  map.setZoom(nextZ);
                }
              }}
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center hover:bg-slate-100 text-slate-800 font-bold text-lg sm:text-xl active:bg-slate-200 transition-all cursor-pointer select-none"
              title="Afastar Zoom (-)"
              aria-label="Afastar Zoom"
            >
              -
            </button>
          </div>
        </div>
      )}


    </>
  );
}

export function MapComponent(props: MapComponentProps & {
  navigationTarget?: { lat: number; lng: number } | null;
  onStopNavigation?: () => void;
}) {
  const activeApiKey = getActiveGoogleMapsKey();
  const hasKey = Boolean(activeApiKey) && activeApiKey !== 'YOUR_API_KEY';

  if (!hasKey) {
    return <ApiKeySplash onEnableDemo={props.onEnableDemo} />;
  }

  return (
    <APIProvider 
      apiKey={activeApiKey} 
      version="weekly"
      language="pt-BR"
      region="BR"
      onError={(err) => {
        console.error('Google Maps API Error:', err);
      }}
    >
      <div className="w-full h-screen relative">
        <InnerMapController {...props} />
      </div>
    </APIProvider>
  );
}
