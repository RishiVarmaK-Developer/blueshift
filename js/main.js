import { CONFIG } from "./config.js";
import { classify, normalizeCode } from "./codes.js";
import { phaseAt, formatCountdown, formatBytes } from "./schedule.js";
import { syncClock, nowMs, skewMs } from "./time.js";
import { store, supported, pruneExcept, removeFile } from "./storage.js";
import { ensureVideo, DownloadError } from "./downloader.js";
import { startViewers } from "./viewers.js";
import { startLive, setupControls } from "./player.js";

const $ = id => document.getElementById(id);
const isTestBuild = CONFIG.ENVIRONMENT !== "production";
const video = $("video");
const STATUS = ["Connecting to stream", "Buffering", "Syncing feed", "Connecting to network"];

// Each screen change bumps `run`; async work from an older screen is ignored.
let run = 0;
let cleanups = [];
let objectUrl = "";

function reset() {
  run++;
  cleanups.splice(0).forEach(fn => fn());
  video.removeAttribute("src");
  video.load();
  video.muted = false;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = "";
  for (const id of ["overlay", "telemetry", "controls", "unmute-pill"]) $(id).hidden = true;
  return run;
}

function show(name) {
  for (const view of document.querySelectorAll(".view")) view.hidden = view.id !== `view-${name}`;
  $("leave").hidden = name === "landing";
  document.body.dataset.view = name;
}

function every(ms, fn) {
  const timer = setInterval(fn, ms);
  cleanups.push(() => clearInterval(timer));
}

function overlay(label, clock = "", sub = "") {
  $("overlay-label").textContent = label;
  $("overlay-clock").textContent = clock;
  $("overlay-sub").textContent = sub;
  $("overlay").hidden = false;
  document.body.dataset.stage = "overlay";
}

function startMs() {
  const override = isTestBuild ? store("bs.testStart") : null;
  return override ?? Date.parse(CONFIG.LIVE_START_UTC_ISO);
}

const sourceFor = kind => kind === "test"
  ? { url: CONFIG.TEST_VIDEO_URL, file: CONFIG.TEST_VIDEO_FILE, bytes: CONFIG.TEST_VIDEO_BYTES }
  : { url: CONFIG.VIDEO_URL, file: CONFIG.VIDEO_FILE, bytes: CONFIG.VIDEO_BYTES };

const knownDuration = file => store(`bs.duration.${file}`) || CONFIG.VIDEO_DURATION_SEC;

function showLanding() {
  reset();
  show("landing");
  $("code").value = "";
  $("code-error").textContent = "";
  $("code").focus();
}

function showError(title, detail) {
  reset();
  show("error");
  $("error-title").textContent = title;
  $("error-detail").textContent = detail;
}

function showEnded() {
  reset();
  show("watch");
  overlay("Stream Ended", "", "Thank you for joining the screening.");
  document.body.dataset.stage = "ended";
}

async function enter(kind) {
  const me = reset();
  const source = sourceFor(kind);
  if (kind === "main" && phaseAt(nowMs(), startMs(), knownDuration(source.file)) === "ended") return showEnded();
  if (!supported()) return showError("Browser not supported", "Please open BlueShift in an up-to-date version of Google Chrome.");

  // The download screen appears only if preparing the file takes noticeable time.
  const reveal = setTimeout(() => { if (me === run) show("download"); }, 250);
  let step = 0;
  $("status-text").textContent = STATUS[0];
  $("progress").value = 0;
  $("percent").textContent = "0%";
  $("bytes").textContent = "";
  every(CONFIG.STATUS_CYCLE_MS, () => { $("status-text").textContent = STATUS[++step % STATUS.length]; });
  cleanups.push(() => clearTimeout(reveal));

  let file;
  try {
    file = await ensureVideo(source, (loaded, total) => {
      if (me !== run) return;
      const pct = Math.floor((loaded / total) * 100);
      $("progress").value = pct;
      $("percent").textContent = `${pct}%`;
      $("bytes").textContent = `${formatBytes(loaded)} of ${formatBytes(total)}`;
    });
  } catch (e) {
    if (me !== run) return;
    if (e instanceof DownloadError) return showError(e.title, e.message);
    console.error(e);
    return showError("Something went wrong", e.message);
  }
  if (me !== run) return;
  clearTimeout(reveal);
  cleanups.splice(0).forEach(fn => fn());
  watch(kind, source, file, me);
}

async function watch(kind, source, file, me) {
  objectUrl = URL.createObjectURL(file);
  video.src = objectUrl;
  show("watch");
  overlay("Preparing the stream");

  const ready = await new Promise(resolve => {
    video.addEventListener("loadedmetadata", () => resolve(true), { once: true });
    video.addEventListener("error", () => resolve(false), { once: true });
  });
  if (me !== run) return;
  if (!ready) {
    await removeFile(source.file);
    return showError("This stream cannot be played", "The video could not be read. Retry downloads it again. It must be an MP4 with H.264 video and AAC audio.");
  }
  const duration = video.duration;
  store(`bs.duration.${source.file}`, duration);

  const start = kind === "test" ? nowMs() + CONFIG.TEST_HEADSTART_SEC * 1000 : startMs();
  const phase = phaseAt(nowMs(), start, duration);
  if (phase === "ended") return showEnded();
  if (phase === "playing") return play(start, me);

  const label = kind === "test" ? "Test stream starts in" : "The LIVE STREAM Starts in";
  const local = new Date(start).toLocaleString([], { dateStyle: "full", timeStyle: "short" });
  let began = false;
  const tick = () => {
    if (began) return;
    const left = start - nowMs();
    if (left > 0) return overlay(label, formatCountdown(left), kind === "test" ? "" : `Your local time: ${local}`);
    began = true;
    play(start, me);
  };
  tick();
  every(200, tick);
}

async function play(start, me) {
  $("overlay").hidden = true;
  $("telemetry").hidden = false;
  $("controls").hidden = false;
  document.body.dataset.stage = "playing";
  wake();
  cleanups.push(startViewers($("viewer-count"), CONFIG.VIEWER_TICK_MS));
  try {
    const stop = await startLive(video, () => (nowMs() - start) / 1000, {
      onBlocked: () => { $("unmute-pill").hidden = false; },
      onEnded: showEnded
    });
    if (me !== run) stop();
    else cleanups.push(stop);
  } catch (e) {
    if (me !== run) return;
    console.error(e);
    showError("This stream cannot be played", e.message);
  }
}

async function refreshClock() {
  await syncClock();
  const off = Math.abs(skewMs) > CONFIG.CLOCK_SKEW_WARN_MS;
  $("skew-banner").hidden = !off;
  if (off) $("skew-banner").textContent =
    `Your computer clock differs from internet time by about ${Math.round(Math.abs(skewMs) / 1000)} seconds. The screening uses internet time.`;
}

function setupInstall() {
  const button = $("install");
  const hint = $("install-hint");
  if (matchMedia("(display-mode: standalone)").matches) return;
  let prompt = null;
  const timer = setTimeout(() => {
    hint.textContent = "To install, use the install icon in Chrome's address bar. Already installed? Open BlueShift from your apps. You can also continue here.";
    hint.hidden = false;
  }, 2500);
  addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    prompt = e;
    clearTimeout(timer);
    hint.hidden = true;
    button.hidden = false;
  });
  button.addEventListener("click", async () => {
    button.hidden = true;
    await prompt?.prompt();
    prompt = null;
  });
  addEventListener("appinstalled", () => {
    button.hidden = true;
    hint.textContent = "Installed. You can open BlueShift from your apps.";
    hint.hidden = false;
  });
}

function setupTestTools() {
  if (!isTestBuild) return;
  $("env-tag").hidden = false;
  $("test-panel").hidden = false;
  for (const button of document.querySelectorAll("[data-start]")) {
    button.addEventListener("click", () => {
      const value = button.dataset.start;
      store("bs.testStart", value === "reset" ? null : nowMs() + Number(value) * 1000);
      boot();
    });
  }
  $("wipe").addEventListener("click", async () => {
    showLanding();
    store("bs.code", null);
    for (const kind of ["main", "test"]) {
      const { file } = sourceFor(kind);
      await removeFile(file);
      store(`bs.duration.${file}`, null);
    }
  });
}

function boot() {
  const kind = classify(store("bs.code"));
  if (kind) enter(kind);
  else showLanding();
}

$("show-title").textContent = CONFIG.title;
$("show-studio").textContent = CONFIG.studio;
const wake = setupControls({
  stage: $("stage"), video, controls: $("controls"), mute: $("mute"),
  volume: $("volume"), fullscreen: $("fullscreen"), pill: $("unmute-pill")
});

$("code-form").addEventListener("submit", e => {
  e.preventDefault();
  const kind = classify($("code").value);
  if (!kind) { $("code-error").textContent = "No live stream found"; return; }
  store("bs.code", normalizeCode($("code").value));
  enter(kind);
});
$("leave").addEventListener("click", () => { store("bs.code", null); showLanding(); });
$("retry").addEventListener("click", boot);
addEventListener("pagehide", () => { if (objectUrl) URL.revokeObjectURL(objectUrl); });
addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshClock(); });

setupInstall();
setupTestTools();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.error);
await refreshClock();
pruneExcept([CONFIG.VIDEO_FILE, CONFIG.TEST_VIDEO_FILE]);
boot();
