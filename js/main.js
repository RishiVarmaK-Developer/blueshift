import { CONFIG } from "./config.js";
import { classify, normalizeCode } from "./codes.js";
import { phaseAt, formatCountdown } from "./schedule.js";
import { syncClock, nowMs, skewMs } from "./time.js";
import { store, supported, pruneExcept, removeFile } from "./storage.js";
import { ensureVideo, DownloadError } from "./downloader.js";
import { startViewers } from "./viewers.js";
import { startLive, setupControls } from "./player.js";

const $ = id => document.getElementById(id);
const isTestBuild = CONFIG.ENVIRONMENT !== "production";
const video = $("video");
const STATUS = [
  "Connecting to the stream",
  "Buffering",
  "Syncing feed",
  "Connecting to network",
  "Locating the broadcast",
  "Verifying your stream code",
  "Securing your connection",
  "Tuning the signal",
  "Reaching the live channel",
  "Aligning audio and video",
  "Stabilizing the connection",
  "Optimizing picture quality",
  "Calibrating sound",
  "Joining the broadcast",
  "Synchronizing clocks",
  "Preparing your player",
  "Dimming the lights",
  "Checking signal strength",
  "Finalizing your feed",
  "Almost live"
];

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
  $("leave").hidden = !["connecting", "watch", "error"].includes(name);
  document.body.dataset.view = name;
  document.title = name === "home" ? "BlueShift: Enter Live Stream Code" : "BlueShift: Live, without the noise";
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

const isStandalone = () => matchMedia("(display-mode: standalone)").matches;

function showLanding() {
  reset();
  show("landing");
  $("install-hint").hidden = true;
}

function showHome() {
  reset();
  show("home");
  $("code").value = "";
  $("code").removeAttribute("aria-invalid");
  $("code-error").textContent = "";
  $("connect").disabled = false;
  $("code").focus({ preventScroll: true });
}

function showError(title, detail, canRetry = true) {
  reset();
  show("error");
  $("retry").hidden = !canRetry;
  $("error-title").textContent = title;
  $("error-detail").textContent = detail;
}

function showEnded() {
  reset();
  show("watch");
  overlay("Stream Ended", "", "Thanks for watching. You can close BlueShift now.");
  document.body.dataset.stage = "ended";
}

async function enter(kind) {
  const me = reset();
  const source = sourceFor(kind);
  if (kind === "main" && phaseAt(nowMs(), startMs(), knownDuration(source.file)) === "ended") return showEnded();
  if (!supported()) return showError("Try Google Chrome", "Open BlueShift in an up-to-date version of Google Chrome.", false);

  // Shown only when getting ready takes noticeable time. No progress or sizes are displayed.
  const reveal = setTimeout(() => { if (me === run) show("connecting"); }, 250);
  let step = 0;
  const say = text => {
    const el = $("status-text");
    el.textContent = text;
    el.classList.remove("swap");
    void el.offsetWidth; // restart the animation
    el.classList.add("swap");
  };
  say(STATUS[0]);
  every(CONFIG.STATUS_CYCLE_MS, () => say(STATUS[++step % STATUS.length]));
  cleanups.push(() => clearTimeout(reveal));

  let file;
  try {
    file = await ensureVideo(source);
  } catch (e) {
    if (me !== run) return;
    if (e instanceof DownloadError) return showError(e.title, e.message);
    console.error(e);
    return showError("Signal lost", "Check your internet connection, then try again.");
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
    return showError("This stream can't be played", "The signal could not be decoded. Please try again.");
  }
  const duration = video.duration;
  store(`bs.duration.${source.file}`, duration);

  const start = kind === "test" ? nowMs() + CONFIG.TEST_HEADSTART_SEC * 1000 : startMs();
  const phase = phaseAt(nowMs(), start, duration);
  if (phase === "ended") return showEnded();
  if (phase === "playing") return play(start, me);

  const label = kind === "test" ? "Test stream starts in" : "The LIVE STREAM Starts in";
  const local = new Date(start).toLocaleString([], { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  let began = false;
  const tick = () => {
    if (began) return;
    const left = start - nowMs();
    if (left > 0 && left <= 3000 && kind !== "test") return overlay("Stand by. Going live\u2026", formatCountdown(left));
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
    showError("This stream can't be played", "The signal could not be decoded. Please try again.");
  }
}

async function refreshClock() {
  await syncClock();
  const off = Math.abs(skewMs) > CONFIG.CLOCK_SKEW_WARN_MS;
  $("skew-banner").hidden = !off;
  if (off) $("skew-banner").textContent =
    "Check your clock: your computer clock differs from internet time. BlueShift is using internet time.";
}

function setupInstall() {
  let prompt = null;
  const hint = $("install-hint");
  const say = text => { hint.textContent = text; hint.hidden = false; };
  const installed = () => {
    store("bs.installed", true);
    if (document.body.dataset.view !== "landing") return;
    say("BlueShift is installed. Opening your app\u2026");
    setTimeout(() => { if (document.body.dataset.view === "landing") launch(); }, 1200);
  };
  addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    prompt = e;
    store("bs.installed", null); // Chrome only offers this when the app is not installed
    hint.hidden = true;
  });
  addEventListener("appinstalled", installed);
  for (const button of document.querySelectorAll(".install-btn")) {
    button.addEventListener("click", async () => {
      // The closing button sits far below the status line, so bring the visitor to it.
      if (button.id !== "install") $("install").scrollIntoView({ block: "center" });
      if (!prompt) return say("Use the install icon in Chrome's address bar, or continue in your browser.");
      const event = prompt;
      prompt = null;
      say("Opening installer\u2026");
      await event.prompt();
      if ((await event.userChoice).outcome === "accepted") installed();
      else say("No problem. Download BlueShift whenever you're ready.");
    });
  }
}

const SECTIONS = ["#features", "#how-it-works", "#faq"];
let splashShown = false;

// A short splash on first opening the app, then the stream or the code card.
function launch() {
  const open = () => {
    const kind = classify(store("bs.code"));
    if (kind) enter(kind);
    else showHome();
  };
  if (splashShown) return open();
  splashShown = true;
  const me = reset();
  show("splash");
  setTimeout(() => { if (me === run) open(); }, 1400);
}

function route() {
  if (SECTIONS.includes(location.hash) && !isStandalone()) {
    showLanding();
    document.querySelector(location.hash).scrollIntoView();
  } else if (location.hash === "#launch" || isStandalone() || store("bs.installed") || classify(store("bs.code"))) {
    launch();
  } else {
    showLanding();
  }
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
  $("show-landing").addEventListener("click", () => { store("bs.code", null); store("bs.installed", null); history.replaceState(null, "", location.pathname); showLanding(); });
  $("wipe").addEventListener("click", async () => {
    showHome();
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
  else showHome();
}

$("show-title").textContent = CONFIG.title;
const wake = setupControls({
  stage: $("stage"), video, controls: $("controls"), mute: $("mute"),
  volume: $("volume"), fullscreen: $("fullscreen"), pill: $("unmute-pill")
});

const pause = ms => new Promise(r => setTimeout(r, ms));

function codeError(text) {
  const input = $("code");
  $("code-error").textContent = text;
  input.setAttribute("aria-invalid", "true");
  input.classList.remove("shake");
  void input.offsetWidth; // restart the animation
  input.classList.add("shake");
  input.focus();
}

$("code-form").addEventListener("submit", async e => {
  e.preventDefault();
  const value = normalizeCode($("code").value);
  if (!value) return codeError("Enter your stream code to continue.");
  const me = run;
  $("connect").disabled = true;
  $("code").removeAttribute("aria-invalid");
  $("code-error").textContent = "Checking code\u2026";
  await pause(500);
  if (me !== run) return;
  const kind = classify(value);
  if (!kind) { $("connect").disabled = false; return codeError("No live stream found."); }
  $("code-error").textContent = "Code accepted. Connecting\u2026";
  await pause(600);
  if (me !== run) return;
  store("bs.code", value);
  enter(kind);
});
$("leave").addEventListener("click", () => { store("bs.code", null); showHome(); });
$("retry").addEventListener("click", boot);
addEventListener("pagehide", () => { if (objectUrl) URL.revokeObjectURL(objectUrl); });
addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshClock(); });

setupInstall();
setupTestTools();
addEventListener("hashchange", route);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.error);
await refreshClock();
pruneExcept([CONFIG.VIDEO_FILE, CONFIG.TEST_VIDEO_FILE]);
route();
