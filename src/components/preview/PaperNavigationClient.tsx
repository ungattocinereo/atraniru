/** @jsxImportSource react */
import * as React from 'react';
import { NavigationMenu } from '@base-ui/react/navigation-menu';
import { getMenuSections } from './PaperNavigationData';
import { NavLabel, PaperNavigationPanel } from './PaperNavigationPanel';

function PageLink(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <NavigationMenu.Link {...props} closeOnClick />;
}

export function PaperMenu({ preview, path }: { preview: boolean; path: string }) {
  const nav = React.useRef<HTMLElement>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const sections = React.useMemo(() => getMenuSections(preview), [preview]);
  React.useEffect(() => {
    const element = nav.current;
    if (matchMedia('(hover: hover)').matches) {
      const hovered = element?.querySelector<HTMLElement>('[data-section]:hover');
      if (hovered) setOpen(hovered.dataset.section ?? null);
    }
  }, []);
  return (
    <NavigationMenu.Root ref={nav} aria-label="Основные разделы" value={open} delay={80} closeDelay={190}
      onValueChange={(value, details) => {
        if (value === null && details.reason === 'escape-key') {
          // Move focus before WebKit blurs the focused link when the popup becomes inert.
          nav.current?.querySelector<HTMLElement>('.paper-shortcut[data-popup-open]')?.focus({ preventScroll: true });
        }
        setOpen(value);
      }}>
      <NavigationMenu.List className="paper-menu-list">
        {sections.map(section => (
          <NavigationMenu.Item key={section.id} value={section.id} className="paper-nav-item" data-section={section.id}>
            <NavigationMenu.Trigger className="paper-shortcut" aria-label={section.label} title={section.label}
              nativeButton={false} render={<a href={section.href ?? '#site-directory'} role="link"
                aria-current={path === section.href ? 'page' : undefined} />}
              onClick={section.href ? undefined : event => event.preventDefault()}>
              <NavLabel section={section} />
            </NavigationMenu.Trigger>
            {section.href && <a className="paper-disclosure paper-touch-disclosure" href={section.href + (section.id === 'apartments' ? '#apartments-list' : '#experiences')}
              aria-label={'Подразделы «' + section.label + '»'} aria-expanded={open === section.id}
              onClick={event => { event.preventDefault(); setOpen(value => value === section.id ? null : section.id); }}>
              <span className="paper-caret" />
            </a>}
            <NavigationMenu.Content className="paper-menu-content">
              <PaperNavigationPanel section={section} link={PageLink} />
            </NavigationMenu.Content>
          </NavigationMenu.Item>
        ))}
      </NavigationMenu.List>
      <NavigationMenu.Portal>
        <NavigationMenu.Positioner className="paper-menu-positioner" side="bottom" align="center"
          anchor={() => nav.current?.closest('header') ?? null} collisionPadding={8} positionMethod="absolute">
          <NavigationMenu.Popup className="paper-menu-popup" render={<div />}>
            <NavigationMenu.Viewport className="paper-menu-viewport" />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}
