/** Makes the app installable with an offline screen. The app works the same without it. */
export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  } catch (error) {
    // Blocked storage or private browsing: only the offline screen is missing.
    console.warn('The offline screen is unavailable.', error);
  }
}
