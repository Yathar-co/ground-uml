// Project store: the open model document, its file, and the undo/redo history.
//
// Every model change goes through `apply(label, fn)`, which records the
// previous document for undo. Documents are immutable, so history entries are
// cheap snapshots that share unchanged elements. "Dirty" means the document
// differs from the last saved one, so undoing back to it clears the flag.

import { create } from 'zustand';
import type { Doc } from '../model/core';
import { createProject } from '../model/project';

interface Entry { doc: Doc; label: string }

const HISTORY_LIMIT = 300;
const COALESCE_MS = 1200;

interface ProjectState {
  doc: Doc | null;
  savedDoc: Doc | null;
  dirty: boolean;
  filePath: string | null;
  past: Entry[];
  future: Entry[];
  /** Incremented on every load so views can reset (explorer expansion, etc.). */
  generation: number;

  newProject(): { diagramId: string };
  load(doc: Doc, filePath: string | null, opts?: { dirty?: boolean }): void;
  closeProject(): void;
  markSaved(filePath: string): void;

  /**
   * Applies a change. `coalesce` merges rapid edits with the same key (typing
   * in a field) into one undo step. Returns false when nothing changed.
   */
  apply(label: string, fn: (doc: Doc) => Doc, opts?: { coalesce?: string }): boolean;
  undo(): string | null;
  redo(): string | null;
}

let lastCoalesce: { key: string; at: number } | null = null;

export const useProject = create<ProjectState>((set, get) => ({
  doc: null,
  savedDoc: null,
  dirty: false,
  filePath: null,
  past: [],
  future: [],
  generation: 0,

  newProject() {
    const { doc, diagramId } = createProject();
    lastCoalesce = null;
    set({ doc, savedDoc: doc, dirty: false, filePath: null, past: [], future: [], generation: get().generation + 1 });
    return { diagramId };
  },

  load(doc, filePath, opts) {
    lastCoalesce = null;
    set({ doc, savedDoc: opts?.dirty ? null : doc, dirty: !!opts?.dirty, filePath, past: [], future: [], generation: get().generation + 1 });
  },

  closeProject() {
    lastCoalesce = null;
    set({ doc: null, savedDoc: null, dirty: false, filePath: null, past: [], future: [], generation: get().generation + 1 });
  },

  markSaved(filePath) {
    set({ savedDoc: get().doc, dirty: false, filePath });
  },

  apply(label, fn, opts) {
    const cur = get().doc;
    if (!cur) return false;
    const next = fn(cur);
    if (next === cur) return false;
    const now = Date.now();
    const merge = !!opts?.coalesce && lastCoalesce?.key === opts.coalesce && now - lastCoalesce.at < COALESCE_MS && get().past.length > 0;
    lastCoalesce = opts?.coalesce ? { key: opts.coalesce, at: now } : null;
    const past = merge ? get().past : [...get().past, { doc: cur, label }].slice(-HISTORY_LIMIT);
    set({ doc: next, past, future: [], dirty: next !== get().savedDoc });
    return true;
  },

  undo() {
    const { past, doc, future, savedDoc } = get();
    if (!past.length || !doc) return null;
    const entry = past[past.length - 1];
    lastCoalesce = null;
    set({ doc: entry.doc, past: past.slice(0, -1), future: [{ doc, label: entry.label }, ...future], dirty: entry.doc !== savedDoc });
    return entry.label;
  },

  redo() {
    const { past, doc, future, savedDoc } = get();
    if (!future.length || !doc) return null;
    const entry = future[0];
    lastCoalesce = null;
    set({ doc: entry.doc, future: future.slice(1), past: [...past, { doc, label: entry.label }], dirty: entry.doc !== savedDoc });
    return entry.label;
  },
}));
