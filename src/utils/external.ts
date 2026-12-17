const isTauri =
  typeof window !== 'undefined' &&
  ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);

/**
 * Opens an external URL. Inside the Tauri desktop shell this uses the OS
 * default browser via the opener plugin; on web it falls back to
 * window.open. Safe to call from both environments.
 */
export async function openExternal(url: string): Promise<void> {
  if (isTauri) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // Plugin unavailable — fall through to window.open
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
