import { CONFIG } from "./config.js";

const MEDIA_ACTIONS = ["play", "pause", "stop", "seekto", "seekbackward", "seekforward", "previoustrack", "nexttrack"];

// Plays `video` locked to position() (seconds since the broadcast began).
// Returns a stop function.
export async function startLive(video, position, { onBlocked, onEnded }) {
  const abort = new AbortController();
  const { signal } = abort;
  let timer = 0;

  const finished = () => video.ended || position() >= video.duration;
  const sync = () => {
    const target = Math.max(0, position());
    if (Math.abs(video.currentTime - target) > CONFIG.SYNC_TOLERANCE_SEC) video.currentTime = target;
  };
  const stop = () => {
    abort.abort();
    clearInterval(timer);
    video.pause();
  };
  const end = () => { if (!signal.aborted) { stop(); onEnded(); } };
  const play = async () => {
    try { await video.play(); }
    catch (e) {
      if (signal.aborted || e.name === "AbortError") return;
      if (e.name !== "NotAllowedError") throw e;
      video.muted = true;
      await video.play();
      onBlocked();
    }
  };

  if (video.readyState < 1) {
    await new Promise((resolve, reject) => {
      video.addEventListener("loadedmetadata", resolve, { once: true });
      video.addEventListener("error", () => reject(new Error("This stream cannot be played")), { once: true });
    });
  }
  if (finished()) { onEnded(); return () => {}; }
  video.currentTime = Math.max(0, position());

  video.addEventListener("ended", end, { signal });
  // Anything that pauses the video (media keys, headsets) is undone.
  video.addEventListener("pause", () => {
    setTimeout(() => {
      if (signal.aborted || !video.paused || finished()) return;
      sync();
      play().catch(() => {});
    }, 0);
  }, { signal });
  video.addEventListener("ratechange", () => { if (video.playbackRate !== 1) video.playbackRate = 1; }, { signal });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { sync(); if (video.paused) play().catch(() => {}); } }, { signal });

  for (const action of MEDIA_ACTIONS) {
    try { navigator.mediaSession?.setActionHandler(action, () => {}); } catch { /* unsupported action */ }
  }

  await play();
  timer = setInterval(() => {
    if (finished()) return end();
    sync();
    if (video.paused) play().catch(() => {});
  }, 1000);
  return stop;
}

export function setupControls({ stage, video, controls, mute, volume, fullscreen, pill }) {
  let idleTimer = 0;
  const wake = () => {
    stage.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => stage.classList.add("idle"), CONFIG.CONTROLS_IDLE_MS);
  };
  const paint = () => {
    const muted = video.muted || video.volume === 0;
    mute.classList.toggle("is-muted", muted);
    mute.setAttribute("aria-label", muted ? "Unmute" : "Mute");
    mute.title = muted ? "Unmute" : "Mute";
    volume.title = "Volume";
    volume.value = muted ? 0 : video.volume;
    if (!muted) pill.hidden = true;
  };
  const unmute = () => { video.muted = false; if (video.volume === 0) video.volume = 1; };

  for (const type of ["pointermove", "pointerdown", "focusin"]) stage.addEventListener(type, wake);
  mute.addEventListener("click", () => (video.muted || video.volume === 0) ? unmute() : (video.muted = true));
  volume.addEventListener("input", () => { video.volume = Number(volume.value); video.muted = video.volume === 0; });
  pill.addEventListener("click", () => { unmute(); pill.hidden = true; });
  fullscreen.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else stage.requestFullscreen().catch(() => {});
  });
  stage.addEventListener("contextmenu", e => e.preventDefault());
  document.addEventListener("fullscreenchange", () => {
    const label = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen";
    fullscreen.setAttribute("aria-label", label);
    fullscreen.title = label;
  });
  fullscreen.title = "Fullscreen";
  video.addEventListener("volumechange", paint);
  paint();
  controls.hidden = true;
  return wake;
}
