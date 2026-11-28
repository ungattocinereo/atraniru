/** @jsxImportSource react */
import * as React from 'react';
import {
  type MenuLink, type PaperMenuSection, apartmentKindLabel, arrowIcon, arrowRightIcon, bedIcon, bedsLabel,
  calendarIcon, caretIcon, closeIcon, guestsLabel, moonIcon, pinIcon, svgMarkup, telegramIcon, themeSunIcon, usersIcon,
} from './PaperNavigationData';

type LinkComponent = React.ElementType<React.AnchorHTMLAttributes<HTMLAnchorElement>>;

/** A Phosphor Regular glyph that takes the text colour. */
export function Glyph({ svg, size = 20, className }: { svg: string; size?: number; className?: string }) {
  return <span className={'paper-glyph' + (className ? ' ' + className : '')} aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: svgMarkup(svg, size) }} />;
}

export function NavLabel({ section }: { section: PaperMenuSection }) {
  return <>
    <Glyph svg={section.icon} className="paper-nav-icon" />
    {section.id === 'more' && <Glyph svg={closeIcon} className="paper-nav-icon paper-nav-close" />}
    <span className="paper-nav-label">{section.label}</span>
    {section.id !== 'more' && <Glyph svg={caretIcon} size={14} className="paper-caret" />}
  </>;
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
      <span className="paper-theme-badge"><Glyph svg={dark ? themeSunIcon : moonIcon} size={22} /></span>
      <span>Тёмная тема</span>
      <span className="paper-switch-track" aria-hidden="true" />
    </button>
  );
}

/** Which row the details card shows: the hovered or focused one, else the current page, else the first. */
function usePick(links: MenuLink[], path: string) {
  const current = links.find(link => link.href.split('#')[0] === path && !link.href.includes('#'));
  const [picked, setPicked] = React.useState(current?.href ?? links[0]?.href);
  const pick = (href: string) => ({ onMouseEnter: () => setPicked(href), onFocus: () => setPicked(href) });
  return [links.find(link => link.href === picked) ?? links[0], pick] as const;
}

function ExperiencePanel({ section, link: Link, path }: { section: PaperMenuSection; link: LinkComponent; path: string }) {
  const group = section.groups[0];
  const [active, pick] = usePick(group.links, path);
  return (
    <section className="paper-menu-sheet" data-panel="experience" aria-label={section.label}>
      <div className="paper-menu-group">
        <h2 className="paper-menu-heading"><Glyph svg={group.icon} size={16} />{group.title}</h2>
        <ul className="paper-menu-routes">
          {group.links.map(item => (
            <li key={item.href}><Link href={item.href} className="paper-route paper-route--tour" data-active={item === active ? '' : undefined} {...pick(item.href)}>
              <span className="paper-route-dot"><Glyph svg={item.icon} /></span>
              <span className="paper-route-text"><strong>{item.label}</strong>{item.note && <small>{item.note}</small>}</span>
              {item.price && <span className="n-tag n-tag--sm">{item.price}</span>}
            </Link></li>
          ))}
        </ul>
        {section.all && <Link href={section.all.href} className="paper-menu-all">{section.all.label}<Glyph svg={arrowRightIcon} size={18} /></Link>}
      </div>
      <aside className="paper-menu-card paper-menu-card--night">
        <div className="paper-menu-card-photo paper-menu-card-photo--arch">
          <Glyph svg={active.icon} size={72} className="paper-menu-card-fallback" />
          {active.image && <img key={active.image} src={active.image} alt="" width="560" height="336" decoding="async" />}
        </div>
        <p className="paper-menu-card-title">{active.label}</p>
        {active.description && <p className="paper-menu-card-text">{active.description}</p>}
        <Link href={active.href} className="n-btn n-btn--lantern n-btn--sm paper-menu-card-action" tabIndex={-1}>Подробнее<Glyph svg={arrowIcon} /></Link>
      </aside>
    </section>
  );
}

function ApartmentsPanel({ section, link: Link, path }: { section: PaperMenuSection; link: LinkComponent; path: string }) {
  const links = section.groups.flatMap(group => group.links);
  const [active, pick] = usePick(links, path);
  const room = active.apartment!;
  const tone = (id: string) => ({ '--apt-color': `var(--apt-${id})`, '--apt-tint': `var(--apt-${id}-tint)` }) as React.CSSProperties;
  return (
    <section className="paper-menu-sheet" data-panel="apartments" aria-label={section.label}>
      <div className="paper-menu-group">
        {section.groups.map(group => (
          <React.Fragment key={group.title}>
            <h2 className="paper-menu-heading"><Glyph svg={group.icon} size={16} />{group.title}<span className="paper-menu-count">{group.links.length}</span></h2>
            <ul className="paper-menu-routes">
              {group.links.map(item => (
                <li key={item.href}><Link href={item.href} className="paper-route paper-route--stay" data-active={item === active ? '' : undefined}
                  style={tone(item.apartment!.id)} {...pick(item.href)}>
                  <span className="paper-route-swatch"><Glyph svg={item.icon} size={18} /></span>
                  <strong translate="no">{item.label}</strong>
                  {item.apartment!.inquiryOnly && <span className="paper-route-flag">по&nbsp;запросу</span>}
                  <span className="paper-route-meta"><Glyph svg={usersIcon} size={16} /><span aria-hidden="true">{item.apartment!.guests}</span><span className="paper-sr">, {guestsLabel(item.apartment!.guests)}</span></span>
                  <span className="paper-route-meta"><Glyph svg={bedIcon} size={16} /><span aria-hidden="true">{item.apartment!.beds}</span><span className="paper-sr">, {bedsLabel(item.apartment!.beds)}</span></span>
                  <Glyph svg={arrowIcon} size={16} className="paper-route-arrow" />
                </Link></li>
              ))}
            </ul>
          </React.Fragment>
        ))}
        {section.all && <Link href={section.all.href} className="paper-menu-all">{section.all.label}<Glyph svg={arrowRightIcon} size={18} /></Link>}
      </div>
      <aside className="paper-menu-card paper-menu-card--stay" style={tone(room.id)}>
        <div className="paper-menu-card-photo">
          {active.image && <img key={active.image} src={active.image} alt="" width="636" height="336" decoding="async" />}
          <span className="paper-menu-kind"><span className="paper-route-swatch"><Glyph svg={active.icon} size={16} /></span>{apartmentKindLabel[room.kind]}</span>
        </div>
        <p className="paper-menu-card-title" translate="no">{active.label}</p>
        {active.description && <p className="paper-menu-card-text">{active.description}</p>}
        <p className="paper-menu-facts">
          <span><Glyph svg={pinIcon} size={16} />{room.place}</span>
          <span><Glyph svg={usersIcon} size={16} />{guestsLabel(room.guests)}</span>
          <span><Glyph svg={bedIcon} size={16} />{bedsLabel(room.beds)}</span>
        </p>
        <Link href={active.href} className="n-btn n-btn--lantern n-btn--sm paper-menu-card-action" tabIndex={-1}>
          <Glyph svg={calendarIcon} />{room.inquiryOnly ? 'Запросить даты' : 'Смотреть даты'}
        </Link>
      </aside>
    </section>
  );
}

function MorePanel({ section, link: Link }: { section: PaperMenuSection; link: LinkComponent }) {
  return (
    <section className="paper-menu-sheet" data-panel="more" aria-label={section.label}>
      <div className="paper-menu-columns">
        {section.groups.map(group => (
          <div className="paper-menu-group" key={group.title}>
            <h2 className="paper-menu-heading"><Glyph svg={group.icon} size={16} />{group.title}</h2>
            <ul className="paper-menu-routes">
              {group.links.map(item => (
                <li key={item.href}><Link href={item.href} className="paper-route paper-route--more">
                  <span className="paper-route-tile"><Glyph svg={item.icon} size={18} /></span>
                  <span className="paper-route-text"><strong>{item.label}</strong>{item.note && <small translate={item.latin ? 'no' : undefined}>{item.note}</small>}</span>
                </Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <aside className="paper-menu-aside">
        {section.channel && <Link href={section.channel.href} className="paper-menu-channel">
          <img src={section.channel.image} alt="" width="600" height="600" decoding="async" />
          <strong>{section.channel.label}</strong>
          <span>{section.channel.note}</span>
          <span className="paper-menu-channel-action"><Glyph svg={telegramIcon} />{section.channel.action}</span>
        </Link>}
        {section.themeSwitch && <ThemeSwitch />}
      </aside>
    </section>
  );
}

export function PaperNavigationPanel({ section, link = 'a', path = '/' }: {
  section: PaperMenuSection;
  link?: LinkComponent;
  path?: string;
}) {
  if (section.id === 'experience') return <ExperiencePanel section={section} link={link} path={path} />;
  if (section.id === 'apartments') return <ApartmentsPanel section={section} link={link} path={path} />;
  return <MorePanel section={section} link={link} />;
}
