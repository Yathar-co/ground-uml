// In-window menu bar, drawn only when GroundUML runs in a plain browser. In the
// desktop app the same menu tree is installed as the native OS menu instead.

import { useState } from 'react';
import { buildMenuTemplate } from '../../shared/menu';
import { menuPlatform } from '../shell/bridge';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';
import { MenuList } from './MenuList';
import { toMenuEntries } from './menuEntries';

const TEMPLATE = buildMenuTemplate(menuPlatform);

export function MenuBar() {
  const [open, setOpen] = useState<number | null>(null);
  const [anchor, setAnchor] = useState({ x: 0, y: 0 });
  // Re-render while open so enabled/checked states are current.
  useProject((s) => s.doc);
  useWorkspace((s) => (open === null ? 0 : s));

  const openAt = (index: number) => {
    const el = document.querySelector<HTMLElement>(`[data-menubar-index="${index}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    setAnchor({ x: r.left, y: r.bottom });
    setOpen(index);
  };

  const menu = open !== null ? TEMPLATE[open] : null;

  return (
    <div className="menubar" role="menubar">
      {TEMPLATE.map((m, i) =>
        m.kind === 'submenu' ? (
          <button
            key={m.label}
            data-menubar-index={i}
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            className={`menubar-item${open === i ? ' open' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault();
              if (open === i) setOpen(null);
              else openAt(i);
            }}
            onMouseEnter={() => open !== null && open !== i && openAt(i)}
          >
            {m.label}
          </button>
        ) : null,
      )}
      {menu && menu.kind === 'submenu' && (
        <MenuList
          key={open}
          items={toMenuEntries(menu.items)}
          x={anchor.x}
          y={anchor.y}
          onClose={() => setOpen(null)}
          onNavigate={(dir) => openAt((open! + dir + TEMPLATE.length) % TEMPLATE.length)}
        />
      )}
    </div>
  );
}
