import {
  haversineKm,
  levelFromEarthquake,
  Volcano,
  Earthquake,
} from "./live-api";

export interface Nearest<T> {
  item: T;
  distanceKm: number;
}

export function getZone(distanceKm: number) {
  if (distanceKm <= 3) return "Zona Merah";
  if (distanceKm <= 5) return "Zona Oranye";
  if (distanceKm <= 8) return "Zona Kuning";
  return "Aman";
}

/* Zona bahaya = dekat bahaya yang SEDANG naik statusnya (level ≥3).
   Jarak ke lokasi/gunung yang statusnya Normal tidak dihitung —
   kalau dihitung, sirene bisa bunyi padahal kondisi aman. */
export function computeElevatedHazards(
  volcanoes: Volcano[],
  earthquakes: Earthquake[]
): [number, number][] {
  const hazards: [number, number][] = [];
  for (const v of volcanoes) {
    if (v.level >= 3 && v.lat != null && v.lon != null) {
      hazards.push([v.lat, v.lon]);
    }
  }
  for (const e of earthquakes) {
    if (
      e.coordinates &&
      e.magnitude != null &&
      levelFromEarthquake(e.magnitude) >= 3
    ) {
      hazards.push(e.coordinates);
    }
  }
  return hazards;
}

export function minHazardKm(
  point: [number, number],
  hazards: [number, number][]
): number | null {
  if (hazards.length === 0) return null;
  return Math.min(...hazards.map((h) => haversineKm(point, h)));
}

export function getNearestVolcano(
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

export function getNearestEarthquake(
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

/* Keputusan sirene dalam bentuk "signature" kejadian: string kosong =
   diam; string sama = kejadian yang sama (tidak diulang); string berubah
   = kejadian baru → bunyi. Dipakai efek sirene di alert-context. */
export function computeSirenSig(opts: {
  isInDangerZone: boolean;
  audioEnabled: boolean;
  alertLevel: number;
  isInKrb3: boolean;
  monitoredInDanger: boolean;
  quakeStamp: string;
}): string {
  if (opts.isInDangerZone) {
    return `bahaya-${opts.alertLevel}-${opts.isInKrb3}-${opts.monitoredInDanger}-${opts.quakeStamp}`;
  }
  if (opts.audioEnabled && opts.alertLevel >= 3) {
    return `siaga-${opts.alertLevel}-${opts.quakeStamp}`;
  }
  return "";
}
