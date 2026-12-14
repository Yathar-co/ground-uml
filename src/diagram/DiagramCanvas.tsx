// Diagram canvas (SVG): renders the diagram and handles all direct
// manipulation — selection (click, shift/⌘-click, marquee), moving with live
// preview, resizing, creating shapes (click, drag to size, or drop from the
// toolbox/explorer), connecting with relationship tools, in-place text
// editing (double-click), context menus, pan and zoom.

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { DIAGRAM_TYPE_MAP } from '../../shared/diagramTypes';
import { FILL_PREFIX, LINE_COLORS, LINE_PREFIX, STYLE_COLORS } from '../../shared/commands';
import { isEnabled, runCommand } from '../app/commands';
import {
  addExistingElement, addFeature, commitInlineText, connectViews, createNodeAt, featureKindsFor, moveDoc, movableSet, resizeDoc, selectViews,
} from '../app/editing';
import { isTextEditingTarget } from '../app/textFocus';
import type { Doc } from '../model/core';
import { connectionError, resolveTool } from '../model/kinds';
import { formatAttribute, formatOperation } from '../model/notation';
import { isEdgeView, modelOf, type Rect } from '../model/project';
import { useProject } from '../store/projectStore';
import { useWorkspace, type InlineEdit } from '../store/workspaceStore';
import { Icon } from '../ui/icons';
import { MenuList, type MenuEntry } from '../ui/MenuList';
import { ELEMENT_DRAG_TYPE } from '../ui/ModelExplorer';
import { TOOL_DRAG_TYPE } from '../ui/Toolbox';
import { center, polylinePath, rectsIntersect, type Pt } from './geometry';
import { FIXED_SHAPES, LINE_H, regionAt, textRegions, type NodeLayout } from './layout';
import { buildScene, DiagramDrawing, type Scene } from './render';
import { DEFAULT_VIEWPORT, panBy, rectFromPoints, screenToModel, snap, zoomAt, type Point, type Viewport } from './viewport';

type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MIN_SIZE = 12;
const DRAG_THRESHOLD = 3;

type Drag =
  | { kind: 'pan'; start: Point; vp: Viewport; pointerId: number }
  | { kind: 'marquee'; start: Point; current: Point; pointerId: number; additive: string[] }
  | { kind: 'move'; start: Point; pointerId: number; set: { nodes: string[]; messages: string[] }; anchor: Rect | null; dx: number; dy: number; moved: boolean }
  | { kind: 'resize'; start: Point; pointerId: number; viewId: string; handle: Handle; orig: Rect; rect: Rect }
  | { kind: 'connect'; pointerId: number; tool: string; tailId: string; from: Pt; to: Pt; targetId: string | null; error: string | null }
  | { kind: 'create'; pointerId: number; tool: string; start: Pt; current: Pt };

function handlePoint(r: Rect, h: Handle): Pt {
  const x = h.includes('w') ? r.x : h.includes('e') ? r.x + r.width : r.x + r.width / 2;
  const y = h.includes('n') ? r.y : h.includes('s') ? r.y + r.height : r.y + r.height / 2;
  return { x, y };
}

const HANDLE_CURSOR: Record<Handle, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };

export function DiagramCanvas({ diagramId }: { diagramId: string }) {
  const doc = useProject((s) => s.doc);
  const diagram = doc?.elements[diagramId];
  const vp = useWorkspace((s) => s.viewports[diagramId] ?? DEFAULT_VIEWPORT);
  const grid = useWorkspace((s) => s.grid);
  const activeTool = useWorkspace((s) => s.activeTool);
  const selectedViews = useWorkspace((s) => s.selectedViews);
  const inlineEdit = useWorkspace((s) => s.inlineEdit);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; entries: MenuEntry[] } | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const patternId = useId().replace(/:/g, '');
  const vpRef = useRef(vp);
  vpRef.current = vp;

  const ws = useWorkspace.getState;
  const setVp = (next: Viewport) => ws().setViewport(diagramId, next);

  // While moving, render a preview document; resizing previews one rectangle.
  const renderDoc: Doc | null = useMemo(() => {
    if (!doc) return null;
    if (drag?.kind === 'move' && drag.moved) return moveDoc(doc, drag.set, drag.dx, drag.dy);
    if (drag?.kind === 'resize') return resizeDoc(doc, drag.viewId, drag.rect);
    return doc;
  }, [doc, drag]);

  const scene: Scene | null = useMemo(
    () => (renderDoc && renderDoc.elements[diagramId] ? buildScene(renderDoc, diagramId) : null),
    [renderDoc, diagramId],
  );
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const localPoint = (e: { clientX: number; clientY: number }): Point => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toModel = (e: { clientX: number; clientY: number }): Pt => screenToModel(vpRef.current, localPoint(e));
  const snapPt = (p: Pt): Pt => (grid.snap ? { x: snap(p.x, grid.size), y: snap(p.y, grid.size) } : { x: Math.round(p.x), y: Math.round(p.y) });

  /** The view under a client point (top-most), ignoring overlays. */
  const viewAtClient = (clientX: number, clientY: number): string | null => {
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      if (!svgRef.current?.contains(el)) continue;
      const hit = (el as Element).closest('[data-view-id]');
      if (hit) return hit.getAttribute('data-view-id');
    }
    return null;
  };

  // Canvas size (used to zoom around the centre from menus/toolbar).
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      ws().setCanvasSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ws]);

  // Wheel: scroll pans, Ctrl/⌘+wheel or trackpad pinch zooms around the pointer.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const cur = vpRef.current;
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025));
        ws().setViewport(diagramId, zoomAt(cur, cur.zoom * factor, localPoint(e)));
      } else {
        const scale = e.deltaMode === 1 ? 16 : 1;
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        ws().setViewport(diagramId, panBy(cur, -dx * scale, -dy * scale));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [diagramId, ws]);

  // Space held = temporary hand tool.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTextEditingTarget(e.target) && !ws().dialog) {
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    const blur = () => setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [ws]);

  // Pointer coordinates for the status bar, throttled to one update per frame.
  const pendingCursor = useRef<Point | null>(null);
  const rafId = useRef(0);
  const reportCursor = (p: Point | null) => {
    pendingCursor.current = p;
    if (rafId.current) return;
    rafId.current = requestAnimationFrame(() => {
      rafId.current = 0;
      ws().setCursor(pendingCursor.current);
    });
  };
  useEffect(() => () => cancelAnimationFrame(rafId.current), []);

  if (!diagram || !doc || !renderDoc || !scene) return null;
  const def = DIAGRAM_TYPE_MAP[diagram._type];
  const toolKinds = resolveTool(activeTool, diagram._type);

  const finishToolUse = () => {
    if (!ws().toolLocked) ws().setTool('select');
  };

  const startEditAt = (viewId: string, p: Pt) => {
    const v = doc.elements[viewId];
    if (!v) return;
    if (isEdgeView(v)) {
      if (modelOf(doc, v)) ws().setInlineEdit({ viewId, target: 'name' });
      return;
    }
    const l = scene.layouts.get(viewId);
    if (!l) return;
    const region = regionAt(doc, l, p);
    if (region) ws().setInlineEdit({ viewId, target: region.target, rowId: region.rowId });
  };

  // ---- Pointer handling ------------------------------------------------------------

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    setMenu(null);
    const p = localPoint(e);
    const m = toModel(e);
    const wantsPan = e.button === 1 || (e.button === 0 && (activeTool === 'hand' || spaceDown));
    // Commits an open in-place editor and takes focus away from panels.
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (wantsPan) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'pan', start: p, vp, pointerId: e.pointerId });
      return;
    }
    if (e.button !== 0) return;
    const target = e.target as Element;
    const handle = target.closest('[data-handle]');
    const viewId = target.closest('[data-view-id]')?.getAttribute('data-view-id') ?? null;

    // Relationship tool: drag from one element to another.
    if (toolKinds.edge) {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (!viewId || isEdgeView(doc.elements[viewId])) {
        ws().log(`Drag from one element to another to create a ${toolKinds.edge.label}.`, 'warn');
        return;
      }
      setDrag({ kind: 'connect', pointerId: e.pointerId, tool: activeTool, tailId: viewId, from: m, to: m, targetId: null, error: null });
      return;
    }

    // Shape tool: click to place, or drag to size.
    if (toolKinds.node) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const s = snapPt(m);
      setDrag({ kind: 'create', pointerId: e.pointerId, tool: activeTool, start: s, current: s });
      return;
    }

    if (activeTool !== 'select') return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (handle) {
      const id = handle.getAttribute('data-for')!;
      const l = scene.layouts.get(id);
      if (l) {
        setDrag({ kind: 'resize', start: m, pointerId: e.pointerId, viewId: id, handle: handle.getAttribute('data-handle') as Handle, orig: l.rect, rect: l.rect });
        return;
      }
    }

    if (viewId) {
      const additive = e.shiftKey || e.metaKey || e.ctrlKey;
      let sel = ws().selectedViews;
      if (additive) {
        sel = sel.includes(viewId) ? sel.filter((s) => s !== viewId) : [...sel, viewId];
        selectViews(sel);
        if (!sel.includes(viewId)) return;
      } else if (!sel.includes(viewId)) {
        sel = [viewId];
        selectViews(sel);
      }
      const movable = sel.filter((id) => doc.elements[id] && (!isEdgeView(doc.elements[id]) || doc.elements[id]._type === 'UMLSeqMessageView'));
      if (movable.length) {
        const set = movableSet(doc, diagramId, movable);
        const anchor = scene.layouts.get(movable.find((id) => scene.layouts.has(id)) ?? '')?.rect ?? null;
        setDrag({ kind: 'move', start: m, pointerId: e.pointerId, set, anchor, dx: 0, dy: 0, moved: false });
      }
      return;
    }

    // Empty canvas: marquee selection.
    const additive = e.shiftKey || e.metaKey || e.ctrlKey ? ws().selectedViews : [];
    setDrag({ kind: 'marquee', start: p, current: p, pointerId: e.pointerId, additive });
    if (!additive.length) ws().selectViews([], [diagramId]);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = localPoint(e);
    const m = toModel(e);
    reportCursor({ x: m.x, y: m.y });
    if (!drag) {
      if (toolKinds.edge) setHoverId(viewAtClient(e.clientX, e.clientY));
      else if (hoverId) setHoverId(null);
      return;
    }
    if (drag.pointerId !== e.pointerId) return;
    switch (drag.kind) {
      case 'pan':
        setVp({ ...drag.vp, x: drag.vp.x + p.x - drag.start.x, y: drag.vp.y + p.y - drag.start.y });
        break;
      case 'marquee':
        setDrag({ ...drag, current: p });
        break;
      case 'move': {
        let dx = m.x - drag.start.x, dy = m.y - drag.start.y;
        const moved = drag.moved || Math.hypot(dx, dy) * vp.zoom > DRAG_THRESHOLD;
        if (!moved) return;
        if (grid.snap && drag.anchor) {
          dx = snap(drag.anchor.x + dx, grid.size) - drag.anchor.x;
          dy = snap(drag.anchor.y + dy, grid.size) - drag.anchor.y;
        } else {
          dx = Math.round(dx);
          dy = Math.round(dy);
        }
        if (dx !== drag.dx || dy !== drag.dy || !drag.moved) setDrag({ ...drag, dx, dy, moved: true });
        break;
      }
      case 'resize': {
        const o = drag.orig, h = drag.handle;
        const s = snapPt(m);
        let x1 = o.x, y1 = o.y, x2 = o.x + o.width, y2 = o.y + o.height;
        if (h.includes('w')) x1 = Math.min(s.x, x2 - MIN_SIZE);
        if (h.includes('e')) x2 = Math.max(s.x, x1 + MIN_SIZE);
        if (h.includes('n')) y1 = Math.min(s.y, y2 - MIN_SIZE);
        if (h.includes('s')) y2 = Math.max(s.y, y1 + MIN_SIZE);
        setDrag({ ...drag, rect: { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } });
        break;
      }
      case 'connect': {
        const targetId = viewAtClient(e.clientX, e.clientY);
        let error: string | null = null;
        const kind = resolveTool(drag.tool, diagram._type).edge;
        if (targetId && kind && !isEdgeView(doc.elements[targetId])) {
          const tv = doc.elements[drag.tailId], hv = doc.elements[targetId];
          error = connectionError(kind, modelOf(doc, tv) ?? null, modelOf(doc, hv) ?? null, tv, hv);
        }
        setDrag({ ...drag, to: m, targetId: targetId && !isEdgeView(doc.elements[targetId]) ? targetId : null, error });
        break;
      }
      case 'create':
        setDrag({ ...drag, current: snapPt(m) });
        break;
    }
  };

  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const d = drag;
    setDrag(null);
    switch (d.kind) {
      case 'marquee': {
        const r = rectFromPoints(screenToModel(vp, d.start), screenToModel(vp, d.current));
        if (r.width + r.height < 2 / vp.zoom) return;
        const hits = [
          ...scene.nodes.filter((n) => rectsIntersect(r, n.rect)).map((n) => n.view._id),
          ...scene.edges.filter((ed) => ed.points.some((pt) => pt.x >= r.x && pt.x <= r.x + r.width && pt.y >= r.y && pt.y <= r.y + r.height)).map((ed) => ed.view._id),
        ];
        selectViews([...new Set([...d.additive, ...hits])]);
        break;
      }
      case 'move':
        if (d.moved && (d.dx || d.dy)) {
          useProject.getState().apply(`Move ${d.set.nodes.length + d.set.messages.length === 1 ? '' : `${d.set.nodes.length + d.set.messages.length} items`}`.trim(), (cur) => moveDoc(cur, d.set, d.dx, d.dy));
        }
        break;
      case 'resize':
        if (d.rect.width !== d.orig.width || d.rect.height !== d.orig.height || d.rect.x !== d.orig.x || d.rect.y !== d.orig.y) {
          useProject.getState().apply('Resize', (cur) => resizeDoc(cur, d.viewId, d.rect));
        }
        break;
      case 'connect': {
        const target = d.targetId ?? viewAtClient(e.clientX, e.clientY);
        if (!target || isEdgeView(doc.elements[target])) {
          ws().log('Release over an element to connect it.', 'warn');
          return;
        }
        const msg = resolveTool(d.tool, diagram._type).edge?.viewType === 'UMLSeqMessageView';
        if (connectViews(d.tool, d.tailId, target, msg ? Math.round(d.from.y) : undefined)) finishToolUse();
        break;
      }
      case 'create': {
        const r = rectFromPoints(d.start, d.current);
        const sized = r.width * vp.zoom > 8 && r.height * vp.zoom > 8;
        if (createNodeAt(d.tool, { x: r.x, y: r.y }, sized ? { width: Math.max(MIN_SIZE, r.width), height: Math.max(MIN_SIZE, r.height) } : undefined)) finishToolUse();
        break;
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (activeTool !== 'select') return;
    // After pointer capture the event targets the <svg>, so hit-test the point.
    const viewId = (e.target as Element).closest('[data-view-id]')?.getAttribute('data-view-id') ?? viewAtClient(e.clientX, e.clientY);
    if (!viewId) return;
    selectViews([viewId]);
    startEditAt(viewId, toModel(e));
  };

  // ---- Context menu ----------------------------------------------------------------------

  const cmdEntry = (command: string, label: string, icon?: string): MenuEntry => ({
    kind: 'item', label, icon, disabled: !isEnabled(command), onSelect: () => runCommand(command),
  });

  const onContextMenu = (e: React.MouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    const viewId = (e.target as Element).closest('[data-view-id]')?.getAttribute('data-view-id');
    const at = toModel(e);
    const entries: MenuEntry[] = [];
    if (viewId) {
      if (!ws().selectedViews.includes(viewId)) selectViews([viewId]);
      const v = doc.elements[viewId];
      const m = modelOf(doc, v);
      const features = featureKindsFor(m);
      for (const f of features) {
        entries.push({ kind: 'item', label: `Add ${f === 'literal' ? 'Literal' : f[0].toUpperCase() + f.slice(1)}`, icon: f === 'operand' ? 'fragment' : f, onSelect: () => addFeature(f, m!._id) });
      }
      if (features.length) entries.push({ kind: 'separator' });
      entries.push({ kind: 'item', label: 'Edit Text', icon: 'pencil', disabled: !m && v._type !== 'UMLNoteView' && v._type !== 'UMLTextView', onSelect: () => startEditAt(viewId, at) });
      entries.push({ kind: 'separator' });
      entries.push(cmdEntry('edit.cut', 'Cut', 'cut'), cmdEntry('edit.copy', 'Copy', 'copy'), cmdEntry('edit.duplicate', 'Duplicate'));
      entries.push({ kind: 'separator' });
      entries.push({ kind: 'submenu', label: 'Fill Color', items: STYLE_COLORS.map(([c, label]) => cmdEntry(FILL_PREFIX + (c || 'default'), label)) });
      entries.push({ kind: 'submenu', label: 'Line Color', items: LINE_COLORS.map(([c, label]) => cmdEntry(LINE_PREFIX + (c || 'default'), label)) });
      if (isEdgeView(v)) {
        entries.push({ kind: 'submenu', label: 'Line Style', items: [cmdEntry('format.lineRectilinear', 'Rectilinear'), cmdEntry('format.lineOblique', 'Oblique')] });
      }
      entries.push(cmdEntry('format.bringToFront', 'Bring to Front', 'front'), cmdEntry('format.sendToBack', 'Send to Back'));
      entries.push({ kind: 'separator' });
      entries.push(cmdEntry('edit.delete', 'Delete from Diagram', 'trash'));
      if (m) entries.push(cmdEntry('edit.deleteFromModel', 'Delete from Model'));
    } else {
      entries.push(cmdEntry('edit.paste', 'Paste', 'paste'), cmdEntry('edit.selectAll', 'Select All'));
      entries.push({ kind: 'separator' });
      entries.push(cmdEntry('diagram.zoomFit', 'Zoom to Fit', 'fit'), cmdEntry('diagram.zoomReset', 'Actual Size', 'actualSize'));
      entries.push({ kind: 'separator' });
      entries.push(cmdEntry('format.showGrid', 'Show Grid', 'grid'));
    }
    setMenu({ x: e.clientX, y: e.clientY, entries });
  };

  // ---- Drag & drop from the toolbox / explorer ---------------------------------------------

  const acceptsDrop = (e: React.DragEvent) => e.dataTransfer.types.includes(TOOL_DRAG_TYPE) || e.dataTransfer.types.includes(ELEMENT_DRAG_TYPE);
  const onDragOver = (e: React.DragEvent) => {
    if (!acceptsDrop(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dropActive) setDropActive(true);
  };
  const onDrop = (e: React.DragEvent) => {
    setDropActive(false);
    if (!acceptsDrop(e)) return;
    e.preventDefault();
    const at = snapPt(toModel(e));
    const tool = e.dataTransfer.getData(TOOL_DRAG_TYPE);
    if (tool) createNodeAt(tool, at);
    else {
      const id = e.dataTransfer.getData(ELEMENT_DRAG_TYPE);
      if (id) addExistingElement(id, at);
    }
  };

  // ---- Rendering ------------------------------------------------------------------------------

  // Grid: minor lines every grid.size, major every 5 cells; hide when too dense.
  const minor = grid.size * vp.zoom;
  const major = minor * 5;
  const showMinor = grid.visible && minor >= 6;
  const showMajor = grid.visible && major >= 10;

  const isPanning = drag?.kind === 'pan';
  const cursor = isPanning ? 'grabbing'
    : activeTool === 'hand' || spaceDown ? 'grab'
    : drag?.kind === 'move' && drag.moved ? 'move'
    : drag?.kind === 'resize' ? HANDLE_CURSOR[drag.handle]
    : activeTool === 'select' ? 'default' : 'crosshair';
  const marquee = drag?.kind === 'marquee' ? rectFromPoints(drag.start, drag.current) : null;
  const sel = new Set(selectedViews);
  const z = vp.zoom;

  const overlays: ReactNode[] = [];
  for (const id of selectedViews) {
    const l = scene.layouts.get(id);
    if (l) {
      const r = l.rect;
      overlays.push(<rect key={`sel-${id}`} className="sel-outline" x={r.x - 2 / z} y={r.y - 2 / z} width={r.width + 4 / z} height={r.height + 4 / z} strokeWidth={1.5 / z} />);
      if (selectedViews.length === 1 && !FIXED_SHAPES.has(l.shape) && !drag) {
        for (const h of HANDLES) {
          const hp = handlePoint(r, h);
          const s = 7 / z;
          overlays.push(
            <rect key={`h-${id}-${h}`} className="sel-handle" data-handle={h} data-for={id} x={hp.x - s / 2} y={hp.y - s / 2} width={s} height={s} strokeWidth={1 / z} style={{ cursor: HANDLE_CURSOR[h] }} />,
          );
        }
      }
      continue;
    }
    const edge = scene.edges.find((ed) => ed.view._id === id);
    if (edge) {
      overlays.push(<path key={`sel-${id}`} className="sel-edge" d={polylinePath(edge.points)} strokeWidth={4 / z} />);
      for (const [i, pt] of [edge.points[0], edge.points[edge.points.length - 1]].entries()) {
        overlays.push(<rect key={`ep-${id}-${i}`} className="sel-endpoint" x={pt.x - 3 / z} y={pt.y - 3 / z} width={6 / z} height={6 / z} strokeWidth={1 / z} />);
      }
    }
  }

  // Connection feedback.
  if (drag?.kind === 'connect') {
    const tail = scene.layouts.get(drag.tailId);
    const from = tail ? (doc.elements[drag.tailId]?._type === 'UMLSeqLifelineView' ? { x: center(tail.rect).x, y: drag.from.y } : center(tail.rect)) : drag.from;
    const target = drag.targetId ? scene.layouts.get(drag.targetId) : undefined;
    const to = target ? (target.view._type === 'UMLSeqLifelineView' ? { x: center(target.rect).x, y: drag.from.y } : center(target.rect)) : drag.to;
    if (tail) overlays.push(<rect key="ct" className="connect-source" x={tail.rect.x - 3 / z} y={tail.rect.y - 3 / z} width={tail.rect.width + 6 / z} height={tail.rect.height + 6 / z} strokeWidth={2 / z} />);
    if (target) overlays.push(<rect key="cg" className={drag.error ? 'connect-invalid' : 'connect-target'} x={target.rect.x - 3 / z} y={target.rect.y - 3 / z} width={target.rect.width + 6 / z} height={target.rect.height + 6 / z} strokeWidth={2 / z} />);
    overlays.push(<line key="cl" className="connect-line" x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth={1.5 / z} strokeDasharray={`${5 / z} ${4 / z}`} />);
  } else if (toolKinds.edge && hoverId && scene.layouts.get(hoverId)) {
    const r = scene.layouts.get(hoverId)!.rect;
    overlays.push(<rect key="hv" className="connect-hover" x={r.x - 3 / z} y={r.y - 3 / z} width={r.width + 6 / z} height={r.height + 6 / z} strokeWidth={1.5 / z} />);
  }
  if (drag?.kind === 'create') {
    const r = rectFromPoints(drag.start, drag.current);
    if (r.width * z > 8 && r.height * z > 8) overlays.push(<rect key="cr" className="create-rect" x={r.x} y={r.y} width={r.width} height={r.height} strokeWidth={1 / z} />);
  }

  const empty = !((diagram.ownedViews ?? []) as string[]).length;

  return (
    <div className={`canvas-wrap${dropActive ? ' drop-active' : ''}`} onDragOver={onDragOver} onDragLeave={() => setDropActive(false)} onDrop={onDrop}>
      <svg
        ref={svgRef}
        className="canvas"
        style={{ cursor }}
        data-diagram-id={diagramId}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => { reportCursor(null); setHoverId(null); }}
        onDoubleClick={onDoubleClick}
        onAuxClick={(e) => e.preventDefault()}
        onContextMenu={onContextMenu}
      >
        <defs>
          <pattern id={`${patternId}-minor`} width={minor} height={minor} x={vp.x} y={vp.y} patternUnits="userSpaceOnUse">
            <path d={`M ${minor} 0 L 0 0 0 ${minor}`} className="grid-minor" />
          </pattern>
          <pattern id={`${patternId}-major`} width={major} height={major} x={vp.x} y={vp.y} patternUnits="userSpaceOnUse">
            <path d={`M ${major} 0 L 0 0 0 ${major}`} className="grid-major" />
          </pattern>
        </defs>
        <rect className="canvas-bg" width="100%" height="100%" />
        {showMinor && <rect width="100%" height="100%" fill={`url(#${patternId}-minor)`} />}
        {showMajor && <rect width="100%" height="100%" fill={`url(#${patternId}-major)`} />}

        <g className="diagram-content" transform={`translate(${vp.x} ${vp.y}) scale(${vp.zoom})`}>
          <DiagramDrawing doc={renderDoc} scene={scene} />
          {/* Wide invisible strokes make thin connectors easy to hit. */}
          <g className="edge-hits">
            {scene.edges.map((ed) => (
              <path key={ed.view._id} data-view-id={ed.view._id} d={polylinePath(ed.points)} className={sel.has(ed.view._id) ? 'hit selected' : 'hit'} strokeWidth={Math.max(8, 10 / z)} />
            ))}
          </g>
          <g className="overlays">{overlays}</g>
        </g>

        {marquee && marquee.width + marquee.height > 2 && (
          <rect className="marquee" x={marquee.x} y={marquee.y} width={marquee.width} height={marquee.height} />
        )}
      </svg>

      {inlineEdit && doc.elements[inlineEdit.viewId] && (
        <InlineEditor key={`${inlineEdit.viewId}-${inlineEdit.target}-${inlineEdit.rowId ?? ''}`} edit={inlineEdit} doc={doc} scene={scene} vp={vp} />
      )}

      {empty && (
        <div className="canvas-empty" aria-hidden>
          <Icon name={def?.icon ?? 'classDiagram'} size={36} />
          <div className="canvas-empty-title">{diagram.name || '(unnamed)'}</div>
          <div className="canvas-empty-text">
            Choose a shape in the Toolbox and click here, or drag it onto the canvas. Connect shapes by dragging from one to another with a relationship tool.
          </div>
        </div>
      )}
      {menu && <MenuList items={menu.entries} x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
    </div>
  );
}

// ---- In-place editor ---------------------------------------------------------------------------

function initialText(doc: Doc, edit: InlineEdit): string {
  const view = doc.elements[edit.viewId];
  if (edit.target === 'text') return String(view?.text ?? '');
  if (edit.target === 'row' && edit.rowId) {
    const row = doc.elements[edit.rowId];
    if (!row) return '';
    if (row._type === 'UMLAttribute') return formatAttribute(doc, row, true);
    if (row._type === 'UMLOperation') return formatOperation(doc, row, true);
    if (row._type === 'UMLSlot') return `${row.name ?? ''} = ${row.value ?? ''}`;
    return String(row.name ?? '');
  }
  const m = modelOf(doc, view);
  return String(m?.name ?? '');
}

function editorRect(doc: Doc, edit: InlineEdit, scene: Scene): { rect: Rect; multiline: boolean; align: 'left' | 'center' } | null {
  const view = doc.elements[edit.viewId];
  if (!view) return null;
  if (isEdgeView(view)) {
    const ed = scene.edges.find((e) => e.view._id === edit.viewId);
    if (!ed) return null;
    const mid = ed.points.length ? ed.points[Math.floor(ed.points.length / 2) - (ed.points.length % 2 ? 0 : 1)] : { x: 0, y: 0 };
    const a = ed.points[Math.max(0, Math.floor((ed.points.length - 1) / 2))], b = ed.points[Math.min(ed.points.length - 1, Math.floor((ed.points.length - 1) / 2) + 1)];
    const c = a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : mid;
    return { rect: { x: c.x - 80, y: c.y - LINE_H - 6, width: 160, height: LINE_H + 2 }, multiline: false, align: 'center' };
  }
  const l: NodeLayout | undefined = scene.layouts.get(edit.viewId);
  if (!l) return null;
  const regions = textRegions(doc, l);
  const region = regions.find((r) => r.target === edit.target && (edit.target !== 'row' || r.rowId === edit.rowId)) ?? regions[0];
  if (!region) return null;
  return { rect: region, multiline: !!region.multiline, align: region.align ?? 'left' };
}

function InlineEditor({ edit, doc, scene, vp }: { edit: InlineEdit; doc: Doc; scene: Scene; vp: Viewport }) {
  const [value, setValue] = useState(() => initialText(doc, edit));
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const done = useRef(false);
  const geometry = editorRect(doc, edit, scene);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  if (!geometry) return null;
  const close = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (commit && value !== initialText(doc, edit)) commitInlineText(edit.viewId, edit.target, value, edit.rowId);
    useWorkspace.getState().setInlineEdit(null);
  };
  const r = geometry.rect;
  const style: React.CSSProperties = {
    left: r.x * vp.zoom + vp.x,
    top: r.y * vp.zoom + vp.y,
    width: Math.max(80, r.width * vp.zoom),
    height: geometry.multiline ? Math.max(LINE_H * 2, r.height) * vp.zoom : undefined,
    fontSize: 13 * vp.zoom,
    lineHeight: `${LINE_H * vp.zoom}px`,
    textAlign: geometry.align,
  };
  const common = {
    ref,
    className: `inline-editor${geometry.multiline ? ' multiline' : ''}`,
    style,
    value,
    spellCheck: false,
    'aria-label': edit.target === 'text' ? 'Text' : edit.target === 'row' ? 'Feature' : 'Name',
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setValue(e.target.value),
    onBlur: () => close(true),
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
      else if (e.key === 'Enter' && (!geometry.multiline || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        close(true);
      }
    },
  };
  return geometry.multiline ? <textarea {...common} /> : <input {...common} />;
}

