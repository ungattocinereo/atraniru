/** @jsxImportSource react */
import * as React from 'react';
import { type PaperMenuSection } from './PaperNavigationData';

export function NavLabel({ section }: { section: PaperMenuSection }) {
  return <><img src={section.icon} alt="" width="20" height="20" /><span className="paper-nav-label">{section.label}</span></>;
}

export function PaperNavigationPanel({ section, link: Link = 'a' }: {
  section: PaperMenuSection;
  link?: React.ElementType<React.AnchorHTMLAttributes<HTMLAnchorElement>>;
}) {
  return (
    <section className="paper-menu-sheet" data-panel={section.id} aria-label={section.label}>
      {section.image && <div className="paper-panel-photo" style={{ backgroundImage: `url("${section.image.preview}")` }}>
        <img src={section.image.src} alt="" width="560" height="420" loading="eager" decoding="async" />
        <h2>{section.label}</h2>
      </div>}
      {section.groups?.map(group => (
        <div className="paper-menu-group" key={group.title ?? section.id}>
          {group.title && <h2>{group.title}</h2>}
          <ul className="paper-menu-routes">
            {group.links.map(item => (
              <li key={item.href}><Link href={item.href}>
                <img src={item.icon} alt="" width="18" height="18" />
                <span>{item.label}</span>
              </Link></li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
