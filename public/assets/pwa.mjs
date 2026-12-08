// Registers the service worker and hands it the assets this page already loaded.
const SW_URL = "/sw.js";

export function initPwa() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register(SW_URL);
      await navigator.serviceWorker.ready;
      const urls = performance.getEntriesByType("resource").map(entry => entry.name).filter(name => name.includes("/assets/"));
      (registration.active ?? navigator.serviceWorker.controller)?.postMessage({ type: "precache", urls });
    } catch (error) {
      console.warn("[pwa] Service worker registration failed", error);
    }
  });
}
