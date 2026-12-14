// Popup menu used for context menus, toolbar dropdowns and (in browser mode)
// the in-window menu bar. Supports submenus, checkmarks, accelerators and
// keyboard navigation (arrows, Enter, Escape).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

export type MenuEntry =
  | { kind: 'item'; label: string; onSelect: () => void; accelerator?: string; checked?: boolean; disabled?: boolean; icon?: string; title?: string }
  | { kind: 'separator' }
  | { kind: 'submenu'; label: string; items: MenuEntry[]; icon?: string; disabled?: boolean };

interface MenuListProps {
  items: MenuEntry[];
  x: number;
  y: number;
  onClose: () => void;
  /** Nested level; submenus don't install their own outside-click handlers. */
  nested?: boolean;
  /** Keep keyboard focus in this list (top-level popups). */
  autoFocus?: boolean;
  /** Notified when ←/→ is pressed at the top level (menu bar navigation). */
  onNavigate?: (dir: 1 | -1) => void;
  /** Closes the whole menu tree (set for submenus). */
  closeRoot?: () => void;
  className?: string;
}

const isActionable = (e: MenuEntry) => e.kind !== 'separator' && !e.disabled;

export function MenuList({ items, x, y, onClose, nested, autoFocus = true, onNavigate, closeRoot, className }: MenuListProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [active, setActive] = useState(-1);
  const [openSub, setOpenSub] = useState<number | null>(null);
  const [subPos, setSubPos] = useState({ x: 0, y: 0 });
  /** Submenus opened from the keyboard take focus; hover-opened ones don't. */
  const [subFocus, setSubFocus] = useState(false);

  // Keep the menu on screen.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = x + r.width > window.innerWidth - 4 ? Math.max(4, nested ? x - r.width - 200 : window.innerWidth - r.width - 4) : x;
    const ny = y + r.height > window.innerHeight - 4 ? Math.max(4, window.innerHeight - r.height - 4) : y;
    setPos({ x: nx, y: ny });
  }, [x, y, nested]);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    if (nested) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.menu-popup')) onClose();
    };
    const onBlur = () => onClose();
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [nested, onClose]);

  const openSubmenuAt = (index: number, row: HTMLElement | null, focus = false) => {
    if (!row) return;
    const r = row.getBoundingClientRect();
    setSubPos({ x: r.right - 2, y: r.top - 4 });
    setSubFocus(focus);
    setOpenSub(index);
  };

  const activate = (index: number, row: HTMLElement | null, fromKeyboard = false) => {
    const entry = items[index];
    if (!entry || !isActionable(entry)) return;
    if (entry.kind === 'submenu') openSubmenuAt(index, row, fromKeyboard);
    else if (entry.kind === 'item') {
      (closeRoot ?? onClose)();
      entry.onSelect();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (openSub !== null && e.key !== 'Escape' && e.key !== 'ArrowLeft') return; // handled by submenu
    const move = (dir: 1 | -1) => {
      let i = active;
      for (let n = 0; n < items.length; n++) {
        i = (i + dir + items.length) % items.length;
        if (isActionable(items[i])) break;
      }
      setActive(i);
    };
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); move(1); break;
      case 'ArrowUp': e.preventDefault(); move(-1); break;
      case 'ArrowRight':
        e.preventDefault();
        if (items[active]?.kind === 'submenu') activate(active, ref.current?.children[active] as HTMLElement, true);
        else onNavigate?.(1);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (openSub !== null) setOpenSub(null);
        else if (nested) onClose();
        else onNavigate?.(-1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        activate(active, ref.current?.children[active] as HTMLElement, true);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        if (openSub !== null) setOpenSub(null);
        else onClose();
        break;
    }
  };

  const sub = openSub !== null ? items[openSub] : null;

  return (
    <>
      <div
        ref={ref}
        className={`menu-popup${className ? ` ${className}` : ''}`}
        style={{ left: pos.x, top: pos.y }}
        role="menu"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
      >
        {items.map((entry, i) => {
          if (entry.kind === 'separator') return <div key={i} className="menu-sep" role="separator" />;
          const disabled = !!entry.disabled;
          const content: ReactNode = (
            <>
              <span className="menu-check">{entry.kind === 'item' && entry.checked ? <Icon name="check" size={14} /> : entry.icon ? <Icon name={entry.icon} size={14} /> : null}</span>
              <span className="menu-label">{entry.label}</span>
              <span className="menu-accel">
                {entry.kind === 'item' ? entry.accelerator : <Icon name="chevronRight" size={12} />}
              </span>
            </>
          );
          return (
            <div
              key={i}
              role={entry.kind === 'item' && entry.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={entry.kind === 'item' && entry.checked !== undefined ? entry.checked : undefined}
              aria-disabled={disabled || undefined}
              aria-haspopup={entry.kind === 'submenu' || undefined}
              title={entry.kind === 'item' ? entry.title : undefined}
              className={`menu-row${disabled ? ' disabled' : ''}${active === i || openSub === i ? ' active' : ''}`}
              onMouseEnter={(e) => {
                setActive(i);
                if (entry.kind === 'submenu' && !disabled) openSubmenuAt(i, e.currentTarget);
                else setOpenSub(null);
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => activate(i, e.currentTarget)}
            >
              {content}
            </div>
          );
        })}
      </div>
      {sub && sub.kind === 'submenu' && (
        <MenuList
          nested
          autoFocus={subFocus}
          items={sub.items}
          x={subPos.x}
          y={subPos.y}
          onClose={() => {
            setOpenSub(null);
            ref.current?.focus();
          }}
          closeRoot={closeRoot ?? onClose}
          className={className}
        />
      )}
    </>
  );
}
