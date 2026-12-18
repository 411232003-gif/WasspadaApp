import { describe, it, expect } from "vitest";
import {
  getZone,
  computeElevatedHazards,
  minHazardKm,
  getNearestVolcano,
  getNearestEarthquake,
  computeSirenSig,
} from "./zones";
import { levelFromEarthquake, haversineKm } from "./live-api";
import type { Volcano, Earthquake } from "./live-api";

const volcano = (name: string, level: number, lat: number, lon: number): Volcano =>
  ({ name, level, status: "", lat, lon, region: "" }) as Volcano;

const quake = (magnitude: number, lat: number, lon: number): Earthquake =>
  ({ magnitude, coordinates: [lat, lon], timestamp: "2026-01-01T00:00:00Z" }) as Earthquake;

describe("getZone", () => {
  it("memetakan jarak ke zona yang benar", () => {
    expect(getZone(0)).toBe("Zona Merah");
    expect(getZone(3)).toBe("Zona Merah");
    expect(getZone(3.1)).toBe("Zona Oranye");
    expect(getZone(5)).toBe("Zona Oranye");
    expect(getZone(5.1)).toBe("Zona Kuning");
    expect(getZone(8)).toBe("Zona Kuning");
    expect(getZone(8.1)).toBe("Aman");
    expect(getZone(100)).toBe("Aman");
  });
});

describe("computeElevatedHazards", () => {
  it("hanya menyertakan gunung level ≥3 dan gempa M≥5.5", () => {
    const hazards = computeElevatedHazards(
      [
        volcano("Merapi", 3, -7.54, 110.44),   // Siaga → masuk
        volcano("Lawu", 2, -7.63, 111.19),     // Waspada → tidak
        volcano("Agung", 1, -8.34, 115.50),    // Normal → tidak
      ],
      [quake(6.0, -8.0, 112.0), quake(4.5, -6.0, 106.0)]
    );
    expect(hazards).toEqual([
      [-7.54, 110.44],
      [-8.0, 112.0],
    ]);
  });

  it("mengabaikan gunung tanpa koordinat dan gempa tanpa magnitude", () => {
    const hazards = computeElevatedHazards(
      [volcano("Misterius", 4, undefined as unknown as number, 110)],
      [{ coordinates: [0, 0] } as Earthquake]
    );
    expect(hazards).toEqual([]);
  });
});

describe("minHazardKm", () => {
  it("null saat tidak ada ancaman", () => {
    expect(minHazardKm([0, 0], [])).toBeNull();
  });
  it("mengambil jarak terdekat", () => {
    const d = minHazardKm([0, 0], [[0, 1], [0, 5]]);
    expect(d).toBeCloseTo(haversineKm([0, 0], [0, 1]), 5);
  });
});

describe("nearest", () => {
  const center: [number, number] = [-7.6, 110.4];
  it("getNearestVolcano memilih yang terdekat", () => {
    const n = getNearestVolcano(center, [
      volcano("Jauh", 1, 0, 100),
      volcano("Merapi", 3, -7.54, 110.44),
    ]);
    expect(n?.item.name).toBe("Merapi");
  });
  it("getNearestEarthquake mengabaikan gempa tanpa koordinat", () => {
    const n = getNearestEarthquake(center, [
      { magnitude: 7 } as Earthquake,
      quake(5.8, -7.5, 110.5),
    ]);
    expect(n?.item.magnitude).toBe(5.8);
  });
});

describe("levelFromEarthquake", () => {
  it("ambang magnitude benar", () => {
    expect(levelFromEarthquake(6.0)).toBe(4);
    expect(levelFromEarthquake(5.5)).toBe(3);
    expect(levelFromEarthquake(5.0)).toBe(2);
    expect(levelFromEarthquake(4.9)).toBe(1);
  });
});

describe("computeSirenSig — kontrak sirene", () => {
  const base = {
    isInDangerZone: false,
    audioEnabled: false,
    alertLevel: 1,
    isInKrb3: false,
    monitoredInDanger: false,
    quakeStamp: "t1",
  };

  it("bahaya nyata SELALU bunyi walau suara dimatikan", () => {
    const sig = computeSirenSig({ ...base, isInDangerZone: true });
    expect(sig).not.toBe("");
    expect(sig.startsWith("bahaya-")).toBe(true);
  });

  it("Siaga (level 3) hanya bunyi saat suara aktif", () => {
    expect(computeSirenSig({ ...base, alertLevel: 3 })).toBe("");
    expect(
      computeSirenSig({ ...base, alertLevel: 3, audioEnabled: true })
    ).toBe("siaga-3-t1");
  });

  it("kondisi aman = diam", () => {
    expect(computeSirenSig(base)).toBe("");
    expect(computeSirenSig({ ...base, audioEnabled: true })).toBe("");
  });

  it("kejadian baru menghasilkan sig baru (bunyi diulang)", () => {
    const a = computeSirenSig({ ...base, isInDangerZone: true });
    const b = computeSirenSig({ ...base, isInDangerZone: true, quakeStamp: "t2" });
    expect(a).not.toBe(b);
  });
});
