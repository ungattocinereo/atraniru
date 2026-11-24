/** @jsxImportSource react */
import * as React from 'react';
import { preload } from 'react-dom';
import { NavigationMenu } from '@animate-ui/react/primitives/base-ui/navigation-menu';
import { getMenuSections } from './PaperNavigationData';
import { NavLabel, PaperNavigationPanel } from './PaperNavigationPanel';

const panelTransition = { type: 'tween', duration: 0.28, ease: [0.22, 0.72, 0.32, 1] } as const;
const panelExit = { type: 'tween', duration: 0.14, ease: 'easeOut' } as const;

function warmPhoto(src?: string) {
  if (src) preload(src, { as: 'image' });
}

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
    element?.setAttribute('data-interactive', '');
  }, []);
  return (
    <NavigationMenu.Root ref={nav} aria-label="Основные разделы" value={open} onValueChange={setOpen} delay={95} closeDelay={150}>
      <NavigationMenu.List className="paper-menu-list">
        {sections.map(section => (
          <NavigationMenu.Item key={section.id} value={section.id} className="paper-nav-item" data-section={section.id}
            onPointerEnter={() => warmPhoto(section.image?.src)} onFocus={() => warmPhoto(section.image?.src)}>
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
            <NavigationMenu.Content>
              <PaperNavigationPanel section={section} link={PageLink} />
            </NavigationMenu.Content>
          </NavigationMenu.Item>
        ))}
      </NavigationMenu.List>
      <NavigationMenu.Portal>
        <NavigationMenu.Positioner className="paper-menu-positioner" side="bottom" align="center"
          anchor={() => nav.current?.closest('header') ?? null} sideOffset={8} collisionPadding={8} positionMethod="absolute">
          <NavigationMenu.Popup className="paper-menu-popup" transition={panelTransition} exitTransition={panelExit}>
            <NavigationMenu.Viewport className="paper-menu-viewport" />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}
