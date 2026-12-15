# GroundUML architecture

GroundUML has two halves:

- **Native shell (Rust, `src-tauri/`).** It owns the window, the application menu, file dialogs and file access, atomic saves, recent files, crash recovery, PDF export, the clipboard for text fields, and the log file. It is built on Tauri 2.
- **Editor (React + TypeScript, `src/`).** It runs in the operating system's web view: WebKit on macOS and Linux, WebView2 on Windows. Diagrams are rendered as SVG and state lives in Zustand stores.

Using the system web view instead of bundling Chromium keeps the installer
around 3 MB (Electron needed about 115 MB) and the app about 6 MB on disk
(Electron: 270 MB).

```
grounduml/
├── src-tauri/           1. Native shell (Rust)
│   ├── src/lib.rs          commands for the editor, window lifecycle, close/quit prompt, OS file opening
│   ├── src/files.rs        file-access rules, atomic writes, recent files, recovery
│   ├── src/menu.rs         native menu built from the editor's menu tree; updated in place
│   ├── src/pdf.rs          SVG → vector PDF (svg2pdf, embedded fonts)
│   ├── src/log.rs          rotating log file (Help ▸ Show Log Files)
│   ├── tauri.conf.json     window, Content-Security-Policy, installers, file association
│   └── capabilities/       what the page may call
├── shared/              Contracts used by both halves
│   ├── commands.ts         command catalogue: ids, labels, accelerators
│   ├── menu.ts             declarative menu tree (File … Help), per platform
│   ├── diagramTypes.ts     13 UML diagram kinds and their toolbox palettes
│   └── bridge.ts           the DesktopBridge interface between the editor and the shell
└── src/                 Editor
    ├── model/           3. UML model engine
    │   ├── core.ts         flat element map, containment, refs, cascade delete, cloning
    │   ├── kinds.ts        tool → element/view kinds, connection rules
    │   ├── project.ts      projects, diagrams, node/edge creation, features
    │   ├── notation.ts     UML text: attributes, operations, labels
    │   └── validation.ts   model checks (F9)
    ├── diagram/         2. Diagram rendering engine
    │   ├── layout.ts       shapes, compartments, text measurement, editable regions
    │   ├── edges.ts        connector routing, arrowheads, labels
    │   ├── render.tsx      pure SVG renderer shared by the canvas and exports
    │   └── DiagramCanvas   interaction: tools, drag, resize, connect, in-place edit
    ├── store/              projectStore (document + undo history), workspaceStore (view/UI state)
    ├── app/             7. Command layer: commands, editing, files, keymap, App shell
    ├── ui/              4. User interface: toolbar, explorer, toolbox, inspector, panels, dialogs
    ├── shell/              bridge.ts + tauri.ts: the editor's side of the DesktopBridge
    ├── serialization/   5. MDJ reader/writer (mdj.ts)
    └── export/          6. PNG / SVG / JSON / MDJ export (PDF is converted in Rust)
```

## Key decisions

**One command path.** Native menu items, toolbar buttons, context menus and
shortcuts all call `runCommand(id)` (`src/app/commands.ts`). The Rust shell
does not contain any editing behaviour. It forwards the clicked command id as an event.
The renderer sends back the enabled and checked state of each item, so the
native menu always reflects the app state.

**One menu definition.** `shared/menu.ts` defines the menu tree once. The
editor resolves it (labels, shortcuts, enabled and checked states) and the Rust
shell builds the native OS menu from it, updating items in place when only
states change. In a plain browser (`npm run dev:web`) the
renderer draws the same tree as an in-window menu bar. A unit test checks that
every menu command has a handler, unless the command is marked as pending.

**No fake features.** A command can carry a `pending` reason, which keeps it
disabled with an explanatory tooltip. No command is pending today; a unit test
checks that every menu command has a handler.

**MDJ-shaped model.** Elements live in a flat map and use the `.mdj` field names
(`_id`, `_type`, `_parent`, `ownedElements`). Diagram `_type` values match the
StarUML type names (`UMLClassDiagram`, `UMLStatechartDiagram`, …). Ids are
base64-encoded 16-byte values, the same shape as `.mdj` ids. The serializer
nests this map into the file's tree (and flattens it on read) instead of
translating between two models. Unknown fields survive a round trip, and on
save `prepareForExport` adds the sub-views StarUML expects (compartments,
labels, lifeline line parts).

**Immutable model operations.** Every model function returns a new document
that shares unchanged elements. All edits go through
`useProject.apply(label, fn)`, so undo/redo is a stack of snapshots (with
coalescing for typing) and the menu can name the change. Dirty state is
`doc !== savedDoc`.

**One renderer.** `render.tsx` draws a diagram from the document alone. The
canvas adds interaction overlays on top; exports render the same component to
static markup, so PNG/SVG/PDF match the screen.

**Files.** Saves are atomic (temp file, fsync, rename) in the Rust shell. Unsaved
work is written to a recovery file after a short pause and offered on the
next launch. Closing, New and Open ask about unsaved changes.

**Model and view separated.** `projectStore` holds only what is saved.
`workspaceStore` holds tabs, viewports, tools, layout and logs. Layout and grid
preferences persist in localStorage.

**Security.**
- The page has no access to Node.js or the file system. It can only call GroundUML's own Rust commands and listen for events (`src-tauri/capabilities`).
- The page can only read or overwrite files the user chose: in a dialog, through Open Recent, through the OS, or the recovery file. The Rust shell enforces this.
- A strict Content-Security-Policy is set and JavaScript prototypes are frozen.

## Milestones

| Phase | Scope | Status |
|---|---|---|
| 1 | Desktop shell, layout, menus, toolbar, panels, canvas | Done |
| 2 | UML model engine + diagram views & rendering | Done |
| 3 | Toolbox placement, drag & drop, connectors, in-place editing | Done |
| 4 | Full properties inspector, explorer, multi-diagram projects | Done |
| 5 | Undo/redo, clipboard, multi-select, align/distribute | Done |
| 6 | MDJ serialization, open/save/save as, recent files, auto-recovery | Done |
| 7 | PNG/SVG/PDF/JSON/MDJ export | Done |
| 8 | Unit + end-to-end tests, app icon, packaging | Done |
| 9 | Native shell rewritten in Rust (Tauri): 3 MB installers | Done |

## Testing

- `tests/*.test.ts` (Vitest) covers the model core, notation parsing,
  validation, history, commands and accelerators, and the MDJ reader/writer.
  With `GROUNDUML_MDJ_SAMPLES` set, real StarUML files must re-nest
  byte-for-byte after reading.
- `src-tauri` has Rust unit tests (`npm run test:rust`) for the file-access
  rules, atomic writes, recent files, recovery, the menu format, PDF export and
  command-line file opening.
- `scripts/e2e.mjs` runs the built editor in WebKit, the engine of the macOS
  web view. A stand-in for the Rust shell (`scripts/e2e-shell.mjs`) answers the
  same commands with real files. The test drives the native menus, toolbox,
  canvas, inspector, text-field clipboard, save/open, export, recovery after a
  crash, and the close prompt.
