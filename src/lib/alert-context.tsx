"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
  useCallback,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  fetchVolcanoes,
  fetchBMKG,
  haversineKm,
  levelFromEarthquake,
  Volcano,
  Earthquake,
} from "./live-api";
import { reverseGeocode } from "./place-name";
import { useSmartPolling } from "./use-smart-polling";
import {
  getZone,
  computeElevatedHazards,
  minHazardKm,
  getNearestVolcano,
  getNearestEarthquake,
  computeSirenSig,
  Nearest,
} from "./zones";
import { playEmergencySiren, stopEmergencySiren } from "./siren";

export type AlertLevel = 1 | 2 | 3 | 4;

export interface AlertLevelConfig {
  level: AlertLevel;
  label: string;
  shortLabel: string;
  color: string;
  glow: string;
  recommendation: string;
  evacuationCue?: string;
}

export const ALERT_LEVELS: Record<AlertLevel, AlertLevelConfig> = {
  1: {
    level: 1,
    label: "Normal",
    shortLabel: "Normal",
    color: "#22d3ee",
    glow: "rgba(34, 211, 238, 0.35)",
    recommendation:
      "Kondisi gunung api normal. Warga dapat beraktivitas seperti biasa. Tetap pantau info terbaru dari petugas kebencanaan.",
  },
  2: {
    level: 2,
    label: "Waspada",
    shortLabel: "Waspada",
    color: "#facc15",
    glow: "rgba(250, 204, 21, 0.35)",
    recommendation:
      "Ada peningkatan aktivitas di sekitar gunung api. Warga sebaiknya tidak mendekati kawah dan waspada terhadap abu vulkanik.",
  },
  3: {
    level: 3,
    label: "Siaga",
    shortLabel: "Siaga",
    color: "#fb923c",
    glow: "rgba(251, 146, 60, 0.35)",
    recommendation:
      "Kemungkinan letusan semakin besar. Warga yang tinggal dekat gunung disarankan bersiap evakuasi sesuai arahan petugas.",
    evacuationCue: "Bersiap evakuasi",
  },
  4: {
    level: 4,
    label: "Awas",
    shortLabel: "Awas",
    color: "#ef4444",
    glow: "rgba(239, 68, 68, 0.55)",
    recommendation:
      "Erupsi besar mengancam permukiman. Segera evakuasi ke tempat aman sesuai arahan petugas!",
    evacuationCue: "SEGERA EVAKUASI",
  },
};

export const DEFAULT_CENTER: [number, number] = [-2.5489, 118.0149];

interface UserLocation {
  lat: number;
  lon: number;
}

/** Lokasi pantauan bebas — tempat tinggal pengguna atau titik mana pun
    yang dipilih lewat pencarian peta (desa/kecamatan/kota, bebas). */
export interface WatchedPlace {
  id: string;
  name: string;
  parentName?: string;
  lat: number;
  lon: number;
}

interface AlertContextValue {
  alertLevel: AlertLevel;
  setAlertLevel: (level: AlertLevel) => void;
  alertConfig: AlertLevelConfig;
  audioEnabled: boolean;
  setAudioEnabled: (enabled: boolean) => void;
  userLocation: UserLocation | null;
  userPlaceName: string | null;
  locationError: string | null;
  requestUserLocation: () => void;
  userDistanceKm: number | null;
  userZone: string | null;
  isInDangerZone: boolean;
  isInKrb3: boolean;
  watchedPlace: WatchedPlace | null;
  setWatchedPlace: (place: WatchedPlace | null) => void;
  disasterCenter: [number, number];
  nearestVolcano: Nearest<Volcano> | null;
  nearestVolcanoToUser: Nearest<Volcano> | null;
  nearestEarthquake: Nearest<Earthquake> | null;
  monitoredZone: string | null;
  monitoredInDanger: boolean;
  userHazardKm: number | null;
  volcanoes: Volcano[];
  earthquakes: Earthquake[];
  latestEarthquake: Earthquake | null;
  dataUpdatedAt: string | null;
}

const AlertContext = createContext<AlertContextValue | undefined>(undefined);

const STORAGE_KEY = "wasspada-lokasi";
/* Kunci localStorage versi lama — dipakai sekali untuk memindahkan lokasi
   pantauan tersimpan pengguna lama ke kunci baru. */
const LEGACY_STORAGE_KEY = "wasspada-kelurahan";
const LOKASI_EVENT = "wsp-lokasi-changed";

/* Store eksternal untuk lokasi pantauan tersimpan — hydration-safe karena
   server selalu mengembalikan null lalu React re-render di client. */
let lokasiRaw: string | null | undefined;
let lokasiCache: WatchedPlace | null = null;

function getLokasiSnapshot(): WatchedPlace | null {
  const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (legacy && !localStorage.getItem(STORAGE_KEY)) {
    localStorage.setItem(STORAGE_KEY, legacy);
  }
  if (legacy) localStorage.removeItem(LEGACY_STORAGE_KEY);

  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === lokasiRaw) return lokasiCache;
  lokasiRaw = raw;
  if (!raw) {
    lokasiCache = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as (WatchedPlace & {
      name_local?: string;
      parent_name_local?: string;
    }) | null;
    lokasiCache =
      parsed?.lat != null && parsed?.lon != null
        ? {
            id: parsed.id || `place-${parsed.lat},${parsed.lon}`,
            name: parsed.name || parsed.name_local || "Lokasi",
            parentName: parsed.parentName || parsed.parent_name_local,
            lat: parsed.lat,
            lon: parsed.lon,
          }
        : null;
  } catch {
    lokasiCache = null;
  }
  return lokasiCache;
}

function getServerLokasiSnapshot(): WatchedPlace | null {
  return null;
}

function subscribeLokasi(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(LOKASI_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(LOKASI_EVENT, cb);
  };
}

export function AlertProvider({ children }: { children: ReactNode }) {
  const [alertLevel, setAlertLevelState] = useState<AlertLevel>(1);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [userPlaceName, setUserPlaceName] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const watchedPlace = useSyncExternalStore(
    subscribeLokasi,
    getLokasiSnapshot,
    getServerLokasiSnapshot
  );
  const [nearestVolcano, setNearestVolcano] =
    useState<Nearest<Volcano> | null>(null);
  const [nearestEarthquake, setNearestEarthquake] =
    useState<Nearest<Earthquake> | null>(null);
  const [volcanoes, setVolcanoes] = useState<Volcano[]>([]);
  const [earthquakes, setEarthquakes] = useState<Earthquake[]>([]);
  const [latestEarthquake, setLatestEarthquake] = useState<Earthquake | null>(
    null
  );
  const [dataUpdatedAt, setDataUpdatedAt] = useState<string | null>(null);
  const didMount = useRef(false);

  const disasterCenter: [number, number] = watchedPlace
    ? [watchedPlace.lat, watchedPlace.lon]
    : DEFAULT_CENTER;
  const disasterCenterLat = disasterCenter[0];
  const disasterCenterLon = disasterCenter[1];

  const setWatchedPlace = useCallback((place: WatchedPlace | null) => {
    if (typeof window !== "undefined") {
      if (place) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(place));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
      window.dispatchEvent(new Event(LOKASI_EVENT));
    }
  }, []);

  const setAlertLevel = useCallback((level: AlertLevel) => {
    setAlertLevelState(level);
  }, []);

  const requestUserLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationError("Geolocation tidak didukung di perangkat ini.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        setUserLocation({ lat, lon });
        setLocationError(null);
        /* terjemahkan koordinat GPS → alamat (desa/kecamatan/kota) */
        void reverseGeocode(lat, lon).then((name) => {
          if (name) setUserPlaceName(name);
        });
      },
      () => {
        setLocationError(
          "Gagal mengakses lokasi. Pastikan izin lokasi diaktifkan."
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  const userDistanceKm = userLocation
    ? haversineKm([userLocation.lat, userLocation.lon], disasterCenter)
    : null;

  const elevatedHazards = computeElevatedHazards(volcanoes, earthquakes);
  const userHazardKm = userLocation
    ? minHazardKm([userLocation.lat, userLocation.lon], elevatedHazards)
    : null;
  const monitoredHazardKm = minHazardKm(disasterCenter, elevatedHazards);
  const monitoredZone =
    monitoredHazardKm !== null ? getZone(monitoredHazardKm) : null;
  const monitoredInDanger = monitoredZone === "Zona Merah";
  const isInKrb3 = userHazardKm !== null && userHazardKm <= 3;
  const isInDangerZone = alertLevel === 4 || isInKrb3 || monitoredInDanger;

  /* Zona pengguna dihitung dari jarak ke bahaya yang SEDANG elevated —
     status jujur terhadap ancaman nyata, bukan jarak statis ke lokasi. */
  const userZone =
    userHazardKm !== null ? getZone(userHazardKm) : userLocation ? "Aman" : null;
  const nearestVolcanoToUser = userLocation
    ? getNearestVolcano([userLocation.lat, userLocation.lon], volcanoes)
    : null;

  /* Sirene: bahaya nyata (Awas / zona merah) SELALU bunyi sekali per
     kejadian — walau tombol suara mati. Siaga (level 3) hanya bunyi saat
     suara diaktifkan. Mematikan suara menghentikan bunyi yang sedang
     berjalan dan tidak diulang untuk kejadian yang sama. */
  const sirenSig = computeSirenSig({
    isInDangerZone,
    audioEnabled,
    alertLevel,
    isInKrb3,
    monitoredInDanger,
    quakeStamp: latestEarthquake?.timestamp ?? "",
  });
  const prevSig = useRef("");
  const silencedSig = useRef<string | null>(null);

  const setAudioEnabledWithStop = useCallback((enabled: boolean) => {
    setAudioEnabled(enabled);
    if (enabled) {
      silencedSig.current = null;
    } else {
      silencedSig.current = prevSig.current || null;
      stopEmergencySiren();
    }
  }, []);

  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      prevSig.current = sirenSig;
      return;
    }
    if (sirenSig === prevSig.current) return;
    prevSig.current = sirenSig;
    if (!sirenSig) {
      stopEmergencySiren();
      silencedSig.current = null;
      return;
    }
    if (silencedSig.current === sirenSig) return;
    playEmergencySiren(true);
  }, [sirenSig]);

  const sync = async () => {
    try {
      const [volcanoRes, bmkgRes] = await Promise.all([
        fetchVolcanoes(),
        fetchBMKG(),
      ]);

      const volcanoList = (volcanoRes.error ? [] : volcanoRes.volcanoes) || [];
      const earthquakeList = bmkgRes.error
        ? bmkgRes.felt || []
        : [bmkgRes.latest, ...(bmkgRes.felt || [])].filter(
          (e): e is Earthquake => e != null && e.coordinates != null
        );

      const center: [number, number] = [disasterCenterLat, disasterCenterLon];
      const v = getNearestVolcano(center, volcanoList);
      const e = getNearestEarthquake(center, earthquakeList);

      setVolcanoes(volcanoList);
      setEarthquakes(earthquakeList);
      setLatestEarthquake(bmkgRes.error ? null : bmkgRes.latest);
      setDataUpdatedAt(new Date().toISOString());
      setNearestVolcano(v);
      setNearestEarthquake(e);

      // Hanya ancaman di dekat lokasi pantauan yang menaikkan status —
      // gunung/gempa di seberang Indonesia tidak memicu sirene.
      const volcanoRelevant = v ? v.distanceKm <= 50 : false;
      const quakeRelevant = e ? e.distanceKm <= 300 : false;
      const watchedLevel = volcanoRelevant ? v!.item.level : 1;
      const eqLevel =
        quakeRelevant && e ? levelFromEarthquake(e.item.magnitude || 0) : 1;
      setAlertLevelState(Math.max(watchedLevel, eqLevel) as AlertLevel);
    } catch {
      // ignore sync errors
    }
  };

  useSmartPolling(sync, {
    stableIntervalMs: 300000,
    alertIntervalMs: 60000,
    isAlertActive: alertLevel >= 3,
    refreshKey: `${disasterCenterLat},${disasterCenterLon}`,
  });

  return (
    <AlertContext.Provider
      value={{
        alertLevel,
        setAlertLevel,
        alertConfig: ALERT_LEVELS[alertLevel],
        audioEnabled,
        setAudioEnabled: setAudioEnabledWithStop,
        userLocation,
        userPlaceName,
        locationError,
        requestUserLocation,
        userDistanceKm,
        userZone,
        isInDangerZone,
        isInKrb3,
        watchedPlace,
        setWatchedPlace,
        disasterCenter,
        nearestVolcano,
        nearestVolcanoToUser,
        nearestEarthquake,
        monitoredZone,
        monitoredInDanger,
        userHazardKm,
        volcanoes,
        earthquakes,
        latestEarthquake,
        dataUpdatedAt,
      }}
    >
      {children}
    </AlertContext.Provider>
  );
}

export function useAlert() {
  const context = useContext(AlertContext);
  if (!context) {
    throw new Error("useAlert must be used within AlertProvider");
  }
  return context;
}
