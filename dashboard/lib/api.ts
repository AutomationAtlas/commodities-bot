/**
 * Centralised API base URL.
 * - Local dev  → http://localhost:8083
 * - Production → https://api.atlasforgehub.com (commodities-bot runs on same VPS)
 */
export const API_BASE = (() => {
  if (typeof window === "undefined") return "http://localhost:8083";
  const isLocal =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  return isLocal ? "http://localhost:8083" : "https://api.atlasforgehub.com";
})();
