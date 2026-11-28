/** @jsxImportSource react */
import * as React from 'react';
import { NavigationMenu } from '@base-ui/react/navigation-menu';
import { caretIcon, getMenuSections } from './PaperNavigationData';
import { Glyph, NavLabel, PaperNavigationPanel } from './PaperNavigationPanel';
import { createTabPill, currentMenuSection } from './PaperNavigationPill';

function PageLink(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <NavigationMenu.Link {...props} closeOnClick />;
}

export function PaperMenu({ preview, path }: { preview: boolean; path: string }) {
  const nav = React.useRef<HTMLElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const pill = React.useRef<ReturnType<typeof createTabPill> | null>(null);
  const input = React.useRef<'keyboard' | 'pointer'>('keyboard');
  const [open, setOpen] = React.useState<string | null>(null);
  const [hovered, setHovered] = React.useState<string | null>(null);
  const [focused, setFocused] = React.useState<string | null>(null);
  const sections = React.useMemo(() => getMenuSections(preview), [preview]);
  const current = currentMenuSection(path, sections);
  const selected = hovered ?? focused ?? open ?? current;

  React.useLayoutEffect(() => {
    if (!list.current) return;
    const animation = createTabPill(list.current);
    pill.current = animation;
    return () => {
      animation.destroy();
      pill.current = null;
    };
  }, []);

  React.useLayoutEffect(() => {
    pill.current?.select(selected);
  }, [selected]);

  React.useEffect(() => {
    const useKeyboard = () => { input.current = 'keyboard'; };
    const usePointer = () => { input.current = 'pointer'; };
    document.addEventListener('keydown', useKeyboard, true);
    document.addEventListener('pointerdown', usePointer, true);
    if (matchMedia('(hover: hover)').matches) {
      const hoveredItem = list.current?.querySelector<HTMLElement>('.paper-nav-item:hover');
      if (hoveredItem?.dataset.section) {
        setHovered(hoveredItem.dataset.section);
        setOpen(hoveredItem.dataset.section);
      }
    }
    return () => {
      document.removeEventListener('keydown', useKeyboard, true);
      document.removeEventListener('pointerdown', usePointer, true);
    };
  }, []);

  const resetPreview = () => {
    setHovered(null);
    setFocused(null);
  };

  return (
    <NavigationMenu.Root ref={nav} className="paper-nav" aria-label="Основные разделы" value={open} delay={80} closeDelay={190}
      onKeyDownCapture={event => { if (event.key === 'Escape') resetPreview(); }}
      onValueChange={(value, details) => {
        if (value === null && details.reason === 'escape-key') {
          // Move focus before WebKit blurs the focused link when the popup becomes inert.
          nav.current?.querySelector<HTMLElement>('.paper-shortcut[data-popup-open]')?.focus({ preventScroll: true });
          resetPreview();
        }
        setOpen(value);
      }}>
      <NavigationMenu.List ref={list} className="paper-menu-list" data-selected-section={selected ?? undefined}>
        {sections.map(section => (
          <NavigationMenu.Item key={section.id} value={section.id} className="paper-nav-item"
            data-section={section.id} data-section-current={current === section.id ? '' : undefined}
            data-selected={selected === section.id ? '' : undefined}
            onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(section.id); }}
            onPointerLeave={event => {
              if (event.pointerType === 'mouse') setHovered(value => value === section.id ? null : value);
            }}
            onFocusCapture={event => {
              const target = event.target as HTMLElement;
              // WebKit can report restored focus after a touch as focus-visible.
              if (input.current === 'keyboard' &&
                  target.matches('.paper-shortcut:focus-visible, .paper-disclosure:focus-visible')) setFocused(section.id);
            }}
            onBlurCapture={event => {
              const next = event.relatedTarget as HTMLElement | null;
              if (!next?.closest || next.closest('.paper-nav-item') !== event.currentTarget ||
                  !next.matches('.paper-shortcut, .paper-disclosure')) {
                setFocused(value => value === section.id ? null : value);
              }
            }}>
            <NavigationMenu.Trigger className="paper-shortcut"
              nativeButton={false} render={<a href={section.href ?? '#site-directory'} role="link"
                aria-current={path === section.href ? 'page' : current === section.id ? 'location' : undefined} />}
              onClick={section.href ? undefined : event => event.preventDefault()}>
              <NavLabel section={section} />
            </NavigationMenu.Trigger>
            {section.href && <a className="paper-disclosure paper-touch-disclosure" href={section.href + (section.id === 'apartments' ? '#apartments-list' : '#experiences')}
              aria-label={'Подразделы «' + section.label + '»'} aria-expanded={open === section.id}
              onClick={event => {
                event.preventDefault();
                resetPreview();
                setOpen(value => value === section.id ? null : section.id);
              }}>
              <Glyph svg={caretIcon} size={14} className="paper-caret" />
            </a>}
            <NavigationMenu.Content className="paper-menu-content">
              <PaperNavigationPanel section={section} link={PageLink} path={path} />
            </NavigationMenu.Content>
          </NavigationMenu.Item>
        ))}
      </NavigationMenu.List>
      <NavigationMenu.Portal>
        <NavigationMenu.Positioner className="paper-menu-positioner" side="bottom" align="end"
          anchor={() => nav.current} collisionPadding={8} positionMethod="absolute">
          <NavigationMenu.Popup className="paper-menu-popup" render={<div />}>
            <NavigationMenu.Viewport className="paper-menu-viewport" />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}
