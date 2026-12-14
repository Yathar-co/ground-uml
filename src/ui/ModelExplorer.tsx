// Model Explorer: the project's element tree. Select, open diagrams
// (double-click / Enter), rename inline (F2), delete, add diagrams and
// elements via the context menu, drag elements onto a diagram to show them,
// and drag elements onto a package to move them.

import { useEffect, useMemo, useRef, useState } from 'react';
import { DIAGRAM_TYPE_MAP, isDiagramType } from '../../shared/diagramTypes';
import { deleteElement } from '../app/commands';
import { addFeature, featureKindsFor, moveElementTo } from '../app/editing';
import { addChild, descendants, updateElem, type Doc, type Elem } from '../model/core';
import { iconForType, PACKAGE_TYPES } from '../model/kinds';
import { ancestors, canDelete, canOwnDiagrams, displayName, explorerChildren, typeLabel, uniqueChildName } from '../model/project';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';
import { Icon } from './icons';
import { MenuList, type MenuEntry } from './MenuList';
import { addDiagramEntries } from './menuEntries';

export const ELEMENT_DRAG_TYPE = 'application/x-grounduml-element';

interface Row { el: Elem; depth: number; hasChildren: boolean }

function visibleRows(doc: Doc, expanded: Set<string>): Row[] {
  const rows: Row[] = [];
  const walk = (id: string, depth: number) => {
    const el = doc.elements[id];
    if (!el) return;
    const kids = explorerChildren(doc, el);
    rows.push({ el, depth, hasChildren: kids.length > 0 });
    if (expanded.has(id)) kids.forEach((c) => walk(c._id, depth + 1));
  };
  walk(doc.rootId, 0);
  return rows;
}

function RenameInput({ el, onDone }: { el: Elem; onDone: () => void }) {
  const [value, setValue] = useState(String(el.name ?? ''));
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const commit = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const name = value.trim();
    if (save && name && name !== el.name) useProject.getState().apply(`Rename to ${name}`, (d) => updateElem(d, el._id, { name }));
    onDone();
  };
  return (
    <input
      ref={ref}
      className="tree-rename"
      value={value}
      spellCheck={false}
      aria-label="New name"
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => commit(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') commit(true);
        else if (e.key === 'Escape') commit(false);
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}

const NEW_ELEMENTS: [string, string][] = [
  ['UMLPackage', 'Package'], ['UMLClass', 'Class'], ['UMLInterface', 'Interface'], ['UMLEnumeration', 'Enumeration'],
  ['UMLDataType', 'Data Type'], ['UMLActor', 'Actor'], ['UMLUseCase', 'Use Case'], ['UMLComponent', 'Component'], ['UMLNode', 'Node'],
];

function addModelElement(parentId: string, type: string, label: string) {
  let id = '';
  useProject.getState().apply(`Add ${label}`, (d) => {
    const r = addChild(d, parentId, 'ownedElements', { _type: type, name: uniqueChildName(d, parentId, label.replace(/\s/g, '')) });
    id = r.id;
    return r.doc;
  });
  const ws = useWorkspace.getState();
  ws.select([id]);
  ws.setRenaming(id);
}

export function ModelExplorer() {
  const doc = useProject((s) => s.doc);
  const generation = useProject((s) => s.generation);
  const selection = useWorkspace((s) => s.selection);
  const renamingId = useWorkspace((s) => s.renamingId);
  const activeDiagramId = useWorkspace((s) => s.activeDiagramId);
  const { select, openDiagram, setRenaming } = useWorkspace.getState();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const dragged = useRef<string | null>(null);

  // Expand the root and its models whenever a project is created or opened.
  useEffect(() => {
    if (!doc) return;
    setExpanded(new Set([doc.rootId, ...((doc.elements[doc.rootId].ownedElements ?? []) as string[])]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation]);

  // Reveal the selected element (e.g. a diagram just added from the menu).
  const selected = selection[0];
  useEffect(() => {
    if (!doc || !selected || !doc.elements[selected]) return;
    const anc = ancestors(doc, selected).map((a) => a._id);
    setExpanded((prev) => (anc.every((a) => prev.has(a)) ? prev : new Set([...prev, ...anc])));
    requestAnimationFrame(() => {
      treeRef.current?.querySelector('.tree-row.selected')?.scrollIntoView({ block: 'nearest' });
    });
  }, [doc, selected]);

  const rows = useMemo(() => (doc ? visibleRows(doc, expanded) : []), [doc, expanded]);

  if (!doc) {
    return <div className="panel-empty">No project is open.</div>;
  }

  const toggle = (id: string, open?: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      const want = open ?? !next.has(id);
      if (want) next.add(id);
      else next.delete(id);
      return next;
    });

  const activate = (el: Elem) => {
    if (isDiagramType(el._type)) openDiagram(el._id);
    else toggle(el._id);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (renamingId) return;
    const idx = rows.findIndex((r) => r.el._id === selected);
    const row = rows[idx];
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (rows[idx + 1]) select([rows[idx + 1].el._id]);
        else if (idx === -1 && rows[0]) select([rows[0].el._id]);
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (idx > 0) select([rows[idx - 1].el._id]);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (row?.hasChildren) {
          if (!expanded.has(row.el._id)) toggle(row.el._id, true);
          else if (rows[idx + 1]) select([rows[idx + 1].el._id]);
        }
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (row && expanded.has(row.el._id) && row.hasChildren) toggle(row.el._id, false);
        else if (row?.el._parent) select([row.el._parent]);
        break;
      case 'Enter':
        e.preventDefault();
        if (row) activate(row.el);
        break;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        e.stopPropagation();
        if (row && canDelete(doc, row.el._id)) deleteElement(row.el._id);
        break;
    }
  };

  const contextEntries = (id: string): MenuEntry[] => {
    const el = doc.elements[id];
    const entries: MenuEntry[] = [];
    if (isDiagramType(el._type)) {
      entries.push({ kind: 'item', label: 'Open Diagram', icon: DIAGRAM_TYPE_MAP[el._type].icon, onSelect: () => openDiagram(id) });
      entries.push({ kind: 'separator' });
    }
    if (canOwnDiagrams(el._type) || el._type === 'Project') {
      entries.push({ kind: 'submenu', label: 'Add Diagram', icon: 'addDiagram', items: addDiagramEntries(true) });
    }
    if (PACKAGE_TYPES.has(el._type)) {
      entries.push({
        kind: 'submenu', label: 'Add Element', icon: 'plus',
        items: NEW_ELEMENTS.map(([type, label]) => ({ kind: 'item' as const, label, icon: iconForType(type), onSelect: () => addModelElement(id, type, label) })),
      });
    }
    const features = featureKindsFor(el);
    if (features.length) {
      entries.push({ kind: 'separator' });
      for (const f of features) {
        entries.push({ kind: 'item', label: `Add ${f === 'literal' ? 'Literal' : f[0].toUpperCase() + f.slice(1)}`, icon: f === 'operand' ? 'fragment' : f, onSelect: () => { select([id]); addFeature(f, id); } });
      }
    }
    if (entries.length && entries[entries.length - 1].kind !== 'separator') entries.push({ kind: 'separator' });
    entries.push({ kind: 'item', label: 'Rename', icon: 'pencil', accelerator: 'F2', onSelect: () => setRenaming(id) });
    entries.push({ kind: 'item', label: 'Delete from Model', icon: 'trash', disabled: !canDelete(doc, id), onSelect: () => deleteElement(id) });
    return entries;
  };

  const canDropInto = (targetId: string, draggedId: string | null) => {
    const t = doc.elements[targetId];
    if (!t || !PACKAGE_TYPES.has(t._type) || !draggedId || !doc.elements[draggedId]) return false;
    return draggedId !== targetId && !descendants(doc, draggedId).includes(targetId) && doc.elements[draggedId]._parent !== targetId;
  };
  return (
    <div
      ref={treeRef}
      className="tree"
      role="tree"
      aria-label="Model Explorer"
      aria-multiselectable="true"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {rows.map(({ el, depth, hasChildren }) => {
        const isSel = selection.includes(el._id);
        const isOpen = expanded.has(el._id);
        const name = displayName(doc, el);
        const unnamed = !String(el.name ?? '').trim();
        return (
          <div
            key={el._id}
            role="treeitem"
            aria-selected={isSel}
            aria-expanded={hasChildren ? isOpen : undefined}
            aria-level={depth + 1}
            data-id={el._id}
            className={`tree-row${isSel ? ' selected' : ''}${el._id === activeDiagramId ? ' active-diagram' : ''}${dropTarget === el._id ? ' drop-target' : ''}`}
            style={{ paddingLeft: 6 + depth * 14 }}
            title={`${typeLabel(el._type, el)}${isDiagramType(el._type) ? ' — double-click to open' : el._id !== doc.rootId && !/Diagram$/.test(el._type) ? ' — drag onto a diagram to show it' : ''}`}
            draggable={el._id !== doc.rootId && renamingId !== el._id}
            onDragStart={(e) => {
              dragged.current = el._id;
              e.dataTransfer.setData(ELEMENT_DRAG_TYPE, el._id);
              e.dataTransfer.effectAllowed = 'copyMove';
            }}
            onDragEnd={() => { dragged.current = null; setDropTarget(null); }}
            onDragOver={(e) => {
              if (canDropInto(el._id, dragged.current)) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setDropTarget(el._id);
              }
            }}
            onDragLeave={() => setDropTarget((t) => (t === el._id ? null : t))}
            onDrop={(e) => {
              e.preventDefault();
              setDropTarget(null);
              const id = e.dataTransfer.getData(ELEMENT_DRAG_TYPE);
              if (canDropInto(el._id, id)) {
                moveElementTo(id, el._id);
                toggle(el._id, true);
              }
            }}
            onMouseDown={(e) => {
              if (e.button !== 0 && e.button !== 2) return;
              if ((e.metaKey || e.ctrlKey) && e.button === 0) {
                select(isSel ? selection.filter((s) => s !== el._id) : [...selection, el._id]);
              } else if (!isSel || e.button === 0) select([el._id]);
            }}
            onDoubleClick={() => activate(el)}
            onContextMenu={(e) => {
              e.preventDefault();
              select([el._id]);
              setMenu({ x: e.clientX, y: e.clientY, id: el._id });
            }}
          >
            <span
              className={`tree-twisty${hasChildren ? '' : ' leaf'}`}
              onMouseDown={(e) => {
                e.stopPropagation();
                if (hasChildren) toggle(el._id);
              }}
            >
              {hasChildren && <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={12} />}
            </span>
            <Icon name={DIAGRAM_TYPE_MAP[el._type]?.icon ?? iconForType(el._type, el)} className={`tree-icon kind-${DIAGRAM_TYPE_MAP[el._type]?.category ?? 'element'}`} />
            {renamingId === el._id ? (
              <RenameInput el={el} onDone={() => { setRenaming(null); treeRef.current?.focus(); }} />
            ) : (
              <span className={`tree-label${unnamed && !isDiagramType(el._type) && !/^\(/.test(name) ? ' unnamed' : ''}`}>{name || '(unnamed)'}</span>
            )}
          </div>
        );
      })}
      {menu && doc.elements[menu.id] && (
        <MenuList items={contextEntries(menu.id)} x={menu.x} y={menu.y} onClose={() => setMenu(null)} />
      )}
    </div>
  );
}
