// GroundUML icon set: 16×16 line icons drawn for this application.
// UML glyphs follow standard UML notation (class compartments, actor figure,
// arrowheads) so they read like the shapes they create.

import type { ReactNode } from 'react';

const dash = '2 1.6';

// Arrowheads drawn on a diagonal line from (2.5,13.5) to (13.5,2.5).
const diag = (extra?: { dashed?: boolean; from?: number; to?: number }) => (
  <line
    x1={2.5 + (extra?.from ?? 0)} y1={13.5 - (extra?.from ?? 0)}
    x2={13.5 - (extra?.to ?? 0)} y2={2.5 + (extra?.to ?? 0)}
    strokeDasharray={extra?.dashed ? dash : undefined}
  />
);
const openHead = <polyline points="8.6,2.6 13.5,2.5 13.4,7.4" />;
const filledHead = <polygon points="9,2.3 13.7,2.3 13.7,7" fill="currentColor" />;
const hollowTriangle = <polygon points="8.4,3.2 13.5,2.5 12.8,7.6" fill="var(--icon-fill)" />;

const ICONS: Record<string, ReactNode> = {
  // ---- Utility tools
  select: <path d="M4 2.5v10.2l2.7-2.5 1.8 4 1.7-.8-1.8-3.9 3.6-.3z" fill="currentColor" stroke="none" />,
  hand: (
    <path d="M5.5 8.5V4a1 1 0 0 1 2 0v3.5M7.5 7V3a1 1 0 0 1 2 0v4M9.5 7V3.8a1 1 0 0 1 2 0V9c0 3-1.6 5-4 5-1.8 0-2.6-.9-3.6-2.4L2.6 9.3a1 1 0 0 1 1.5-1.2l1.4 1.4" />
  ),

  // ---- Classifiers
  class: (<><rect x="2.5" y="2.5" width="11" height="11" fill="var(--icon-fill)" /><line x1="2.5" y1="6" x2="13.5" y2="6" /><line x1="2.5" y1="9.5" x2="13.5" y2="9.5" /></>),
  interface: (<><circle cx="8" cy="5" r="3" fill="var(--icon-fill)" /><line x1="8" y1="8" x2="8" y2="14" /></>),
  enumeration: (<><rect x="2.5" y="2.5" width="11" height="11" fill="var(--icon-fill)" /><line x1="2.5" y1="6" x2="13.5" y2="6" /><line x1="5" y1="8.3" x2="11" y2="8.3" /><line x1="5" y1="10.8" x2="11" y2="10.8" /></>),
  dataType: (<><rect x="2.5" y="3.5" width="11" height="9" fill="var(--icon-fill)" /><text x="8" y="10.4" fontSize="5.2" textAnchor="middle" fill="currentColor" stroke="none" fontWeight="700">DT</text></>),
  package: (<><path d="M2.5 4.5V3h5v1.5" fill="var(--icon-fill)" /><rect x="2.5" y="4.5" width="11" height="9" fill="var(--icon-fill)" /></>),
  object: (<><rect x="2" y="4" width="12" height="8" fill="var(--icon-fill)" /><line x1="4.5" y1="9" x2="11.5" y2="9" /></>),
  component: (<><rect x="4" y="2.5" width="9.5" height="11" fill="var(--icon-fill)" /><rect x="2.5" y="5" width="3" height="2" fill="var(--icon-fill)" /><rect x="2.5" y="9" width="3" height="2" fill="var(--icon-fill)" /></>),
  artifact: (<><path d="M3.5 2.5h6l3 3v8h-9z" fill="var(--icon-fill)" /><path d="M9.5 2.5v3h3" /></>),
  port: (<><rect x="4.5" y="2.5" width="9" height="11" fill="var(--icon-fill)" /><rect x="2.5" y="6.5" width="4" height="3" fill="currentColor" /></>),
  node: (<><path d="M2.5 5.5l3-3h8v8l-3 3" fill="var(--icon-fill)" /><rect x="2.5" y="5.5" width="8" height="8" fill="var(--icon-fill)" /><path d="M10.5 5.5l3-3" /></>),
  actor: (<><circle cx="8" cy="3.6" r="1.8" fill="var(--icon-fill)" /><path d="M8 5.4v4.6M4.5 7.2h7M8 10l-2.8 3.8M8 10l2.8 3.8" /></>),
  signal: <path d="M2.5 3.5h8l3 4.5-3 4.5h-8z" fill="var(--icon-fill)" />,
  template: (<><rect x="2.5" y="5" width="9" height="8.5" fill="var(--icon-fill)" /><rect x="8" y="2.5" width="5.5" height="4.5" fill="var(--icon-fill)" strokeDasharray="1.6 1.2" /></>),
  constraint: <path d="M6 2.5c-1.5 0-1.5 1-1.5 2.5S4.5 7.5 3 8c1.5.5 1.5 1.5 1.5 3s0 2.5 1.5 2.5M10 2.5c1.5 0 1.5 1 1.5 2.5s0 2.5 1.5 3c-1.5.5-1.5 1.5-1.5 3s0 2.5-1.5 2.5" />,
  tag: (<><path d="M2.5 2.5h5.5l5.5 5.5-5.5 5.5-5.5-5.5z" fill="var(--icon-fill)" /><circle cx="5.3" cy="5.3" r="1" /></>),
  associationClass: (<><line x1="2" y1="13" x2="14" y2="13" /><line x1="8" y1="13" x2="8" y2="8.5" strokeDasharray="1.6 1.2" /><rect x="4" y="2.5" width="8" height="6" fill="var(--icon-fill)" /><line x1="4" y1="5" x2="12" y2="5" /></>),
  entryPoint: <circle cx="8" cy="8" r="4.5" fill="var(--icon-fill)" />,
  exitPoint: (<><circle cx="8" cy="8" r="4.5" fill="var(--icon-fill)" /><path d="M5 5l6 6M11 5l-6 6" /></>),
  terminate: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" strokeWidth="1.6" />,
  sendSignal: <path d="M2.5 4h8l3 4-3 4h-8z" fill="var(--icon-fill)" />,
  acceptEvent: <path d="M2.5 4h11v8h-11l3-4z" fill="var(--icon-fill)" />,
  timeEvent: <path d="M4 2.5h8L4 13.5h8z" fill="var(--icon-fill)" />,
  pin: (<><rect x="2.5" y="4.5" width="8" height="7" rx="1.5" fill="var(--icon-fill)" /><rect x="9.5" y="6.5" width="4" height="3" fill="currentColor" /></>),
  dataStore: (<><rect x="2.5" y="3.5" width="11" height="9" fill="var(--icon-fill)" /><line x1="2.5" y1="6.5" x2="13.5" y2="6.5" /></>),
  useCase: <ellipse cx="8" cy="8" rx="6" ry="3.8" fill="var(--icon-fill)" />,
  subject: (<><rect x="2" y="2.5" width="12" height="11" fill="var(--icon-fill)" /><ellipse cx="8" cy="9" rx="3.5" ry="2" /></>),
  lifeline: (<><rect x="3.5" y="1.8" width="9" height="4" fill="var(--icon-fill)" /><line x1="8" y1="5.8" x2="8" y2="14.5" strokeDasharray={dash} /></>),
  timingLifeline: (<><rect x="2" y="2.5" width="12" height="11" fill="var(--icon-fill)" /><path d="M4 11h3V6h3v5h2.5" /></>),
  timeTick: (<><line x1="2" y1="12" x2="14" y2="12" /><path d="M4 12v-2M8 12v-3M12 12v-2" /></>),
  part: (<><rect x="2" y="2.5" width="12" height="11" fill="var(--icon-fill)" /><rect x="4.5" y="6" width="7" height="4.5" /></>),
  collaboration: <ellipse cx="8" cy="8" rx="6" ry="4" strokeDasharray={dash} fill="var(--icon-fill)" />,
  note: (<><path d="M2.5 2.5h8l3 3v8h-11z" fill="var(--icon-fill)" /><path d="M10.5 2.5v3h3" /></>),
  text: <path d="M3.5 4V3h9v1M8 3v10M6.2 13h3.6" />,

  // ---- Activity / state nodes
  initial: <circle cx="8" cy="8" r="4.2" fill="currentColor" />,
  final: (<><circle cx="8" cy="8" r="5.3" fill="var(--icon-fill)" /><circle cx="8" cy="8" r="3" fill="currentColor" /></>),
  flowFinal: (<><circle cx="8" cy="8" r="5.3" fill="var(--icon-fill)" /><path d="M4.3 4.3l7.4 7.4M11.7 4.3l-7.4 7.4" /></>),
  action: <rect x="2" y="4" width="12" height="8" rx="3" fill="var(--icon-fill)" />,
  state: (<><rect x="2" y="3.5" width="12" height="9" rx="2.5" fill="var(--icon-fill)" /><line x1="2" y1="7" x2="14" y2="7" /></>),
  decision: <polygon points="8,2.5 13.5,8 8,13.5 2.5,8" fill="var(--icon-fill)" />,
  fork: <rect x="2" y="6.8" width="12" height="2.4" fill="currentColor" />,
  objectNode: (<><rect x="2" y="4" width="12" height="8" fill="var(--icon-fill)" /><line x1="4.5" y1="8" x2="11.5" y2="8" /></>),
  swimlane: (<><rect x="2" y="2.5" width="12" height="11" fill="var(--icon-fill)" /><line x1="2" y1="5.5" x2="14" y2="5.5" /><line x1="8" y1="2.5" x2="8" y2="13.5" /></>),
  history: (<><circle cx="8" cy="8" r="5.3" fill="var(--icon-fill)" /><path d="M6 5v6M10 5v6M6 8h4" /></>),
  junction: <circle cx="8" cy="8" r="2.6" fill="currentColor" />,
  fragment: (<><rect x="2" y="2.5" width="12" height="11" fill="var(--icon-fill)" /><path d="M2 6h4l1-1V2.5" /></>),

  // ---- Relationships
  association: diag(),
  directedAssociation: (<>{diag()}{openHead}</>),
  aggregation: (<>{diag({ from: 4 })}<polygon points="2.5,13.5 2.8,9.6 5.9,10.1 6.4,13.2" fill="var(--icon-fill)" /></>),
  composition: (<>{diag({ from: 4 })}<polygon points="2.5,13.5 2.8,9.6 5.9,10.1 6.4,13.2" fill="currentColor" /></>),
  generalization: (<>{diag({ to: 3 })}{hollowTriangle}</>),
  realization: (<>{diag({ dashed: true, to: 3 })}{hollowTriangle}</>),
  dependency: (<>{diag({ dashed: true })}{openHead}</>),
  include: (<>{diag({ dashed: true })}{openHead}<text x="2.2" y="7" fontSize="5.5" fill="currentColor" stroke="none" fontWeight="700">in</text></>),
  extend: (<>{diag({ dashed: true })}{openHead}<text x="2.2" y="7" fontSize="5.5" fill="currentColor" stroke="none" fontWeight="700">ex</text></>),
  noteLink: diag({ dashed: true }),
  controlFlow: (<>{diag({ to: 2 })}{filledHead}</>),
  objectFlow: (<>{diag({ to: 2 })}{filledHead}<rect x="5.5" y="7" width="3.5" height="3.5" transform="rotate(-45 7.25 8.75)" fill="var(--icon-fill)" /></>),
  transition: (<><path d="M2.5 12.5C4 6 8.5 3.5 13 3.5" />{<polyline points="9.6,1.8 13,3.5 9.8,5.5" />}</>),
  message: (<><line x1="2" y1="8" x2="13" y2="8" /><polygon points="10,5.6 14,8 10,10.4" fill="currentColor" /></>),
  asyncMessage: (<><line x1="2" y1="8" x2="13.5" y2="8" /><polyline points="10,5.4 13.8,8 10,10.6" /></>),
  replyMessage: (<><line x1="3" y1="8" x2="14" y2="8" strokeDasharray={dash} /><polyline points="6,5.4 2.2,8 6,10.6" /></>),
  createMessage: (<><line x1="1.5" y1="8" x2="8.5" y2="8" strokeDasharray={dash} /><polyline points="6,5.8 9,8 6,10.2" /><rect x="10" y="5" width="4.5" height="6" fill="var(--icon-fill)" /></>),
  deleteMessage: (<><line x1="1.5" y1="8" x2="9" y2="8" /><polygon points="6.6,5.8 9.6,8 6.6,10.2" fill="currentColor" /><path d="M11 5.5l3.5 5M14.5 5.5l-3.5 5" /></>),

  // ---- Diagram kinds
  classDiagram: (<><rect x="1.5" y="2" width="6" height="5" fill="var(--icon-fill)" /><line x1="1.5" y1="4" x2="7.5" y2="4" /><rect x="8.5" y="9" width="6" height="5" fill="var(--icon-fill)" /><line x1="8.5" y1="11" x2="14.5" y2="11" /><path d="M4.5 7v4.5h4" /></>),
  objectDiagram: (<><rect x="1.5" y="2.5" width="6.5" height="4" fill="var(--icon-fill)" /><rect x="8" y="9.5" width="6.5" height="4" fill="var(--icon-fill)" /><path d="M4.8 6.5v5h3.2" /></>),
  componentDiagram: (<><rect x="4" y="3" width="9.5" height="10" fill="var(--icon-fill)" /><rect x="2.5" y="5" width="3" height="2" fill="var(--icon-fill)" /><rect x="2.5" y="9" width="3" height="2" fill="var(--icon-fill)" /><circle cx="10" cy="8" r="1.4" /></>),
  deploymentDiagram: (<><path d="M2 5l3-3h9v8l-3 3" fill="var(--icon-fill)" /><rect x="2" y="5" width="9" height="8" fill="var(--icon-fill)" /><path d="M11 5l3-3" /><rect x="4" y="8" width="5" height="3" /></>),
  packageDiagram: (<><path d="M1.5 4V2.5h4.5V4" fill="var(--icon-fill)" /><rect x="1.5" y="4" width="13" height="10" fill="var(--icon-fill)" /><rect x="4" y="7" width="3.5" height="4" /><rect x="9" y="7" width="3.5" height="4" /></>),
  compositeDiagram: (<><rect x="1.5" y="2" width="13" height="12" fill="var(--icon-fill)" /><rect x="3.5" y="6" width="4" height="5" /><rect x="9" y="6" width="3.5" height="5" /><line x1="7.5" y1="8.5" x2="9" y2="8.5" /></>),
  useCaseDiagram: (<><circle cx="3.6" cy="4" r="1.4" /><path d="M3.6 5.4v3.4M1.6 6.6h4M3.6 8.8l-1.7 2.6M3.6 8.8l1.7 2.6" /><ellipse cx="11" cy="8" rx="3.7" ry="2.5" fill="var(--icon-fill)" /></>),
  activityDiagram: (<><circle cx="8" cy="2.6" r="1.6" fill="currentColor" /><rect x="3.5" y="5.5" width="9" height="4" rx="1.6" fill="var(--icon-fill)" /><polygon points="8,11 10.2,13 8,15 5.8,13" fill="var(--icon-fill)" /><line x1="8" y1="4.2" x2="8" y2="5.5" /><line x1="8" y1="9.5" x2="8" y2="11" /></>),
  stateDiagram: (<><rect x="1.5" y="2" width="7" height="5" rx="1.8" fill="var(--icon-fill)" /><rect x="7.5" y="9" width="7" height="5" rx="1.8" fill="var(--icon-fill)" /><path d="M5 7c0 3 1 4.5 2.5 4.5" /></>),
  sequenceDiagram: (<><rect x="1.5" y="1.5" width="5" height="3" fill="var(--icon-fill)" /><rect x="9.5" y="1.5" width="5" height="3" fill="var(--icon-fill)" /><line x1="4" y1="4.5" x2="4" y2="15" strokeDasharray={dash} /><line x1="12" y1="4.5" x2="12" y2="15" strokeDasharray={dash} /><line x1="4" y1="9" x2="11.5" y2="9" /><polyline points="9.6,7.6 11.8,9 9.6,10.4" /></>),
  communicationDiagram: (<><rect x="1.5" y="9" width="5.5" height="4" fill="var(--icon-fill)" /><rect x="9" y="3" width="5.5" height="4" fill="var(--icon-fill)" /><line x1="6" y1="9" x2="10" y2="7" /><path d="M4.5 5.5h3" /><polyline points="6.4,4.4 7.8,5.5 6.4,6.6" /></>),
  timingDiagram: (<><rect x="1.5" y="2" width="13" height="12" fill="var(--icon-fill)" /><path d="M3.5 11h3V5h3.5v6H12.5" /></>),
  overviewDiagram: (<><rect x="1.5" y="2" width="13" height="12" fill="var(--icon-fill)" /><path d="M1.5 5h4l1-1V2" /><polygon points="9,6.5 11,8.5 9,10.5 7,8.5" /></>),

  // ---- Model tree
  project: (<><path d="M2 4.5V3h4.5l1.5 1.5H14v9H2z" fill="var(--icon-fill)" /><line x1="2" y1="6.5" x2="14" y2="6.5" /></>),
  model: (<><polygon points="8,2 14,5.2 8,8.4 2,5.2" fill="var(--icon-fill)" /><path d="M2 8.2l6 3.2 6-3.2M2 11l6 3.2 6-3.2" /></>),

  // ---- Features
  attribute: (<><rect x="3" y="5.5" width="5" height="5" fill="var(--icon-fill)" /><path d="M10 8h4" /></>),
  operation: (<><path d="M3.5 4.5c-1.5 1-1.5 6 0 7M12.5 4.5c1.5 1 1.5 6 0 7" /><circle cx="8" cy="8" r="1.6" fill="currentColor" /></>),
  literal: (<><path d="M4 4h8M4 8h8M4 12h5" /></>),
  slot: (<><path d="M3 6h4M3 10h4" /><path d="M9 8h4" /></>),
  copy: (<><rect x="5.5" y="5.5" width="8" height="8" rx="1" /><path d="M3.5 10.5h-1V2.5h8v1" /></>),
  paste: (<><rect x="3" y="3" width="10" height="11" rx="1" /><rect x="5.5" y="1.8" width="5" height="2.6" rx=".6" fill="var(--icon-fill)" /></>),
  cut: (<><circle cx="4.5" cy="11.5" r="2" /><circle cx="11.5" cy="11.5" r="2" /><path d="M5.8 10l6-8M10.2 10l-6-8" /></>),
  export: (<><path d="M8 10V2M5 5l3-3 3 3" /><path d="M3 8v5.5h10V8" /></>),
  fit: (<><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /><rect x="5.5" y="5.5" width="5" height="5" /></>),
  alignLeft: (<><path d="M2.5 2v12" /><rect x="4.5" y="4" width="8" height="3" /><rect x="4.5" y="9" width="5" height="3" /></>),
  front: (<><rect x="2" y="2" width="8" height="8" /><rect x="6" y="6" width="8" height="8" fill="var(--icon-fill)" /></>),

  // ---- UI actions
  newFile: (<><path d="M3.5 2h6l3 3v9h-9z" /><path d="M9.5 2v3h3" /><path d="M8 7.5v4.5M5.8 9.8h4.4" /></>),
  open: <path d="M1.8 13V3.5h4.5L8 5h5.5v2.2M1.8 13l2.2-5.8h10.5L12.3 13z" />,
  save: (<><path d="M2.5 2.5h9l2 2v9h-11z" /><path d="M5 2.5v3.5h5.5V2.5M4.8 13.5V9.5h6.4v4" /></>),
  undo: <path d="M5.5 3.5L2.5 6.5l3 3M2.8 6.5H10a3.5 3.5 0 0 1 0 7H7" />,
  redo: <path d="M10.5 3.5l3 3-3 3M13.2 6.5H6a3.5 3.5 0 0 0 0 7h3" />,
  zoomIn: (<><circle cx="7" cy="7" r="4.5" /><path d="M10.3 10.3l3.7 3.7M7 4.8v4.4M4.8 7h4.4" /></>),
  zoomOut: (<><circle cx="7" cy="7" r="4.5" /><path d="M10.3 10.3l3.7 3.7M4.8 7h4.4" /></>),
  actualSize: (<><rect x="1.5" y="3" width="13" height="10" rx="1" /><text x="8" y="10.4" fontSize="6" textAnchor="middle" fill="currentColor" stroke="none" fontWeight="700">1:1</text></>),
  grid: <path d="M2 2h12v12H2zM6 2v12M10 2v12M2 6h12M2 10h12" />,
  snap: <path d="M3.5 2.5v5a4.5 4.5 0 0 0 9 0v-5h-3v5a1.5 1.5 0 0 1-3 0v-5zM3.5 5h3M9.5 5h3" />,
  panelLeft: (<><rect x="1.5" y="2.5" width="13" height="11" rx="1.2" /><line x1="6" y1="2.5" x2="6" y2="13.5" /></>),
  panelRight: (<><rect x="1.5" y="2.5" width="13" height="11" rx="1.2" /><line x1="10" y1="2.5" x2="10" y2="13.5" /></>),
  panelBottom: (<><rect x="1.5" y="2.5" width="13" height="11" rx="1.2" /><line x1="1.5" y1="9.5" x2="14.5" y2="9.5" /></>),
  toolbox: (<><rect x="1.5" y="2.5" width="13" height="11" rx="1.2" /><rect x="3.5" y="4.5" width="3" height="3" /><rect x="3.5" y="9" width="3" height="2.5" /><line x1="8.5" y1="6" x2="12.5" y2="6" /><line x1="8.5" y1="10.2" x2="12.5" y2="10.2" /></>),
  chevronRight: <path d="M6 4l4 4-4 4" />,
  chevronDown: <path d="M4 6l4 4 4-4" />,
  chevronUp: <path d="M4 10l4-4 4 4" />,
  close: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,
  plus: <path d="M8 3v10M3 8h10" />,
  addDiagram: (<><rect x="1.5" y="2.5" width="10" height="9" rx="1" /><path d="M4 5.5h5M4 8.5h3" /><circle cx="12" cy="12" r="3.3" fill="var(--icon-plus-bg)" /><path d="M12 10.3v3.4M10.3 12h3.4" /></>),
  validate: (<><path d="M8 1.8l5.5 2v4.3c0 3-2.4 5.2-5.5 6.2-3.1-1-5.5-3.2-5.5-6.2V3.8z" /><path d="M5.5 8.2l1.8 1.8 3.4-3.6" /></>),
  info: (<><circle cx="8" cy="8" r="6" /><path d="M8 7.2V11.5M8 4.8v.2" /></>),
  warning: (<><path d="M8 2l6.5 11.5h-13z" /><path d="M8 6.5v3.5M8 11.6v.2" /></>),
  error: (<><circle cx="8" cy="8" r="6" /><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" /></>),
  check: <path d="M3 8.5l3 3 7-7" />,
  trash: <path d="M2.5 4.5h11M6 4.5V2.8h4v1.7M4 4.5l.8 9h6.4l.8-9" />,
  pencil: <path d="M10.5 2.5l3 3-8 8H2.5v-3zM9 4l3 3" />,
  lock: (<><rect x="3.5" y="7" width="9" height="6.5" rx="1" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></>),
  logo: (<><rect x="3" y="1.5" width="10" height="7" rx="1.2" /><path d="M3.6 4h8.8" strokeWidth="2.2" stroke="#f5b83d" /><path d="M8 8.5v2.3M4 11h8M5.6 12.9h4.8M7.1 14.7h1.8" /></>),
};

export function hasIcon(name: string): boolean {
  return name in ICONS;
}

export function Icon({ name, size = 16, className, title }: { name: string; size?: number; className?: string; title?: string }) {
  const glyph = ICONS[name] ?? ICONS.class;
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {glyph}
    </svg>
  );
}
