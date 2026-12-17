"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { useAlert } from "@/lib/alert-context";

/**
 * Latar banner — carousel dari daftar file di /images/banners.json.
 * Tambah gambar = taruh file di public/images lalu cantumkan namanya
 * di banners.json. Geser otomatis tiap 7 detik; pengguna juga bisa
 * swipe/drag kiri-kanan. Tanpa daftar apa pun, panel tetap polos.
 */
function BannerBackground() {
  const [slides, setSlides] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const dragX = useRef<number | null>(null);
  const paused = useRef(false);

  // Ambil daftar slide dari manifest — tanpa probing, tanpa 404 di console.
  useEffect(() => {
    let alive = true;
    fetch("/images/banners.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (!alive || !Array.isArray(list)) return;
        setSlides(
          list
            .filter((n): n is string => typeof n === "string")
            .map((n) => `/images/${n}`)
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const active = slides.length ? slides[idx % slides.length] : null;

  // Geser otomatis tiap 7 detik saat ada lebih dari 1 gambar.
  useEffect(() => {
    if (slides.length < 2) return;
    const t = setInterval(() => {
      if (!paused.current) setIdx((i) => (i + 1) % slides.length);
    }, 7000);
    return () => clearInterval(t);
  }, [slides.length]);

  const onPointerDown = (e: React.PointerEvent) => {
    dragX.current = e.clientX;
    paused.current = true;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    paused.current = false;
    if (dragX.current == null || slides.length < 2) return;
    const dx = e.clientX - dragX.current;
    dragX.current = null;
    if (Math.abs(dx) > 40)
      setIdx(
        (i) =>
          (((dx < 0 ? i + 1 : i - 1) % slides.length) + slides.length) %
          slides.length
      );
  };

  return (
    <div
      className="absolute inset-0 z-[1] select-none"
      style={{ touchAction: "pan-y" }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={() => {
        dragX.current = null;
        paused.current = false;
      }}
      onPointerCancel={() => {
        dragX.current = null;
        paused.current = false;
      }}
    >
      {slides.map((url) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={url}
          src={url}
          alt=""
          aria-hidden
          draggable={false}
          onError={() => setSlides((s) => s.filter((u) => u !== url))}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-700"
          style={{ opacity: url === active ? 0.35 : 0 }}
        />
      ))}
      {slides.length > 1 && (
        <div className="absolute bottom-2 right-3 flex gap-1">
          {slides.map((u, i) => (
            <button
              key={u}
              type="button"
              aria-label={`Gambar ${i + 1}`}
              onClick={() => setIdx(i)}
              className={`h-1.5 w-1.5 rounded-full border-none p-0 ${
                u === active ? "bg-white" : "bg-white/40"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function AlertStatusBar() {
  const {
    alertConfig,
    selectedKelurahan,
    nearestVolcano,
    kelurahanZone,
    kelurahanInDanger,
    isInKrb3,
    userZone,
  } = useAlert();
  const isHazard = alertConfig.level === 4 || kelurahanInDanger;

  return (
    <div
      className={`relative rounded-2xl p-4 sm:p-5 glass-panel theme-transition overflow-hidden ${
        isHazard ? "animate-pulse" : ""
      }`}
      style={{
        borderColor: isHazard ? "#ef4444" : alertConfig.color,
        boxShadow: `0 0 0 1px ${isHazard ? "#ef4444" : alertConfig.color}, 0 0 24px ${
          isHazard ? "rgba(239, 68, 68, 0.55)" : alertConfig.glow
        }`,
      }}
    >
      <BannerBackground />
      <div
        className="absolute inset-0 opacity-10"
        style={{ backgroundColor: isHazard ? "#ef4444" : alertConfig.color }}
      />
      <div className="relative flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs font-bold uppercase tracking-wider"
                style={{ color: isHazard ? "#ef4444" : alertConfig.color }}
              >
                Status Gunung Api
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-xs font-bold"
                style={{
                  backgroundColor: `${
                    isHazard ? "#ef4444" : alertConfig.color
                  }20`,
                  color: isHazard ? "#ef4444" : alertConfig.color,
                }}
              >
                {alertConfig.shortLabel}
              </span>
            </div>

            {selectedKelurahan ? (
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-fg">
                <MapPin className="h-3.5 w-3.5 text-fg-muted" />
                <span className="font-semibold">{selectedKelurahan.name_local}</span>
                <span className="text-fg-muted">•</span>
                <span className="text-fg-muted">
                  {selectedKelurahan.lat.toFixed(4)}, {selectedKelurahan.lon.toFixed(4)}
                </span>
              </div>
            ) : null}

            <h2 className="mt-0.5 break-words text-lg font-bold text-fg">
              {alertConfig.label}
            </h2>
            <p className="max-w-3xl break-words text-sm text-fg-muted">
              {alertConfig.recommendation}
            </p>

            {nearestVolcano && (
              <p className="mt-1 text-xs text-fg-muted">
                Gunung api terdekat: {" "}
                <span className="font-semibold text-fg">{nearestVolcano.item.name}</span>
                {" "}({nearestVolcano.distanceKm.toFixed(1)} km) -{" "}
                <span style={{ color: alertConfig.color }}>
                  {kelurahanZone || "-"}
                </span>
              </p>
            )}

            {(alertConfig.evacuationCue || kelurahanInDanger || isInKrb3) && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {alertConfig.evacuationCue && (
                  <span className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs font-bold text-red-400">
                    {alertConfig.evacuationCue}
                  </span>
                )}
                {kelurahanInDanger && (
                  <span className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs font-bold text-red-400">
                    {selectedKelurahan?.name_local} di {kelurahanZone} - SEGERA EVAKUASI
                  </span>
                )}
                {isInKrb3 && (
                  <span className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs font-bold text-red-400">
                    Anda di {userZone} - SEGERA EVAKUASI
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
