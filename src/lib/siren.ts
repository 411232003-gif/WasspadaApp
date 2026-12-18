/* Sirene tunggal — disimpan di level modul supaya bisa dihentikan
   dari mana pun (tombol OFF dulunya tidak bisa mematikan suara). */
let sirenAudio: HTMLAudioElement | null = null;
let sirenPlaying = false;
const sirenSubs = new Set<() => void>();

function setSirenPlaying(p: boolean) {
  if (sirenPlaying === p) return;
  sirenPlaying = p;
  sirenSubs.forEach((cb) => cb());
}

export function isSirenPlaying() {
  return sirenPlaying;
}

export function subscribeSiren(cb: () => void) {
  sirenSubs.add(cb);
  return () => {
    sirenSubs.delete(cb);
  };
}

export function playEmergencySiren(loop = false) {
  if (typeof window === "undefined") return;
  try {
    stopEmergencySiren();
    const audio = new Audio("/sirine.mp3");
    audio.volume = 0.7;
    audio.loop = loop;
    sirenAudio = audio;
    audio.addEventListener("ended", () => {
      if (sirenAudio === audio) {
        sirenAudio = null;
        setSirenPlaying(false);
      }
    });
    setSirenPlaying(true);
    void audio.play().catch(() => {
      if (sirenAudio === audio) {
        sirenAudio = null;
        setSirenPlaying(false);
      }
    });
  } catch {
    // ignore audio errors
  }
}

export function stopEmergencySiren() {
  sirenAudio?.pause();
  sirenAudio = null;
  setSirenPlaying(false);
}
