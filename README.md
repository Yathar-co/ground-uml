# GroundUML

A desktop UML modelling application built with Electron, React, TypeScript and SVG rendering.
It reads and writes StarUML-compatible `.mdj` project files.
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design.

## Run

```bash
npm install
node node_modules/electron/install.js   # only if npm skipped Electron's binary download
npm run dev                  # Electron with hot reload
npm run build && npm start   # production build
npm run dev:web              # renderer only, in a browser, with an in-window menu bar
```

## Test

```bash
npm test                              # unit tests: model, notation, commands, MDJ reader/writer
npm run build && npm run test:smoke   # drives the real Electron app end to end (67 checks)
npm run lint                          # ESLint, including React's rules of hooks
```

Both suites also accept real StarUML files. Point `GROUNDUML_MDJ_SAMPLES` at a folder of `.mdj` files:

- `npm test` then checks that each file reads and writes back to identical JSON.
- The smoke test opens one of the files and renders it.

## Package

```bash
npm run dist:mac     # .dmg + .zip for Apple silicon and Intel
npm run dist:win     # NSIS installers (x64, arm64)
npm run dist:linux   # AppImage (x64, arm64)
npm run icon         # re-render build/icon.png from build/icon.svg
```

Installers are written to `release/`. Without a Developer ID certificate the
macOS app is ad-hoc signed: it runs on the Mac that built it, but other Macs
will warn about it until it is signed and notarized. See
[docs/RELEASING.md](docs/RELEASING.md) for signing, notarization and CI releases.

## Troubleshooting

Help ▸ Show Log Files opens the log folder:
- `~/Library/Application Support/GroundUML/logs` on macOS
- `%APPDATA%\GroundUML\logs` on Windows
- `~/.config/GroundUML/logs` on Linux

Unsaved work is kept in `recovery/autosave.json` in the same folder and offered
again on the next launch.

## Features

**Diagrams.** All 13 diagram types are supported: Class, Package, Object, Composite Structure, Component, Deployment, Use Case, Sequence, Communication, Activity, State Machine, Timing and Interaction Overview. Every toolbox tool creates a real model element or relationship.

**Editing.**
- Create elements by clicking or dragging on the canvas with a tool, or by dragging a tool from the toolbox.
- Drag an existing element from the explorer onto a diagram to show it there.
- Connect elements by dragging. Invalid connections are refused, with a reason in the Output log.
- Edit in place by double-clicking a name, attribute, operation, message or note. Attributes and operations accept UML text such as `- id: Long` and `+ total(tax: Real): Money`.
- Move, resize, nudge with the arrow keys, and select with a marquee or Shift/⌘-click.
- Align, distribute, make same size, and change z-order.
- Set fill and line colours, and switch connectors between rectilinear and oblique.
- Use the grid with snapping, zoom and pan, and zoom to fit.

**Model.**
- The Model Explorer can rename, delete, add elements, features and diagrams, and move elements by dragging them onto packages.
- The Properties inspector edits names, stereotypes, visibility, abstract/static flags, attributes, operations with parameters, literals, association ends (role, multiplicity, navigability, aggregation), message kinds, guards, triggers and effects, styles and documentation.
- Validation (F9) checks names, duplicates, relationship ends, multiplicities, generalization cycles and structural integrity.

**History and clipboard.**
- Undo and redo cover every model change, and the menu names the change being undone.
- Cut, copy, paste and duplicate copy the model elements with their features.

**Files.**
- New, Open, Open Recent, Save and Save As, with atomic writes.
- Import of `.mdj` fragments.
- Prompts for unsaved changes when creating a new project, opening another or closing.
- Auto-recovery after a crash, and files opened from Finder/Explorer or the Dock.

**Export.** PNG (2×), SVG, PDF (sized to the diagram), the model as JSON, and `.mdj`.

## StarUML compatibility

- **Reading.** `.mdj` files are read as a tree of `_type`/`_id`/`_parent` elements with `{"$ref"}` references. Fields GroundUML does not use are kept and written back unchanged.
- **Writing.** GroundUML adds the sub-views StarUML expects: name and feature compartments, edge and node labels, and lifeline line parts.
- **Testing.** Round-trips were checked against real StarUML projects.

**Known limitation:** StarUML has no timing-diagram model. Timing diagrams are saved with a GroundUML-specific encoding (`timingStates`/`timingTimeline`). StarUML keeps that data when it saves the file, but cannot draw it.
