import { CONFIG } from "./config.js";

export function normalizeCode(input) {
  return String(input ?? "").replace(/\s+/g, "").toUpperCase();
}

export function classify(input) {
  const code = normalizeCode(input);
  if (code === CONFIG.TEST_CODE) return "test";
  if (CONFIG.MAIN_CODES.includes(code)) return "main";
  return null;
}
