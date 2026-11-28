// Run before styles and content so a saved dark theme never flashes light.
(() => {
  let preference = 'system';
  try {
    const stored = localStorage.getItem('atrani-theme');
    if (stored === 'light' || stored === 'dark') preference = stored;
  } catch { /* The system preference still works when storage is unavailable. */ }
  const theme = preference === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : preference;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themePreference = preference;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000A27' : '#F3F5F9');
})();
