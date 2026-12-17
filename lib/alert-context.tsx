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
  RegionEntity,
} from "./live-api";
import { useSmartPolling } from "./use-smart-polling";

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

interface Nearest<T> {
  item: T;
  distanceKm: number;
}

interface AlertContextValue {
  alertLevel: AlertLevel;
  setAlertLevel: (level: AlertLevel) => void;
  alertConfig: AlertLevelConfig;
  audioEnabled: boolean;
  setAudioEnabled: (enabled: boolean) => void;
  userLocation: UserLocation | null;
  locationError: string | null;
  requestUserLocation: () => void;
  userDistanceKm: number | null;
  userZone: string | null;
  isInDangerZone: boolean;
  isInKrb3: boolean;
  selectedKelurahan: RegionEntity | null;
  setSelectedKelurahan: (entity: RegionEntity | null) => void;
  disasterCenter: [number, number];
  nearestVolcano: Nearest<Volcano> | null;
  nearestEarthquake: Nearest<Earthquake> | null;
  kelurahanZone: string | null;
  kelurahanInDanger: boolean;
  volcanoes: Volcano[];
  earthquakes: Earthquake[];
  latestEarthquake: Earthquake | null;
  dataUpdatedAt: string | null;
}

const AlertContext = createContext<AlertContextValue | undefined>(undefined);

function getZone(distanceKm: number) {
  if (distanceKm <= 3) return "Zona Merah";
  if (distanceKm <= 5) return "Zona Oranye";
  if (distanceKm <= 8) return "Zona Kuning";
  return "Aman";
}

export function playEmergencySiren() {
  if (typeof window === "undefined") return;
  try {
    const audio = new Audio("/sirine.mp3");
    audio.volume = 0.7;
    void audio.play().catch(() => {
      // ignore audio errors
    });
  } catch {
    // ignore audio errors
  }
}

function getNearestVolcano(
  center: [number, number],
  volcanoes?: Volcano[]
): Nearest<Volcano> | null {
  let best: Nearest<Volcano> | null = null;
  for (const v of volcanoes || []) {
    if (v.lat == null || v.lon == null) continue;
    const d = haversineKm(center, [v.lat, v.lon]);
    if (!best || d < best.distanceKm) {
      best = { item: v, distanceKm: d };
    }
  }
  return best;
}

function getNearestEarthquake(
  center: [number, number],
  earthquakes?: Earthquake[]
): Nearest<Earthquake> | null {
  let best: Nearest<Earthquake> | null = null;
  for (const e of earthquakes || []) {
    if (!e.coordinates) continue;
    const d = haversineKm(center, e.coordinates);
    if (!best || d < best.distanceKm) {
      best = { item: e, distanceKm: d };
    }
  }
  return best;
}

const STORAGE_KEY = "wasspada-kelurahan";
const KELURAHAN_EVENT = "wsp-kelurahan-changed";

/* Store eksternal untuk kelurahan tersimpan — hydration-safe karena
   server selalu mengembalikan null lalu React re-render di client. */
let kelurahanRaw: string | null | undefined;
let kelurahanCache: RegionEntity | null = null;

function getKelurahanSnapshot(): RegionEntity | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === kelurahanRaw) return kelurahanCache;
  kelurahanRaw = raw;
  if (!raw) {
    kelurahanCache = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as RegionEntity | null;
    kelurahanCache =
      parsed?.lat != null && parsed?.lon != null ? parsed : null;
  } catch {
    kelurahanCache = null;
  }
  return kelurahanCache;
}

function getServerKelurahanSnapshot(): RegionEntity | null {
  return null;
}

function subscribeKelurahan(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(KELURAHAN_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(KELURAHAN_EVENT, cb);
  };
}

export function AlertProvider({ children }: { children: ReactNode }) {
  const [alertLevel, setAlertLevelState] = useState<AlertLevel>(1);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const selectedKelurahan = useSyncExternalStore(
    subscribeKelurahan,
    getKelurahanSnapshot,
    getServerKelurahanSnapshot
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

  const disasterCenter: [number, number] = selectedKelurahan
    ? [selectedKelurahan.lat, selectedKelurahan.lon]
    : DEFAULT_CENTER;
  const disasterCenterLat = disasterCenter[0];
  const disasterCenterLon = disasterCenter[1];

  const setSelectedKelurahan = useCallback((entity: RegionEntity | null) => {
    if (typeof window !== "undefined") {
      if (entity) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(entity));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
      window.dispatchEvent(new Event(KELURAHAN_EVENT));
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
        setUserLocation({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
        setLocationError(null);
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

  const userZone = userDistanceKm !== null ? getZone(userDistanceKm) : null;

  /* Zona bahaya = dekat bahaya yang SEDANG naik statusnya (level ≥3).
     Jarak ke kelurahan/gunung yang statusnya Normal tidak dihitung —
     kalau dihitung, sirene bisa bunyi padahal kondisi aman. */
  const elevatedHazards: [number, number][] = [];
  for (const v of volcanoes) {
    if (v.level >= 3 && v.lat != null && v.lon != null) {
      elevatedHazards.push([v.lat, v.lon]);
    }
  }
  for (const e of earthquakes) {
    if (
      e.coordinates &&
      e.magnitude != null &&
      levelFromEarthquake(e.magnitude) >= 3
    ) {
      elevatedHazards.push(e.coordinates);
    }
  }
  const userHazardKm =
    userLocation && elevatedHazards.length > 0
      ? Math.min(
          ...elevatedHazards.map((h) =>
            haversineKm([userLocation.lat, userLocation.lon], h)
          )
        )
      : null;
  const kelurahanHazardKm =
    elevatedHazards.length > 0
      ? Math.min(...elevatedHazards.map((h) => haversineKm(disasterCenter, h)))
      : null;
  const kelurahanZone =
    kelurahanHazardKm !== null ? getZone(kelurahanHazardKm) : null;
  const kelurahanInDanger = kelurahanZone === "Zona Merah";
  const isInKrb3 = userHazardKm !== null && userHazardKm <= 3;
  const isInDangerZone = alertLevel === 4 || isInKrb3 || kelurahanInDanger;

  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    if (audioEnabled && isInDangerZone) {
      playEmergencySiren();
    }
  }, [alertLevel, isInKrb3, audioEnabled, isInDangerZone, kelurahanInDanger]);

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
      const kelurahanLevel = volcanoRelevant ? v!.item.level : 1;
      const eqLevel =
        quakeRelevant && e ? levelFromEarthquake(e.item.magnitude || 0) : 1;
      setAlertLevelState(Math.max(kelurahanLevel, eqLevel) as AlertLevel);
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
        setAudioEnabled,
        userLocation,
        locationError,
        requestUserLocation,
        userDistanceKm,
        userZone,
        isInDangerZone,
        isInKrb3,
        selectedKelurahan,
        setSelectedKelurahan,
        disasterCenter,
        nearestVolcano,
        nearestEarthquake,
        kelurahanZone,
        kelurahanInDanger,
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
