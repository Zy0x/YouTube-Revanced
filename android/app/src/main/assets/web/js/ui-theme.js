/* User-facing color theme preference: system, dark, or light. */
(() => {
  const key = 'rvx_theme_preference';
  const systemTheme = window.matchMedia?.('(prefers-color-scheme: light)');

  function readPreference() {
    try {
      const value = localStorage.getItem(key);
      return ['system', 'dark', 'light'].includes(value) ? value : 'system';
    } catch (_) { return 'system'; }
  }

  function applyPreference(value = readPreference()) {
    const preference = ['system', 'dark', 'light'].includes(value) ? value : 'system';
    const effective = preference === 'system' ? (systemTheme?.matches ? 'light' : 'dark') : preference;
    document.documentElement.dataset.rvxTheme = effective;
    const meta = document.querySelector('meta[name="theme-color"]');
    const surface = effective === 'light' ? '#f5f2ed' : '#151412';
    if (meta) meta.content = surface;
    try { window.RVXNativeBridge?.setSystemBars?.(surface, effective === 'light'); } catch (_) {}
    const select = document.getElementById('themePreference');
    if (select && select.value !== preference) select.value = preference;
    const note = document.getElementById('themePreferenceNote');
    if (note) note.textContent = preference === 'system'
      ? 'Tema mengikuti pengaturan perangkat Anda.'
      : `Tema ${preference === 'light' ? 'terang' : 'gelap'} aktif di semua halaman.`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyPreference();
    document.getElementById('themePreference')?.addEventListener('change', event => {
      const preference = event.target.value;
      try { localStorage.setItem(key, preference); } catch (_) {}
      applyPreference(preference);
    });
    const updateSystemTheme = () => {
      if (readPreference() === 'system') applyPreference('system');
    };
    if (systemTheme?.addEventListener) systemTheme.addEventListener('change', updateSystemTheme);
    else systemTheme?.addListener?.(updateSystemTheme);
  }, { once: true });

  // Set the surface before the rest of the app initializes to prevent a theme flash.
  applyPreference();
})();
