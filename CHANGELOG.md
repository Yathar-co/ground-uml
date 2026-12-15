# Changelog

## 1.1.0

The native side of GroundUML is rewritten in Rust (Tauri). The editor is unchanged, and so are its features and files.

- **Size and speed:**
  - The installer is about 3 MB instead of 115 MB; the installed app is about 6 MB instead of 270 MB.
  - It starts in about half a second and uses the system's web view instead of a bundled browser.
- **PDF export:** now converted natively in Rust. Pages are vector PDFs sized to the diagram, with embedded fonts.
- **Edit menu:** Cut, Copy and Paste now work in text fields even when nothing is copied in the diagram.
- **Security:** file access, atomic saves, crash recovery, recent files and the log file are enforced by the Rust shell.
- **Releases:** installers for macOS (Apple silicon and Intel), Windows and Linux (AppImage, deb, rpm) are built by CI on every version tag.

## 1.0.0

First release.

- **Diagrams:** all 13 UML diagram types, each with a working toolbox.
- **Editing:**
  - Creation by click, drag or drop, with connectors validated against UML rules.
  - In-place editing of names, attributes, operations and messages, using UML text.
  - A full properties inspector, and a model explorer with drag to move.
- **Commands:** undo/redo on every change, cut/copy/paste/duplicate, multi-select, align/distribute/same size, z-order, colours, line styles, grid and snap.
- **Files:**
  - StarUML-compatible `.mdj` files: open, save, save as, import and recent files.
  - Atomic saves.
  - Unsaved-changes prompts and crash recovery.
- **Export:** PNG, SVG, PDF, JSON and MDJ.
- **Validation:** 15 model checks (F9).
- **Packaging:** builds for macOS (Apple silicon and Intel), Windows and Linux, with hardened Electron security settings and a log file (Help ▸ Show Log Files).
