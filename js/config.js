// Every editable setting lives here.
export const CONFIG = {
  // "test" shows the TEST BUILD tag and the test tools. Set to "production" before sharing the link.
  ENVIRONMENT: "test",

  brandName: "BlueShift",
  title: "Embassy Studio Movie Premier Private Screening - 3rd January 2027",
  studio: "Embassy Studios",

  LIVE_START_UTC_ISO: "2027-01-03T07:30:00Z", // 13:00 IST. The one place to reschedule.
  VIDEO_DURATION_SEC: 300,                    // Set to the film's length. The real length is read after download.

  // The film. A relative path (inside this project) or a full https:// URL with CORS enabled.
  VIDEO_URL: "./media/sample.mp4",
  VIDEO_BYTES: 0,               // 0 = ask the server for the size. For the real film, put the exact byte count.
  VIDEO_FILE: "premier-v1.mp4", // Change (v2, v3...) whenever you replace the film.

  // The clip the test code plays. Keep this as a sample, never the real film.
  TEST_VIDEO_URL: "./media/sample.mp4",
  TEST_VIDEO_BYTES: 0,
  TEST_VIDEO_FILE: "test-v1.mp4",

  MAIN_CODES: ["KALIDINDI", "R7M4Q9K2", "B5X8T3N6", "W2L9P4V8"],
  TEST_CODE: "ASDFGH",
  TEST_HEADSTART_SEC: 10,

  CLOCK_SKEW_WARN_MS: 30000,
  SYNC_TOLERANCE_SEC: 2,
  STATUS_CYCLE_MS: 5000,
  VIEWER_TICK_MS: 60000,
  CONTROLS_IDLE_MS: 5000,
  RETRY_DELAYS_MS: [2000, 4000, 8000, 16000, 30000]
};
