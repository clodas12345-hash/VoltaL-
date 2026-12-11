import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MapComponent } from './components/MapComponent';
import { Header } from './components/Header';
import { SavedPlacesSidebar } from './components/SavedPlacesSidebar';
import { PlaceDetailModal } from './components/PlaceDetailModal';
import { SettingsModal } from './components/SettingsModal';
import { SearchProximityListModal } from './components/SearchProximityListModal';
import { RadarModal } from './components/RadarModal';
import { RadarAlertPopup } from './components/RadarAlertPopup';
import { SavedPlace, MapPin as MapPinType, PlaceCategory, RadarConfig, RadarAlert, SearchAnchor, getZoomForRadius } from './types';
import { Compass, Navigation, Bookmark, Plus, MapPin, X, Radio, Bell, Search } from 'lucide-react';
import { InAppBrowser } from './components/InAppBrowser';
import { REAL_SP_ESTABLISHMENTS } from './data/establishments';
import { playRadarDetectionChime } from './utils/audio';
import { getDistanceMeters, normalizeText, generateDemoRadarPlaces } from './utils/radarScanner';
import { isValidAttachment } from './utils/fileAttachment';
import { requestNotificationPermission, sendAppNotification } from './utils/notifications';
import { ICON_BASE64 } from './iconBase64';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';

const STORAGE_KEY = 'google_maps_favoritos_places_v1';
const RADAR_CONFIG_KEY = 'voltala_radar_config_v1';

const DEFAULT_RADAR_CONFIG: RadarConfig = {
  isActive: false,
  keyword: 'Comida Mexicana',
  radiusMeters: 1000,
  soundEnabled: true,
  vibrationEnabled: true,
};

const DEFAULT_SAVED_PLACES: SavedPlace[] = [
  {
    id: 'default-1',
    name: 'Padaria Artesanal Bella Roma',
    address: 'Av. Paulista, 1000 - Bela Vista, São Paulo - SP',
    lat: -23.5616,
    lng: -46.6560,
    category: 'Padaria',
    rating: 4.8,
    userRatingsTotal: 342,
    phoneNumber: '+55 11 3289-0000',
    priceLevel: 'R$ 20 - R$ 45 por pessoa',
    peakHours: 'Pico das 07h30 às 09h30',
    notes: 'Melhor pão de queijo e cappuccino da região.',
    openingHours: [
      'segunda-feira: 06:00 – 22:30',
      'terça-feira: 06:00 – 22:30',
      'quarta-feira: 06:00 – 22:30',
      'quinta-feira: 06:00 – 22:30',
      'sexta-feira: 06:00 – 23:00',
      'sábado: 06:00 – 23:00',
      'domingo: 06:30 – 22:00'
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'default-2',
    name: 'Restaurante Fogo & Brasa',
    address: 'R. Augusta, 1500 - Consolação, São Paulo - SP',
    lat: -23.5558,
    lng: -46.6620,
    category: 'Restaurante',
    rating: 4.6,
    userRatingsTotal: 1205,
    phoneNumber: '+55 11 3256-1111',
    priceLevel: 'R$ 60 - R$ 130 por pessoa',
    peakHours: 'Pico das 12h30 às 14h30 e 20h00 às 22h00',
    notes: 'Ótimo rodízio de carnes no almoço de domingo.',
    openingHours: [
      'segunda-feira: 11:30 – 15:30, 18:30 – 23:00',
      'terça-feira: 11:30 – 15:30, 18:30 – 23:00',
      'quarta-feira: 11:30 – 15:30, 18:30 – 23:00',
      'quinta-feira: 11:30 – 15:30, 18:30 – 23:30',
      'sexta-feira: 11:30 – 15:30, 18:30 – 00:00',
      'sábado: 11:30 – 00:00',
      'domingo: 11:30 – 22:00'
    ],
    createdAt: new Date().toISOString(),
    visited: true,
  },
  {
    id: 'default-baruel-1',
    name: 'Bar e Restaurante João e Maria',
    address: 'Av. Baruel, 368 - Vila Baruel, São Paulo - SP',
    lat: -23.5095,
    lng: -46.6650,
    category: 'Restaurante',
    rating: 4.6,
    userRatingsTotal: 190,
    phoneNumber: '+55 11 3966-0000',
    priceLevel: 'R$ 40 - R$ 80 por pessoa',
    photoUrl: 'https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?w=800&auto=format&fit=crop&q=80',
    notes: 'Pratos comerciais bem servidos e tradicionais da região.',
    openingHours: [
      'segunda-feira: 11:00 – 22:00',
      'terça-feira: 11:00 – 22:00',
      'quarta-feira: 11:00 – 22:00',
      'quinta-feira: 11:00 – 22:00',
      'sexta-feira: 11:00 – 23:00',
      'sábado: 11:00 – 23:00',
      'domingo: 11:00 – 18:00'
    ],
    createdAt: new Date().toISOString(),
    visited: false,
  },
  {
    id: 'default-baruel-2',
    name: 'Sushi Casa Verde',
    address: 'R. Relíquia, 276 - Jardim das Laranjeiras, São Paulo - SP',
    lat: -23.5085,
    lng: -46.6635,
    category: 'Restaurante',
    rating: 4.8,
    userRatingsTotal: 8974,
    phoneNumber: '+55 11 2592-4456',
    priceLevel: 'R$ 40 - R$ 80 por pessoa',
    photoUrl: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=800&auto=format&fit=crop&q=80',
    notes: 'Um dos sushis mais tradicionais e bem avaliados da Casa Verde.',
    openingHours: [
      'segunda-feira: 12:00 – 15:00, 18:00 – 23:30',
      'terça-feira: 12:00 – 15:00, 18:00 – 23:30',
      'quarta-feira: 12:00 – 15:00, 18:00 – 23:30',
      'quinta-feira: 12:00 – 15:00, 18:00 – 23:30',
      'sexta-feira: 12:00 – 15:00, 18:00 – 00:00',
      'sábado: 12:00 – 00:00',
      'domingo: 12:00 – 23:00'
    ],
    createdAt: new Date().toISOString(),
    visited: true,
  },
  {
    id: 'default-3',
    name: 'Café do Metrô',
    address: 'R. da Consolação, 2000 - Consolação, São Paulo - SP',
    lat: -23.5520,
    lng: -46.6580,
    category: 'Cafeteria',
    rating: 4.5,
    userRatingsTotal: 180,
    phoneNumber: '+55 11 3123-4567',
    priceLevel: 'R$ 15 - R$ 35 por pessoa',
    peakHours: 'Pico das 15h00 às 17h00',
    notes: 'Ambiente tranquilo para trabalhar com notebook.',
    openingHours: [
      'segunda-feira: 07:00 – 21:00',
      'terça-feira: 07:00 – 21:00',
      'quarta-feira: 07:00 – 21:00',
      'quinta-feira: 07:00 – 21:00',
      'sexta-feira: 07:00 – 21:30',
      'sábado: 08:00 – 20:00',
      'domingo: 08:30 – 19:00'
    ],
    createdAt: new Date().toISOString(),
  }
];

export default function App() {
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: SavedPlace[] = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.map((p) => ({
            ...p,
            customPhotos: (p.customPhotos || []).filter(isValidAttachment),
          }));
        }
      }
    } catch (e) {
      console.error('Failed to load saved places', e);
    }
    return DEFAULT_SAVED_PLACES;
  });

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number; heading?: number | null } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSubmitTrigger, setSearchSubmitTrigger] = useState(0);
  const [searchResults, setSearchResults] = useState<MapPinType[]>([]);
  const [isProximityModalOpen, setIsProximityModalOpen] = useState(false);
  const [selectedPlaceToView, setSelectedPlaceToView] = useState<any | null>(() => {
    try {
      const saved = sessionStorage.getItem('pinpoint_pending_place_view');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return null;
  });

  useEffect(() => {
    try {
      if (selectedPlaceToView) {
        sessionStorage.setItem('pinpoint_pending_place_view', JSON.stringify(selectedPlaceToView));
      } else {
        sessionStorage.removeItem('pinpoint_pending_place_view');
      }
    } catch (e) {}
  }, [selectedPlaceToView]);
  const [isSavedSidebarOpen, setIsSavedSidebarOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<PlaceCategory | 'Todos'>('Todos');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(true);
  const [isStreetViewActive, setIsStreetViewActive] = useState(false);
  const [focusLocationTrigger, setFocusLocationTrigger] = useState<{lat: number, lng: number, zoom?: number, timestamp: number} | null>(null);
  const [pendingPin, setPendingPin] = useState<{lat: number; lng: number; exactAddress?: string} | null>(null);
  const [searchAnchor, setSearchAnchor] = useState<SearchAnchor | null>(null);
  const [navigationTarget, setNavigationTarget] = useState<{lat: number, lng: number} | null>(null);
  const [compassHeading, setCompassHeading] = useState<number | null>(null);
  const [inAppBrowserUrl, setInAppBrowserUrl] = useState<string | null>(null);
  const [isSimulatingDrive, setIsSimulatingDrive] = useState(false);
  const [isPinningMode, setIsPinningMode] = useState(false);
  const simulationIntervalRef = useRef<number | null>(null);
  const [resetNorthTrigger, setResetNorthTrigger] = useState(0);
  const [currentMapZoom, setCurrentMapZoom] = useState<number>(15);
  const [preFilterZoom, setPreFilterZoom] = useState<number | null>(null);
  const [searchRadius, setSearchRadius] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('pinpoint_search_radius_meters');
      if (saved) {
        const val = parseInt(saved, 10);
        if (!isNaN(val) && val >= 500 && val <= 20000) return val;
      }
    } catch (e) {}
    return 1500;
  });

  // Simulated Drive Logic
  useEffect(() => {
    if (!isSimulatingDrive || !navigationTarget || !userLocation) {
      if (simulationIntervalRef.current) {
        clearInterval(simulationIntervalRef.current);
        simulationIntervalRef.current = null;
      }
      return;
    }

    // This is a simple simulation that moves the user towards the target
    simulationIntervalRef.current = window.setInterval(() => {
      setUserLocation(prev => {
        if (!prev || !navigationTarget) return prev;
        
        const dist = Math.hypot(navigationTarget.lat - prev.lat, navigationTarget.lng - prev.lng);
        if (dist < 0.0001) {
          setIsSimulatingDrive(false);
          showToast('Você chegou ao seu destino!');
          return prev;
        }

        // Move ~5 meters per second (approx 0.00005 degrees)
        const step = 0.00004;
        const ratio = step / dist;
        const newLat = prev.lat + (navigationTarget.lat - prev.lat) * ratio;
        const newLng = prev.lng + (navigationTarget.lng - prev.lng) * ratio;
        
        // Calculate heading
        const heading = (Math.atan2(navigationTarget.lng - prev.lng, navigationTarget.lat - prev.lat) * 180) / Math.PI;

        return {
          lat: newLat,
          lng: newLng,
          heading: (heading + 360) % 360
        };
      });
    }, 1000);

    return () => {
      if (simulationIntervalRef.current) clearInterval(simulationIntervalRef.current);
    };
  }, [isSimulatingDrive, navigationTarget]);

  const handleSearchRadiusChange = (radius: number) => {
    setSearchRadius(radius);
    try {
      localStorage.setItem('pinpoint_search_radius_meters', radius.toString());
    } catch (e) {}
    showToast(`Raio de pesquisa ajustado para ${radius >= 1000 ? `${radius / 1000} km` : `${radius} m`}`);

    // Immediately adjust camera and zoom level on the map to match the new radius
    const targetZoom = getZoomForRadius(radius);
    const center = searchAnchor || (userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : { lat: -23.5505, lng: -46.6333 });
    setFocusLocationTrigger({
      lat: center.lat,
      lng: center.lng,
      zoom: targetZoom,
      timestamp: Date.now()
    });
  };

  // Radar state & continuous scanner
  const [radarConfig, setRadarConfig] = useState<RadarConfig>(() => {
    try {
      const stored = localStorage.getItem(RADAR_CONFIG_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (e) {
      console.error('Failed to load radar config', e);
    }
    return DEFAULT_RADAR_CONFIG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(RADAR_CONFIG_KEY, JSON.stringify(radarConfig));
    } catch (e) {
      console.error('Failed to save radar config', e);
    }
  }, [radarConfig]);

  const [isRadarModalOpen, setIsRadarModalOpen] = useState(false);
  const [activeRadarAlert, setActiveRadarAlert] = useState<RadarAlert | null>(null);
  const [radarDetectedPlaces, setRadarDetectedPlaces] = useState<MapPinType[]>([]);
  const radarAlertedPlaceIdsRef = useRef<Set<string>>(new Set());

  // Inicialização de notificações locais Android 13+ (Samsung) ao abrir o app
  useEffect(() => {
    const initLocalNotifications = async () => {
      try {
        // 1. Solicitar a permissão POST_NOTIFICATIONS do Android 13 ao abrir o app
        await LocalNotifications.requestPermissions();

        // 2. Criar o canal "padrao" antes de agendar qualquer notificação
        await LocalNotifications.createChannel({
          id: 'padrao',
          name: 'Notificações Padrão',
          description: 'Canal padrão de notificações do VoltaLá',
          importance: 5,
          visibility: 1,
          vibration: true,
        });
      } catch (err) {
        console.warn('Inicialização LocalNotifications (web/fallback):', err);
        await requestNotificationPermission();
      }
    };

    initLocalNotifications();
  }, []);


  // Trata o botão voltar físico/sistema do celular Android para nunca fechar o app.
  // Se estiver em qualquer tela que não seja a inicial, volta para a tela inicial.
  // Se já estiver na tela inicial, não faz nada.
  const handleBackButtonAction = () => {
    const isNotInitialScreen = Boolean(
      isSettingsOpen ||
      isSavedSidebarOpen ||
      isRadarModalOpen ||
      isProximityModalOpen ||
      selectedPlaceToView ||
      inAppBrowserUrl ||
      activeRadarAlert ||
      pendingPin ||
      searchAnchor ||
      isPinningMode ||
      navigationTarget
    );

    if (isNotInitialScreen) {
      if (selectedPlaceToView) {
        setSelectedPlaceToView(null);
        return;
      }
      // Volta para a tela inicial fechando todas as telas secundárias, modais e modos de navegação
      setIsSettingsOpen(false);
      setIsSavedSidebarOpen(false);
      setIsRadarModalOpen(false);
      setIsProximityModalOpen(false);
      setInAppBrowserUrl(null);
      setActiveRadarAlert(null);
      setPendingPin(null);
      setSearchAnchor(null);
      setIsPinningMode(false);
      if (navigationTarget) {
        setNavigationTarget(null);
        setIsSimulatingDrive(false);
      }
    } else {
      // Já está na tela inicial: não faz nada (o app nunca fecha)
    }
  };

  const handleBackButtonRef = useRef(handleBackButtonAction);
  handleBackButtonRef.current = handleBackButtonAction;

  useEffect(() => {
    let isMounted = true;
    let listenerHandle: { remove: () => Promise<void> | void } | null = null;

    const setupBackButton = async () => {
      try {
        const handle = await CapApp.addListener('backButton', () => {
          handleBackButtonRef.current();
        });

        if (!isMounted) {
          handle.remove();
        } else {
          listenerHandle = handle;
        }
      } catch (err) {
        console.warn('CapApp.addListener backButton falhou ou ambiente web:', err);
      }
    };

    setupBackButton();

    return () => {
      isMounted = false;
      if (listenerHandle) {
        listenerHandle.remove();
      }
    };
  }, []);

  // Save radar config on change
  const handleUpdateRadarConfig = (newConfig: RadarConfig) => {
    setRadarConfig(newConfig);
    try {
      localStorage.setItem(RADAR_CONFIG_KEY, JSON.stringify(newConfig));
    } catch (e) {}
    if (newConfig.isActive) {
      requestNotificationPermission().catch(console.error);
      showToast(`Radar ligado! Monitorando "${newConfig.keyword}" no raio de ${(newConfig.radiusMeters / 1000).toFixed(1)} km`);
      // Reset alerted set when user updates or enables radar with new query
      radarAlertedPlaceIdsRef.current.clear();
      // Ensure real GPS is immediately active
      handleLocateUser(true, false);
      setTracking(true);
    } else {
      showToast('Radar desativado.');
    }
  };

  // Keep real-time high-accuracy GPS active while Radar is ON
  useEffect(() => {
    if (!radarConfig.isActive) return;

    // Immediately trigger live GPS lock and real-time tracking
    setTracking(true);
    handleLocateUser(true, false);

    // Continuous GPS polling heartbeat to keep phone GPS hardware awake & precise
    const intervalId = setInterval(() => {
      if ('geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const realLat = pos.coords.latitude;
            const realLng = pos.coords.longitude;
            const realHeading = pos.coords.heading ?? prevHeadingRef.current;

            prevLocRef.current = { lat: realLat, lng: realLng };
            if (realHeading !== null && !isNaN(realHeading)) {
              prevHeadingRef.current = realHeading;
            }

            setUserLocation((prev) => ({
              lat: realLat,
              lng: realLng,
              heading: realHeading ?? (prev?.heading || null)
            }));
          },
          (err) => {
            console.warn('Radar real GPS heartbeat warning:', err);
          },
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
        );
      }
    }, 4000);

    return () => {
      clearInterval(intervalId);
    };
  }, [radarConfig.isActive]);

  // Continuous Radar Proximity Scanner Engine
  useEffect(() => {
    if (!radarConfig.isActive) {
      setRadarDetectedPlaces([]);
      return;
    }

    if (!userLocation) {
      return;
    }

    const keywordNorm = normalizeText(radarConfig.keyword);
    if (!keywordNorm) return;

    const radiusM = radarConfig.radiusMeters || 1000;
    const userLat = userLocation.lat;
    const userLng = userLocation.lng;

    // 1. Gather all candidates from known establishments and saved places
    const pool: MapPinType[] = [
      ...REAL_SP_ESTABLISHMENTS.map((e, idx) => ({
        id: `sp-est-${idx}-${e.name}`,
        name: e.name,
        address: e.address,
        lat: e.lat,
        lng: e.lng,
        category: e.category as PlaceCategory,
        rating: e.rating,
        priceLevel: e.price,
        photoUrl: (e as any).photoUrl,
        description: (e as any).description,
      })),
      ...savedPlaces.map(sp => ({
        id: sp.id,
        name: sp.name,
        address: sp.address,
        lat: sp.lat,
        lng: sp.lng,
        category: sp.category,
        rating: sp.rating,
        priceLevel: sp.priceLevel,
        photoUrl: sp.photoUrl || (sp.customPhotos && sp.customPhotos[0]),
        description: sp.notes,
      })),
      ...searchResults,
    ];

    // Filter matching places within radius
    const matchingInRadius = pool
      .map(place => {
        const dist = getDistanceMeters(userLat, userLng, place.lat, place.lng);
        const nameNorm = normalizeText(place.name);
        const addrNorm = normalizeText(place.address);
        const descNorm = normalizeText(place.description || '');
        const catNorm = normalizeText(place.category || '');

        // Check if keyword matches name, address, description, or cuisine
        const isMatch = 
          nameNorm.includes(keywordNorm) || 
          addrNorm.includes(keywordNorm) || 
          descNorm.includes(keywordNorm) ||
          catNorm.includes(keywordNorm) ||
          (keywordNorm.includes('mexic') && (nameNorm.includes('taco') || nameNorm.includes('burrito') || nameNorm.includes('guacamole') || nameNorm.includes('senor'))) ||
          (keywordNorm.includes('manicoba') && (nameNorm.includes('tacaca') || nameNorm.includes('amazonia') || descNorm.includes('manicoba') || descNorm.includes('para')));

        return { place, dist, isMatch };
      })
      .filter(item => item.isMatch && item.dist <= radiusM)
      .sort((a, b) => a.dist - b.dist);

    let finalPlaces: MapPinType[] = matchingInRadius.map(i => i.place);

    // If no static match was within 1km, generate realistic local establishments in proximity
    if (finalPlaces.length === 0) {
      const generated = generateDemoRadarPlaces(userLat, userLng, radarConfig.keyword, radiusM);
      finalPlaces = generated;
    }

    setRadarDetectedPlaces(finalPlaces);

    // Check if we should pop up an alert for the closest match
    if (finalPlaces.length > 0) {
      const closest = finalPlaces[0];
      const dist = getDistanceMeters(userLat, userLng, closest.lat, closest.lng);
      const placeKey = closest.id || closest.name;

      if (!radarAlertedPlaceIdsRef.current.has(placeKey)) {
        radarAlertedPlaceIdsRef.current.add(placeKey);

        const distText = dist < 1000 ? `${Math.round(dist)} m` : `${(dist / 1000).toFixed(1)} km`;

        setActiveRadarAlert({
          id: `radar-alert-${Date.now()}-${placeKey}`,
          place: closest,
          distanceMeters: Math.round(dist),
          matchedKeyword: radarConfig.keyword,
          detectedAt: Date.now(),
        });

        // Trigger native push-like local notification when Radar detects a target in background
        sendAppNotification(`Radar VoltaLá 📡 ${closest.name}`, {
          body: `Localizado a ${distText} de você! Monitorado: "${radarConfig.keyword}"`
        }).catch(console.error);

        // Trigger audio chime if enabled
        if (radarConfig.soundEnabled) {
          playRadarDetectionChime();
        }

        // Trigger vibration if enabled
        if (radarConfig.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
          try {
            navigator.vibrate([200, 100, 200]);
          } catch (e) {}
        }
      }
    }
  }, [radarConfig.isActive, radarConfig.keyword, radarConfig.radiusMeters, userLocation?.lat, userLocation?.lng, isDemoMode]);

  const handleFilterClick = (categoryName: string | null) => {
    const targetQuery = categoryName === null ? '' : categoryName;
    const isDeselecting = categoryName === null ? searchQuery !== '' : searchQuery === categoryName;
    const activeCenter = searchAnchor || (userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : { lat: -23.5505, lng: -46.6333 });

    if (isDeselecting) {
      // Desmarcar: clear filter and restore preFilterZoom
      setSearchQuery('');
      if (preFilterZoom !== null) {
        setFocusLocationTrigger({
          lat: activeCenter.lat,
          lng: activeCenter.lng,
          zoom: preFilterZoom,
          timestamp: Date.now()
        });
        setPreFilterZoom(null);
      }
    } else if (categoryName === null && searchQuery === '') {
      // already Todos
    } else {
      if (searchQuery === '' && preFilterZoom === null) {
        setPreFilterZoom(currentMapZoom);
      }
      setSearchQuery(targetQuery);
      const targetZoom = getZoomForRadius(searchRadius);
      setFocusLocationTrigger({
        lat: activeCenter.lat,
        lng: activeCenter.lng,
        zoom: targetZoom,
        timestamp: Date.now()
      });
    }
    setTracking(!searchAnchor);
  };

  useEffect(() => {
    let timerId: number | null = null;
    let pendingHeading: number | null = null;
    let prevAppliedHeading = -999;
    let lastUpdateMs = 0;
    let hasAbsolute = false;

    const shortestAngleDiff = (a: number, b: number) =>
      Math.abs(((a - b + 540) % 360) - 180);

    const applyHeading = () => {
      timerId = null;
      if (pendingHeading !== null) {
        const normalized = ((Math.round(pendingHeading) % 360) + 360) % 360;
        if (prevAppliedHeading === -999 || shortestAngleDiff(normalized, prevAppliedHeading) >= 3) {
          prevAppliedHeading = normalized;
          lastUpdateMs = Date.now();
          setCompassHeading(normalized);
        }
        pendingHeading = null;
      }
    };

    const handleOrientation = (event: any) => {
      if (event.type === 'deviceorientationabsolute') {
        hasAbsolute = true;
      }

      let heading: number | null = null;
      if (event.webkitCompassHeading !== undefined && event.webkitCompassHeading !== null) {
        heading = event.webkitCompassHeading;
      } else if (event.alpha !== null && event.alpha !== undefined) {
        if (event.type === 'deviceorientation' && hasAbsolute) {
          return;
        }
        heading = (360 - event.alpha) % 360;
      }

      if (heading !== null && !isNaN(heading)) {
        pendingHeading = ((heading % 360) + 360) % 360;
        const elapsed = Date.now() - lastUpdateMs;
        if (elapsed >= 250 && !timerId) {
          applyHeading();
        } else if (!timerId) {
          timerId = window.setTimeout(applyHeading, Math.max(50, 250 - elapsed));
        }
      }
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation, { passive: true });
    window.addEventListener('deviceorientation', handleOrientation, { passive: true });

    return () => {
      if (timerId !== null) clearTimeout(timerId);
      window.removeEventListener('deviceorientationabsolute', handleOrientation);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, []);

  const [categories, setCategories] = useState<PlaceCategory[]>(() => {
    const DEFAULT_PRE_REGISTERED_CATEGORIES: PlaceCategory[] = [
      'Restaurante',
      'Padaria',
      'Cafeteria',
      'Lanchonete & Hambúrguer',
      'Pizzaria',
      'Bar & Pub',
      'Boate & Balada',
      'Supermercado',
      'Farmácia & Drogaria',
      'Shopping & Galerias',
      'Posto de Combustível',
      'Estacionamento',
      'Hospital & Clínica',
      'Academia & Esportes',
      'Pet Shop & Veterinária',
      'Hotel & Hospedagem',
      'Parque & Lazer',
      'Ponto Turístico',
      'Oficina Mecânica',
      'Salão & Barbearia',
      'Outros'
    ];

    try {
      const stored = localStorage.getItem('pinpoint_categories');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) {}
    return DEFAULT_PRE_REGISTERED_CATEGORIES;
  });

  // Save to localStorage whenever savedPlaces changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedPlaces));
    } catch (e) {
      console.warn('Failed to save places to localStorage with full payload:', e);
      // Fallback: If localStorage quota exceeded, save with trimmed photo history
      try {
        const lightweightPlaces = savedPlaces.map((p, idx) => {
          if (idx > 15 && p.customPhotos && p.customPhotos.length > 1) {
            return { ...p, customPhotos: p.customPhotos.slice(0, 1) };
          }
          return p;
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(lightweightPlaces));
      } catch (err2) {
        console.error('Critical: localStorage quota exceeded', err2);
      }
    }
  }, [savedPlaces]);

  useEffect(() => {
    try {
      localStorage.setItem('pinpoint_categories', JSON.stringify(categories));
    } catch (e) {
      console.error('Failed to save categories', e);
    }
  }, [categories]);

  // Request real-time geolocation on mount or when requested
  const watchIdRef = useRef<number | null>(null);
  const [isTrackingLocation, setIsTrackingLocation] = useState(true);
  const isTrackingRef = useRef(true);
  const prevLocRef = useRef<{lat: number, lng: number} | null>(null);
  const prevHeadingRef = useRef<number | null>(null);

  const setTracking = (val: boolean) => {
    setIsTrackingLocation(val);
    isTrackingRef.current = val;
  };

  const handleLocateUser = (isManualClick = false, isInitial = false) => {
    if ('geolocation' in navigator) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      
      setTracking(true);

      if (isManualClick) {
        showToast('Atualizando localização em tempo real...');

        // Request iOS 13+ device orientation permissions
        if (typeof window !== 'undefined' && window.DeviceOrientationEvent && typeof (window.DeviceOrientationEvent as any).requestPermission === 'function') {
          (window.DeviceOrientationEvent as any).requestPermission()
            .then((permissionState: string) => {
              if (permissionState === 'granted') {
                // permission granted
              }
            })
            .catch(console.error);
        }

        // Force an immediate fresh high-accuracy GPS fix with zero cache age
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const realLat = position.coords.latitude;
            const realLng = position.coords.longitude;
            const realHeading = position.coords.heading ?? prevHeadingRef.current;

            prevLocRef.current = { lat: realLat, lng: realLng };
            if (realHeading !== null && !isNaN(realHeading)) {
              prevHeadingRef.current = realHeading;
            }

            const loc = {
              lat: realLat,
              lng: realLng,
              heading: realHeading
            };

            setUserLocation(loc);
            setFocusLocationTrigger({
              lat: realLat,
              lng: realLng,
              zoom: 19,
              timestamp: Date.now()
            });
            showToast('Centralizado na sua localização real');
          },
          (error) => {
            console.warn('Direct GPS query error:', error);
            if (error.code === 1) { // PERMISSION_DENIED
              showToast('GPS Bloqueado! Vá nas Configurações do seu Celular > Aplicativos > VoltaLá > Permissões e ative o Local.');
            } else if (userLocation) {
              setFocusLocationTrigger({
                lat: userLocation.lat,
                lng: userLocation.lng,
                zoom: 18,
                timestamp: Date.now()
              });
            }
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
        );
      }

      const startWatching = (highAccuracy: boolean) => {
        watchIdRef.current = navigator.geolocation.watchPosition(
          (position) => {
            const newLat = position.coords.latitude;
            const newLng = position.coords.longitude;
            let newHeading = position.coords.heading;

            // Manually calculate heading if device doesn't provide it, but user is moving
            if ((newHeading === null || isNaN(newHeading)) && prevLocRef.current) {
              const lat1 = prevLocRef.current.lat * (Math.PI / 180);
              const lng1 = prevLocRef.current.lng * (Math.PI / 180);
              const lat2 = newLat * (Math.PI / 180);
              const lng2 = newLng * (Math.PI / 180);
              const dLng = lng2 - lng1;

              const dist = Math.hypot(lat2 - lat1, dLng);
              if (dist > 0.00005) { // Only update heading if moved a tiny bit to avoid jitter
                const y = Math.sin(dLng) * Math.cos(lat2);
                const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
                const brng = Math.atan2(y, x);
                newHeading = (brng * 180 / Math.PI + 360) % 360;
              } else {
                newHeading = prevHeadingRef.current;
              }
            } else if (newHeading === null || isNaN(newHeading)) {
              newHeading = prevHeadingRef.current;
            }

            if (newHeading !== null && !isNaN(newHeading)) {
              prevHeadingRef.current = newHeading;
            }

            const isFirstAcquisition = !prevLocRef.current;
            prevLocRef.current = { lat: newLat, lng: newLng };

            const loc = {
              lat: newLat,
              lng: newLng,
              heading: newHeading
            };
            
            setUserLocation((prev) => {
              if (loc.heading === null && prev && prev.heading !== null) {
                loc.heading = prev.heading;
              }
              return loc;
            });

            if (isFirstAcquisition) {
              setFocusLocationTrigger({
                lat: loc.lat,
                lng: loc.lng,
                zoom: 18,
                timestamp: Date.now()
              });
            }
          },
          (error) => {
            // GeolocationPositionError handling (1: PERMISSION_DENIED, 2: POSITION_UNAVAILABLE, 3: TIMEOUT)
            if (error && error.code === 1) { // PERMISSION_DENIED
              if (isManualClick) {
                showToast('GPS Bloqueado! Vá nas Configurações do seu Celular > Aplicativos > VoltaLá > Permissões e ative o Local.');
              }
              setTracking(false);
            } else if (highAccuracy) {
              // Fallback to standard accuracy without logging fatal errors
              startWatching(false);
            } else {
              // Non-blocking background signal noise - preserve last valid coordinates
              if (isManualClick) {
                showToast('Aguardando sinal de GPS mais preciso...');
              }
            }
          },
          { enableHighAccuracy: highAccuracy, timeout: highAccuracy ? 10000 : 20000, maximumAge: 5000 }
        );
      };

      startWatching(true);
    } else {
      if (isManualClick) {
        showToast('Geolocalização não é suportada pelo seu navegador.');
      }
    }
  };

  useEffect(() => {
    handleLocateUser(false, true);
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  const handleQuickSave = (place: any) => {
    const existingIndex = savedPlaces.findIndex(
      (p) => 
        (place.placeId && p.id === place.placeId) ||
        (p.lat === place.lat && p.lng === place.lng)
    );

    if (existingIndex >= 0) {
      showToast(`Local "${place.name}" já está salvo!`);
      return;
    }

    const newPlace: SavedPlace = {
      id: place.placeId || `pin-${Date.now()}`,
      name: place.name,
      address: place.address || 'Local alfinetado no mapa',
      lat: place.lat,
      lng: place.lng,
      category: 'Outros', // Default category for quick save
      rating: place.rating,
      userRatingsTotal: place.userRatingsTotal,
      phoneNumber: place.phoneNumber,
      website: place.website,
      photoUrl: place.photoUrl,
      notes: '',
      priceLevel: place.priceLevel,
      peakHours: place.peakHours,
      openingHours: place.openingHours,
      googleMapsUri: place.googleMapsUri,
      createdAt: new Date().toISOString(),
    };
    setSavedPlaces([newPlace, ...savedPlaces]);
    sendAppNotification('Local Salvo no VoltaLá 📍', {
      body: `Local "${newPlace.name}" salvo rapidamente nos seus favoritos!`
    }).catch(console.error);
    showToast(`Local "${newPlace.name}" salvo rapidamente!`);
  };

  // Handle saving or updating place from modal
  const handleSavePlace = ({ name, category, notes, customPhotos, rating, priceLevel }: { name: string; category: PlaceCategory; notes: string; customPhotos?: string[]; rating?: number; priceLevel?: string }) => {
    if (!selectedPlaceToView) return;

    const existingIndex = savedPlaces.findIndex(
      (p) => 
        (selectedPlaceToView.placeId && p.id === selectedPlaceToView.placeId) ||
        (p.lat === selectedPlaceToView.lat && p.lng === selectedPlaceToView.lng)
    );

    if (existingIndex >= 0) {
      // Update existing
      const updated = [...savedPlaces];
      updated[existingIndex] = {
        ...updated[existingIndex],
        category,
        notes,
        name,
        customPhotos,
        rating: rating || updated[existingIndex].rating,
        priceLevel: priceLevel || updated[existingIndex].priceLevel,
        address: selectedPlaceToView.address,
      };
      setSavedPlaces(updated);
      sendAppNotification('Local Atualizado 📍', {
        body: `Local "${name}" atualizado nos seus favoritos!`
      }).catch(console.error);
      showToast(`Local "${name}" atualizado nos favoritos!`);
    } else {
      // Add new
      const newPlace: SavedPlace = {
        id: selectedPlaceToView.placeId || `pin-${Date.now()}`,
        name,
        address: selectedPlaceToView.address || 'Local alfinetado no mapa',
        lat: selectedPlaceToView.lat,
        lng: selectedPlaceToView.lng,
        category,
        rating: rating || selectedPlaceToView.rating,
        userRatingsTotal: selectedPlaceToView.userRatingsTotal,
        phoneNumber: selectedPlaceToView.phoneNumber,
        website: selectedPlaceToView.website,
        photoUrl: selectedPlaceToView.photoUrl,
        notes,
        customPhotos,
        priceLevel: priceLevel || selectedPlaceToView.priceLevel,
        peakHours: selectedPlaceToView.peakHours,
        openingHours: selectedPlaceToView.openingHours,
        googleMapsUri: selectedPlaceToView.googleMapsUri,
        createdAt: new Date().toISOString(),
      };
      setSavedPlaces([newPlace, ...savedPlaces]);
      sendAppNotification('Local Salvo no VoltaLá 📍', {
        body: `Local "${name}" foi salvo nos seus favoritos!`
      }).catch(console.error);
      showToast(`Local "${newPlace.name}" salvo como ${category}!`);
    }
    setSelectedPlaceToView(null);
  };

  const handleDeletePlace = (id: string) => {
    setSavedPlaces(savedPlaces.filter((p) => p.id !== id));
    showToast('Local removido dos favoritos.');
  };

  // Handle map click to pin custom location with precise address mapping across all SP zones
  const handleMapClickToAdd = (latLng: { lat: number; lng: number; exactAddress?: string }) => {
    setTracking(false);
    setPendingPin({ lat: latLng.lat, lng: latLng.lng, exactAddress: latLng.exactAddress });
  };

  const processPendingPinConfirm = (latLng: { lat: number; lng: number; exactAddress?: string }) => {
    // First, check if clicked coordinate is close to any real known establishment in SP (< ~0.007 deg ~ 700m)
    const closestReal = REAL_SP_ESTABLISHMENTS.reduce((best, est) => {
      const dist = Math.hypot(est.lat - latLng.lat, est.lng - latLng.lng);
      if (!best || dist < best.dist) {
        return { est, dist };
      }
      return best;
    }, null as { est: typeof REAL_SP_ESTABLISHMENTS[0]; dist: number } | null);

    if (closestReal && closestReal.dist < 0.008) {
      const est = closestReal.est;
      const hash = Math.abs(Math.floor((latLng.lat + latLng.lng) * 100000));
      setSelectedPlaceToView({
        name: est.name,
        address: latLng.exactAddress || est.address,
        lat: latLng.lat,
        lng: latLng.lng,
        rating: est.rating,
        userRatingsTotal: (hash % 300) + 50,
        phoneNumber: `+55 11 3${(hash % 900) + 100}-${(hash % 9000) + 1000}`,
        website: 'https://maps.google.com',
        priceLevel: est.price,
        photoUrl: undefined,
        peakHours: 'Pico das 12h00 às 14h00 e 19h00 às 22h00',
        openingHours: [
          'segunda-feira: 08:00 – 22:00',
          'terça-feira: 08:00 – 22:00',
          'quarta-feira: 08:00 – 22:00',
          'quinta-feira: 08:00 – 22:00',
          'sexta-feira: 08:00 – 23:00',
          'sábado: 08:00 – 23:00',
          'domingo: 09:00 – 20:00'
        ],
        googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${latLng.lat},${latLng.lng}`,
      });
      return;
    }

    let address = latLng.exactAddress;

    if (!address) {
      // Determine zone based on coordinates across São Paulo
      const lat = latLng.lat;
      const lng = latLng.lng;

      let neighborhood = 'São Paulo - SP';
      let streets = ['Rua Augusta', 'Alameda Santos', 'Rua da Consolação', 'Avenida Paulista', 'Rua Bela Cintra'];

      if (lat > -23.56 && lng > -46.54) {
        neighborhood = 'Cidade Patriarca / Zona Leste, São Paulo - SP';
        streets = ['R. Palmeiras dos Índios', 'Rua Itinguçu', 'Av. Calim Eid', 'Rua Colatina', 'Rua Samuel Rubli', 'Rua Manuel Leiroz'];
      } else if (lng < -46.68) {
        neighborhood = 'Pinheiros / Vila Madalena, São Paulo - SP';
        streets = ['Rua Fradique Coutinho', 'Rua dos Pinheiros', 'Rua Aspicuelta', 'Rua Fidalga', 'Rua Cardeal Arcoverde'];
      } else if (lat < -23.58) {
        neighborhood = 'Vila Mariana / Moema, São Paulo - SP';
        streets = ['Rua Domingos de Morais', 'Avenida Ibirapuera', 'Rua Vergueiro', 'Rua Sena Madureira', 'Av. Brigadeiro Luís Antônio'];
      } else if (lat > -23.52) {
        neighborhood = 'Santana / Zona Norte, São Paulo - SP';
        streets = ['Rua Voluntários da Pátria', 'Avenida Cruzeiro do Sul', 'Rua Conselheiro Moreira de Barros', 'Rua Duarte de Azevedo'];
      } else {
        neighborhood = 'Paulista / Jardins / Centro, São Paulo - SP';
        streets = ['Avenida Paulista', 'Rua Augusta', 'Alameda Santos', 'Rua da Consolação', 'Rua Oscar Freire', 'Rua Frei Caneca'];
      }

      const hash = Math.abs(Math.floor((lat * lng) * 1000000));
      const street = streets[hash % streets.length];
      const number = (hash % 900) + 15;
      address = `${street}, ${number} - ${neighborhood}`;
    }

    const hash = Math.abs(Math.floor((latLng.lat + latLng.lng) * 100000));
    const types = [
      { category: 'Outros', price: 'Preço variado' },
      { category: 'Outros', price: 'Preço variado' },
    ];

    const placeType = types[hash % types.length];

    setIsPinningMode(false);
    setSelectedPlaceToView({
      name: '',
      address: address,
      lat: latLng.lat,
      lng: latLng.lng,
      rating: Number((4.5 + (hash % 5) * 0.1).toFixed(1)),
      userRatingsTotal: (hash % 280) + 45,
      phoneNumber: '',
      website: '',
      priceLevel: placeType.price,
      photoUrl: undefined, 
      peakHours: 'Pico das 12h00 às 14h00 e 19h00 às 22h00',
      openingHours: [
        'segunda-feira: 08:00 – 18:00',
        'terça-feira: 08:00 – 18:00',
        'quarta-feira: 08:00 – 18:00',
        'quinta-feira: 08:00 – 18:00',
        'sexta-feira: 08:00 – 18:00',
        'sábado: 08:00 – 14:00',
        'domingo: Fechado'
      ],
      googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${latLng.lat},${latLng.lng}`,
    });
  };

  // Find if currently selected place is already saved
  const existingSaved = selectedPlaceToView
    ? savedPlaces.find(
        (p) =>
          (selectedPlaceToView.placeId && p.id === selectedPlaceToView.placeId) ||
          (p.lat === selectedPlaceToView.lat && p.lng === selectedPlaceToView.lng)
      )
    : undefined;

  return (
    <div className="relative w-full h-screen overflow-hidden font-sans bg-slate-100">
      {/* Header with Search and Navigation */}
      {!isStreetViewActive && !navigationTarget && (
        <Header
          isTrackingLocation={isTrackingLocation}
          onLocateUser={() => handleLocateUser(true)}
          onResetNorth={() => {
            setResetNorthTrigger(Date.now());
            showToast('Mapa e bússola alinhados para o Norte');
          }}
          mapHeading={compassHeading ?? userLocation?.heading ?? 0}
          savedCount={savedPlaces.length}
          onOpenSaved={() => setIsSavedSidebarOpen(true)}
          onOpenProximityList={() => setIsProximityModalOpen(true)}
          onOpenRadar={() => setIsRadarModalOpen(true)}
          radarConfig={radarConfig}
          radarDetectedCount={radarDetectedPlaces.length}
          onTurnOffRadar={() => {
            handleUpdateRadarConfig({ ...radarConfig, isActive: false });
          }}
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (searchAnchor) setTracking(false);
          }}
          onSearchSubmit={() => {
            setSearchSubmitTrigger((n) => n + 1);
            if (searchAnchor) setTracking(false);
          }}
          searchRadiusMeters={searchRadius}
          onSearchRadiusChange={handleSearchRadiusChange}
          onFilterClick={handleFilterClick}
          categories={categories}
          onOpenSettings={() => setIsSettingsOpen(true)}
          isPinningMode={isPinningMode}
          searchAnchor={searchAnchor}
          onClearSearchAnchor={() => {
            setSearchAnchor(null);
            setTracking(true);
            const center = userLocation || { lat: -23.5505, lng: -46.6333 };
            setFocusLocationTrigger({
              lat: center.lat,
              lng: center.lng,
              zoom: searchQuery ? getZoomForRadius(searchRadius) : 17,
              timestamp: Date.now()
            });
            showToast('Busca restaurada para sua localização GPS.');
          }}
          onOpenAddCustomPin={() => {
            const nextPinning = !isPinningMode;
            setIsPinningMode(nextPinning);
            if (nextPinning) {
              setTracking(false);
              showToast('Modo Alfinete Ativado! Toque em qualquer lugar do mapa para alfinetar.');
            } else {
              showToast('Modo Alfinete Desativado.');
            }
          }}
        />
      )}

      {/* Floating Pinning Mode Hint */}
      <AnimatePresence>
        {isPinningMode && (
          <motion.div 
            initial={{ opacity: 0, y: -20, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: -20, x: '-50%' }}
            className="absolute top-24 sm:top-28 left-1/2 z-40 pointer-events-none"
          >
            <div className="bg-emerald-600 text-white px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2.5 border-2 border-white/30 backdrop-blur-md">
              <div className="relative">
                <div className="w-2.5 h-2.5 bg-white rounded-full animate-ping absolute" />
                <div className="w-2.5 h-2.5 bg-white rounded-full relative z-10" />
              </div>
              <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest">Toque no mapa para salvar local</span>
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPinningMode(false);
                }}
                className="pointer-events-auto ml-1 p-0.5 hover:bg-white/20 rounded-full transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Map Component */}
      <MapComponent
        savedPlaces={savedPlaces}
        searchQuery={searchQuery}
        userLocation={userLocation}
        mapHeading={
          navigationTarget
            ? (userLocation?.heading ?? compassHeading ?? 0)
            : (compassHeading ?? userLocation?.heading ?? 0)
        }
        isTrackingLocation={isTrackingLocation}
        resetNorthTrigger={resetNorthTrigger}
        navigationTarget={navigationTarget}
        onStopNavigation={() => {
          setNavigationTarget(null);
          setIsSimulatingDrive(false);
        }}
        selectedCategoryFilter={selectedCategoryFilter}
        onZoomChange={setCurrentMapZoom}
        onSelectPlaceToView={(place) => {
          setTracking(false);
          setIsPinningMode(false);
          setSelectedPlaceToView(place);
          setFocusLocationTrigger({
            lat: place.lat,
            lng: place.lng,
            zoom: 19,
            timestamp: Date.now()
          });
        }}
        activeSelectedPlace={selectedPlaceToView}
        onClearActiveSelect={() => {
          setSelectedPlaceToView(null);
          if (searchQuery) {
            const center = searchAnchor || userLocation || { lat: -23.5505, lng: -46.6333 };
            setFocusLocationTrigger({
              lat: center.lat,
              lng: center.lng,
              zoom: getZoomForRadius(searchRadius),
              timestamp: Date.now()
            });
            if (!searchAnchor) setTracking(true);
          } else if (!searchAnchor && userLocation) {
            setTracking(true);
            setFocusLocationTrigger({
              lat: userLocation.lat,
              lng: userLocation.lng,
              timestamp: Date.now()
            });
          }
        }}
        isPinningMode={isPinningMode}
        onMapClickToAdd={handleMapClickToAdd}
        searchResults={searchResults}
        onSearchResultsUpdate={(results) => setSearchResults(results)}
        isDemoMode={isDemoMode}
        onEnableDemo={() => setIsDemoMode(true)}
        focusLocationTrigger={focusLocationTrigger}
        pendingPin={pendingPin}
        onPendingPinDragEnd={(latLng) => setPendingPin({ lat: latLng.lat, lng: latLng.lng })}
        onPendingPinResolvedAddress={(latLng, address) =>
          setPendingPin((prev) =>
            prev && prev.lat === latLng.lat && prev.lng === latLng.lng
              ? { ...prev, exactAddress: address }
              : prev
          )
        }
        searchAnchor={searchAnchor}
        onSearchAnchorDragEnd={(latLng) => {
          setSearchAnchor({ lat: latLng.lat, lng: latLng.lng });
          setTracking(false);
        }}
        onSearchAnchorResolvedLabel={(latLng, label) =>
          setSearchAnchor((prev) =>
            prev && prev.lat === latLng.lat && prev.lng === latLng.lng
              ? { ...prev, label }
              : prev
          )
        }
        onMapDragStart={() => setTracking(false)}
        onRecenter={() => {
          setTracking(true);
          handleLocateUser(true, false);
        }}
        onLocateUser={() => {
          setTracking(true);
          handleLocateUser(true, false);
        }}
        onStreetViewChange={setIsStreetViewActive}
        onMapHeadingChange={(heading) => {
          const normalized = ((Math.round(heading) % 360) + 360) % 360;
          setCompassHeading(normalized);
        }}
        radarConfig={radarConfig}
        onOpenRadar={() => setIsRadarModalOpen(true)}
        searchRadiusMeters={searchRadius}
        searchSubmitTrigger={searchSubmitTrigger}
        showToast={showToast}
      />

      {/* Saved Places Sidebar */}
      <SavedPlacesSidebar
        isOpen={isSavedSidebarOpen}
        onClose={() => {
          setIsSavedSidebarOpen(false);
          if (!searchAnchor && !selectedPlaceToView) {
            setTracking(true);
          }
        }}
        savedPlaces={savedPlaces}
        onSelectPlace={(place) => {
          setTracking(false);
          setSelectedPlaceToView(place);
          setFocusLocationTrigger({
            lat: place.lat,
            lng: place.lng,
            zoom: 19,
            timestamp: Date.now()
          });
        }}
        onEditPlace={(place) => {
          setTracking(false);
          setSelectedPlaceToView(place);
        }}
        onDeletePlace={handleDeletePlace}
        userLocation={userLocation}
        categories={categories}
      />

      {/* Settings Modal */}
      {isSettingsOpen && (
        <SettingsModal
          onClose={() => setIsSettingsOpen(false)}
          categories={categories}
          setCategories={setCategories}
          savedPlaces={savedPlaces}
          setSavedPlaces={setSavedPlaces}
          radarConfig={radarConfig}
          setRadarConfig={setRadarConfig}
        />
      )}

      {/* Place Detail & Save Modal */}
      {selectedPlaceToView && (
        <PlaceDetailModal
          place={selectedPlaceToView}
          onClose={() => {
            setSelectedPlaceToView(null);
            if (!isSavedSidebarOpen && searchResults.length > 0) {
              setIsProximityModalOpen(true);
            }
            if (searchQuery) {
              const center = searchAnchor || userLocation || { lat: -23.5505, lng: -46.6333 };
              setFocusLocationTrigger({
                lat: center.lat,
                lng: center.lng,
                zoom: getZoomForRadius(searchRadius),
                timestamp: Date.now()
              });
              if (!searchAnchor) setTracking(true);
            } else if (!searchAnchor) {
              setTracking(true);
              if (userLocation) {
                setFocusLocationTrigger({
                  lat: userLocation.lat,
                  lng: userLocation.lng,
                  timestamp: Date.now()
                });
              }
            }
          }}
          onSave={handleSavePlace}
          existingSaved={existingSaved}
          userLocation={userLocation}
          categories={categories}
          onPinFromStreetView={handleMapClickToAdd}
          onAddCategory={(cat) => {
            if (!categories.includes(cat)) {
              setCategories([...categories, cat]);
            }
          }}
          onNavigate={() => {
            const destLat = Number(selectedPlaceToView.lat);
            const destLng = Number(selectedPlaceToView.lng);
            if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
              showToast('Coordenadas inválidas para este local.');
              return;
            }
            sendAppNotification('Navegação Iniciada 🧭', {
              body: `Navegando em tempo real até "${selectedPlaceToView.name || 'Destino'}"`
            }).catch(console.error);
            setIsSimulatingDrive(false);
            setIsPinningMode(false);
            setPendingPin(null);
            setSearchAnchor(null);
            setNavigationTarget({ lat: destLat, lng: destLng });
            setSelectedPlaceToView(null);
            setIsSavedSidebarOpen(false);
            setIsProximityModalOpen(false);
            setTracking(true);
            if (!userLocation) {
              handleLocateUser(false, false);
              setFocusLocationTrigger({
                lat: destLat,
                lng: destLng,
                zoom: 18,
                timestamp: Date.now()
              });
            }
            showToast('Navegação em tempo real iniciada');
          }}
          onOpenWebsite={setInAppBrowserUrl}
        />
      )}

      {/* In-App Browser Modal */}
      {inAppBrowserUrl && (
        <InAppBrowser 
          url={inAppBrowserUrl} 
          onClose={() => setInAppBrowserUrl(null)} 
        />
      )}

      {/* Pending Pin Confirmation */}
      {pendingPin && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] bg-white shadow-2xl rounded-3xl p-4 sm:p-5 w-[92%] max-w-sm border border-slate-100 flex flex-col gap-3.5 animate-slideUp">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 bg-indigo-100 rounded-full flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-indigo-600" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-slate-800 text-base leading-tight truncate">
                  {pendingPin.exactAddress || 'Local Alfinetado'}
                </h3>
                <p className="text-xs text-slate-500 leading-tight mt-0.5">
                  Arraste o marcador para ajustar e escolha uma ação.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingPin(null)}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors shrink-0 cursor-pointer"
              title="Cancelar alfinete"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                const anchor: SearchAnchor = {
                  lat: pendingPin.lat,
                  lng: pendingPin.lng,
                  label: pendingPin.exactAddress,
                };
                setSearchAnchor(anchor);
                setPendingPin(null);
                setIsPinningMode(false);
                setTracking(false);
                setFocusLocationTrigger({
                  lat: anchor.lat,
                  lng: anchor.lng,
                  zoom: getZoomForRadius(searchRadius),
                  timestamp: Date.now(),
                });
                if (searchQuery) {
                  setSearchSubmitTrigger((n) => n + 1);
                }
                showToast('Área de busca fixada! Escolha uma categoria ou digite o que procura.');
              }}
              className="flex-1 py-2.5 px-3 rounded-2xl font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors text-xs sm:text-sm shadow-lg shadow-indigo-500/20 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>Buscar aqui</span>
            </button>
            <button
              type="button"
              onClick={() => {
                processPendingPinConfirm(pendingPin);
                setPendingPin(null);
              }}
              className="flex-1 py-2.5 px-3 rounded-2xl font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Bookmark className="w-4 h-4 shrink-0 text-blue-600" />
              <span>Salvar local</span>
            </button>
          </div>
        </div>
      )}

      {/* Proximity List Modal for Searched Places */}
      <SearchProximityListModal
        isOpen={isProximityModalOpen}
        onClose={() => setIsProximityModalOpen(false)}
        searchResults={searchResults}
        userLocation={userLocation}
        searchAnchor={searchAnchor}
        searchRadiusMeters={searchRadius}
        onRadiusChange={handleSearchRadiusChange}
        searchQuery={searchQuery}
        onSelectPlace={(place) => {
          setTracking(false);
          setSelectedPlaceToView(place);
          setFocusLocationTrigger({
            lat: place.lat,
            lng: place.lng,
            zoom: 19,
            timestamp: Date.now()
          });
        }}
        onNavigate={(place) => {
          const destLat = Number(place.lat);
          const destLng = Number(place.lng);
          if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
            showToast('Coordenadas inválidas para este local.');
            return;
          }
          sendAppNotification('Navegação Iniciada 🧭', {
            body: `Navegando em tempo real até "${place.name || 'Destino'}"`
          }).catch(console.error);
          setIsSimulatingDrive(false);
          setIsPinningMode(false);
          setPendingPin(null);
          setSearchAnchor(null);
          setNavigationTarget({ lat: destLat, lng: destLng });
          setSelectedPlaceToView(null);
          setIsProximityModalOpen(false);
          setTracking(true);
          if (!userLocation) {
            handleLocateUser(false, false);
            setFocusLocationTrigger({
              lat: destLat,
              lng: destLng,
              zoom: 18,
              timestamp: Date.now()
            });
          }
          showToast('Navegação em tempo real iniciada');
        }}
        onOpenRadar={() => setIsRadarModalOpen(true)}
      />

      {/* Radar Configuration & Discovered Places Modal */}
      {isRadarModalOpen && (
        <RadarModal
          isOpen={isRadarModalOpen}
          onClose={() => setIsRadarModalOpen(false)}
          radarConfig={radarConfig}
          onUpdateRadarConfig={handleUpdateRadarConfig}
          detectedPlaces={radarDetectedPlaces.map(p => ({
            place: p,
            distanceMeters: userLocation ? getDistanceMeters(userLocation.lat, userLocation.lng, p.lat, p.lng) : 500
          }))}
          onSelectPlace={(place) => {
            setIsRadarModalOpen(false);
            setTracking(false);
            setSelectedPlaceToView(place);
            setFocusLocationTrigger({
              lat: place.lat,
              lng: place.lng,
              zoom: 19,
              timestamp: Date.now(),
            });
          }}
          onNavigate={(place) => {
            const destLat = Number(place.lat);
            const destLng = Number(place.lng);
            if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
              showToast('Coordenadas inválidas para este local.');
              return;
            }
            setIsRadarModalOpen(false);
            sendAppNotification('Navegação Iniciada 🧭', {
              body: `Navegando em tempo real até "${place.name || 'Destino'}"`
            }).catch(console.error);
            setIsSimulatingDrive(false);
            setIsPinningMode(false);
            setPendingPin(null);
            setSearchAnchor(null);
            setNavigationTarget({ lat: destLat, lng: destLng });
            setSelectedPlaceToView(null);
            setTracking(true);
            if (!userLocation) {
              handleLocateUser(false, false);
              setFocusLocationTrigger({
                lat: destLat,
                lng: destLng,
                zoom: 18,
                timestamp: Date.now(),
              });
            }
            showToast(`Navegando até ${place.name}`);
          }}
        />
      )}

      {/* Automatic Proximity Radar Alert Pop-up */}
      {activeRadarAlert && (
        <RadarAlertPopup
          alert={activeRadarAlert}
          detectedPlaces={radarDetectedPlaces.map(p => ({
            place: p,
            distanceMeters: userLocation ? getDistanceMeters(userLocation.lat, userLocation.lng, p.lat, p.lng) : 500
          }))}
          onClose={() => setActiveRadarAlert(null)}
          onViewDetails={(place) => {
            setActiveRadarAlert(null);
            setTracking(false);
            setSelectedPlaceToView(place);
            setFocusLocationTrigger({
              lat: place.lat,
              lng: place.lng,
              zoom: 19,
              timestamp: Date.now(),
            });
          }}
          onNavigate={(place) => {
            const destLat = Number(place.lat);
            const destLng = Number(place.lng);
            if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
              showToast('Coordenadas inválidas para este local.');
              return;
            }
            setActiveRadarAlert(null);
            sendAppNotification('Navegação Iniciada 🧭', {
              body: `Navegando em tempo real até "${place.name || 'Destino'}"`
            }).catch(console.error);
            setIsSimulatingDrive(false);
            setIsPinningMode(false);
            setPendingPin(null);
            setSearchAnchor(null);
            setNavigationTarget({ lat: destLat, lng: destLng });
            setSelectedPlaceToView(null);
            setTracking(true);
            if (!userLocation) {
              handleLocateUser(false, false);
              setFocusLocationTrigger({
                lat: destLat,
                lng: destLng,
                zoom: 18,
                timestamp: Date.now(),
              });
            }
            showToast(`Navegando até ${place.name}`);
          }}
        />
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div 
          onClick={() => setToastMessage(null)}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 backdrop-blur-md border border-slate-700 cursor-pointer active:scale-95 transition-transform"
          title="Toque para fechar"
        >
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
          <span className="text-sm font-medium">{toastMessage}</span>
          <span className="text-xs text-slate-400 ml-1">✕</span>
        </div>
      )}
    </div>
  );
}
