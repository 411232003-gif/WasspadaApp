"use client";

import { useState } from "react";
import {
  Activity,
  Flame,
  RefreshCw,
  Save,
  MapPin,
} from "lucide-react";
import { GlassCard } from "@/components/glass-card";
import {
  fetchBMKG,
  fetchPVMBG,
  levelFromEarthquake,
  BmkgResponse,
  PvmbgResponse,
} from "@/lib/live-api";
import { pushAlert } from "@/lib/firestore";
import { ALERT_LEVELS } from "@/lib/alert-context";
import { useSmartPolling } from "@/lib/use-smart-polling";

function formatTime(iso: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LiveDataPanel() {
  const [bmkg, setBmkg] = useState<BmkgResponse | null>(null);
  const [pvmbg, setPvmbg] = useState<PvmbgResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [logStatus, setLogStatus] = useState<string | null>(null);
  const [showNormalVolcanoes, setShowNormalVolcanoes] = useState(false);

  const load = async () => {
    try {
      const [b, p] = await Promise.all([fetchBMKG(), fetchPVMBG()]);
      setBmkg(b);
      setPvmbg(p);
    } finally {
      setLoading(false);
    }
  };

  useSmartPolling(load, {
    stableIntervalMs: 300000,
    alertIntervalMs: 60000,
    isAlertActive:
      (pvmbg?.volcanoes.some((volcano) => volcano.level >= 3) ?? false) ||
      (bmkg?.latest?.magnitude ?? 0) >= 5.5,
  });

  const allVolcanoes = pvmbg?.volcanoes || [];
  const sortedVolcanoes = [...allVolcanoes].sort(
    (a, b) => b.level - a.level || a.name.localeCompare(b.name)
  );
  const highAlert = sortedVolcanoes.filter((v) => v.level >= 3);
  // Yang butuh perhatian (Waspada ke atas) tampil dulu;
  // gunung Normal dilipat agar daftar tidak terlalu panjang.
  const attentionVolcanoes = sortedVolcanoes.filter((v) => v.level >= 2);
  const normalVolcanoes = sortedVolcanoes.filter((v) => v.level < 2);
  const visibleVolcanoes = showNormalVolcanoes
    ? sortedVolcanoes
    : attentionVolcanoes;

  const logEarthquake = async () => {
    if (!bmkg?.latest) return;
    const eq = bmkg.latest;
    const magnitude = eq.magnitude;
    if (magnitude === null) return;
    try {
      const level = levelFromEarthquake(magnitude);
      await pushAlert({
        type: "earthquake",
        title: `Gempa bumi berkekuatan ${magnitude}`,
        description: eq.location || "Gempa terkini",
        level,
        magnitude,
        depth: eq.depthKm ?? undefined,
        location: eq.location ?? undefined,
        tsunamiPotential: eq.potential ?? undefined,
      });
      setLogStatus("Gempa tersimpan di riwayat");
    } catch (e) {
      setLogStatus(
        e instanceof Error ? e.message : "Gagal menyimpan ke riwayat"
      );
    }
    setTimeout(() => setLogStatus(null), 3000);
  };

  const logHighAlertVolcanoes = async () => {
    if (highAlert.length === 0) return;
    try {
      for (const v of highAlert) {
        await pushAlert({
          type: "volcano",
          title: `${v.name} - ${v.status}`,
          description: `Status gunung api ${v.name} saat ini ${v.status}.`,
          level: v.level,
          volcanoStatus: v.status,
        });
      }
      setLogStatus(`${highAlert.length} status gunung tersimpan di riwayat`);
    } catch (e) {
      setLogStatus(
        e instanceof Error ? e.message : "Gagal menyimpan ke riwayat"
      );
    }
    setTimeout(() => setLogStatus(null), 3000);
  };

  return (
    <GlassCard className="p-5">
      <div className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-accent" />
            <h3 className="text-sm font-semibold text-fg">Info Bencana Terkini</h3>
          </div>
          <div className="flex items-center gap-2">
            {logStatus && (
              <span className="text-xs text-fg-muted">{logStatus}</span>
            )}
            <button
              onClick={load}
              disabled={loading}
              type="button"
              className="flex items-center gap-1.5 rounded-lg bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Perbarui
            </button>
          </div>
        </div>
        <p className="mt-1 text-[11px] text-fg-muted">
          Ringkasan status resmi gempa &amp; gunung api — ini kondisi keamanan
          terkini, bukan berita.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase text-fg-muted">
            <MapPin className="h-3.5 w-3.5" /> Gempa Bumi Terkini
          </h4>
          {bmkg?.latest ? (
            <div className="rounded-xl border border-card-border bg-white/5 p-4">
              <div className="flex items-center justify-between">
                <p className="text-2xl font-bold text-fg">
                  Kekuatan {bmkg.latest.magnitude ?? "-"}
                </p>
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: `${ALERT_LEVELS[
                      levelFromEarthquake(bmkg.latest.magnitude || 0)
                    ].color
                      }20`,
                    color: ALERT_LEVELS[
                      levelFromEarthquake(bmkg.latest.magnitude || 0)
                    ].color,
                  }}
                >
                  {
                    ALERT_LEVELS[levelFromEarthquake(bmkg.latest.magnitude || 0)]
                      .shortLabel
                  }
                </span>
              </div>
              <p className="mt-1 text-sm text-fg-muted">
                {bmkg.latest.location || "Lokasi tidak tersedia"}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-fg-muted">
                <span>Kedalaman: {bmkg.latest.depthKm ?? "-"} km</span>
                <span>
                  Koordinat: {" "}
                  {bmkg.latest.coordinates
                    ? `${bmkg.latest.coordinates[0].toFixed(2)}, ${bmkg.latest.coordinates[1].toFixed(2)}`
                    : "-"}
                </span>
              </div>
              <p className="mt-2 text-xs text-fg-muted">
                Dirasakan: {bmkg.latest.felt || "-"}
              </p>
              <p className="text-[10px] text-fg-muted">
                {formatTime(bmkg.latest.timestamp)}
              </p>
              <button
                onClick={logEarthquake}
                type="button"
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent/10 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
              >
                <Save className="h-3.5 w-3.5" /> Simpan ke Riwayat
              </button>
              <p className="mt-1.5 text-center text-[10px] leading-relaxed text-fg-muted">
                Simpan sebagai catatan — data di atas akan berganti saat ada gempa baru.
              </p>
            </div>
          ) : (
            <p className="text-sm text-fg-muted">Data gempa belum tersedia.</p>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase text-fg-muted">
              <Flame className="h-3.5 w-3.5" /> Gunung Api Aktif
            </h4>
            {highAlert.length > 0 && (
              <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-400">
                {highAlert.length} Gunung Siaga/Awas
              </span>
            )}
          </div>
          {pvmbg?.error ? (
            <p className="text-sm text-fg-muted">Data gunung api gagal dimuat. Coba lagi nanti.</p>
          ) : sortedVolcanoes.length > 0 ? (
            <>
              {attentionVolcanoes.length === 0 && (
                <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3 text-xs text-emerald-300">
                  Semua gunung api dalam kondisi Normal — tidak ada yang perlu dikhawatirkan.
                </p>
              )}
              {visibleVolcanoes.length > 0 && (
                <div className="max-h-[260px] overflow-auto space-y-2 pr-1">
                  {visibleVolcanoes.map((v) => {
                    const color = ALERT_LEVELS[v.level].color;
                    return (
                      <div
                        key={v.name}
                        className="rounded-xl border border-card-border bg-white/5 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-fg">{v.name}</p>
                          <span
                            className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: `${color}20`,
                              color,
                            }}
                          >
                            {v.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-fg-muted">
                          {ALERT_LEVELS[v.level].recommendation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
              {normalVolcanoes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowNormalVolcanoes((v) => !v)}
                  className="w-full rounded-lg border border-card-border py-1.5 text-[11px] font-medium text-fg-muted hover:bg-white/5 hover:text-fg"
                >
                  {showNormalVolcanoes
                    ? "Sembunyikan gunung Normal"
                    : `Tampilkan ${normalVolcanoes.length} gunung Normal lainnya`}
                </button>
              )}
            </>
          ) : (
            <p className="text-sm text-fg-muted">Data gunung api belum tersedia.</p>
          )}
          {highAlert.length > 0 && (
            <button
              onClick={logHighAlertVolcanoes}
              type="button"
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent/10 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
            >
              <Save className="h-3.5 w-3.5" /> Simpan Semua Status Siaga/Awas
            </button>
          )}
          {highAlert.length > 0 && (
            <p className="text-center text-[10px] text-fg-muted">
              Disimpan ke halaman Peringatan sebagai catatan riwayat.
            </p>
          )}
        </div>
      </div>
    </GlassCard>
  );
}
