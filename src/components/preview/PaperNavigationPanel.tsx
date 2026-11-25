/** @jsxImportSource react */
import * as React from 'react';
import moonIcon from '@phosphor-icons/core/assets/regular/moon.svg?url';
import { type PaperMenuSection } from './PaperNavigationData';

export function NavLabel({ section }: { section: PaperMenuSection }) {
  return <><img src={section.icon} alt="" width="20" height="20" /><span className="paper-nav-label">{section.label}</span></>;
}

function subscribeTheme(update: () => void) {
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}
const darkTheme = () => document.documentElement.dataset.theme === 'dark';

/**
 * The site theme lives in src/scripts/theme.ts. It already follows the stored choice
 * through the storage event, so the switch saves the choice and replays that event:
 * the page gets the same transition as the footer toggle, revealed from the centre.
 */
function ThemeSwitch() {
  const dark = React.useSyncExternalStore(subscribeTheme, darkTheme, () => false);
  const toggle = () => {
    const theme = darkTheme() ? 'light' : 'dark';
    try { localStorage.setItem('atrani-theme', theme); } catch { /* The page still switches. */ }
    window.dispatchEvent(new StorageEvent('storage', { key: 'atrani-theme', newValue: theme }));
  };
  return (
    <button type="button" role="switch" aria-checked={dark} className="paper-theme-switch" onClick={toggle}>
      <img src={moonIcon} alt="" width="18" height="18" />
      <span>Тёмная тема</span>
      <span className="paper-switch-track" aria-hidden="true" />
    </button>
  );
}

export function PaperNavigationPanel({ section, link: Link = 'a' }: {
  section: PaperMenuSection;
  link?: React.ElementType<React.AnchorHTMLAttributes<HTMLAnchorElement>>;
}) {
  const groups = section.groups ?? [];
  return (
    <section className="paper-menu-sheet" data-panel={section.id} aria-label={section.label}>
      {section.image && <div className="paper-panel-photo" style={{ backgroundImage: `url("${section.image.preview}")` }}>
        <img src={section.image.src} alt="" width="560" height="420" loading="eager" decoding="async" />
        <h2>{section.label}</h2>
      </div>}
      {groups.map((group, index) => (
        <div className="paper-menu-group" key={group.title ?? section.id}>
          {group.title && <h2>{group.title}</h2>}
          <ul className="paper-menu-routes">
            {group.links.map(item => (
              <li key={item.href}><Link href={item.href} data-all={item.all ? '' : undefined}>
                {!item.all && <img src={item.icon} alt="" width="18" height="18" />}
                <span className="paper-route-text">
                  <span>{item.label}</span>
                  {item.note && <small>{item.note}</small>}
                </span>
                {item.all && <img src={item.icon} alt="" width="18" height="18" />}
              </Link></li>
            ))}
          </ul>
          {section.themeSwitch && index === groups.length - 1 && <ThemeSwitch />}
        </div>
      ))}
    </section>
  );
}
