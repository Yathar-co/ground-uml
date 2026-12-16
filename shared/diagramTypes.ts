// Catalogue of UML diagram kinds and their toolbox palettes.
//
// The diagram `type` strings follow the `_type` names used in StarUML's
// publicly documented .mdj JSON format, so the serializer (Phase 6) can write
// them through unchanged.

export type DiagramCategory = 'structural' | 'behavioral';

export type ToolKind = 'node' | 'edge' | 'utility';

export interface ToolDef {
  /** Stable tool id. Node/edge ids are the UML metaclass they will create. */
  id: string;
  label: string;
  kind: ToolKind;
  /** Key into the UML icon set (src/ui/icons.tsx). */
  icon: string;
}

export interface PaletteSection {
  title: string;
  tools: ToolDef[];
}

export interface DiagramTypeDef {
  type: string;
  label: string;
  /** Default name given to a new diagram of this kind. */
  defaultName: string;
  category: DiagramCategory;
  icon: string;
  palette: PaletteSection[];
}

// ---- Reusable tool definitions -------------------------------------------

const t = (id: string, label: string, kind: ToolKind, icon: string): ToolDef => ({ id, label, kind, icon });

const NOTE = t('UMLNote', 'Note', 'node', 'note');
const NOTE_LINK = t('UMLNoteLink', 'Note Link', 'edge', 'noteLink');
const TEXT = t('UMLText', 'Text', 'node', 'text');

const CLASS = t('UMLClass', 'Class', 'node', 'class');
const INTERFACE = t('UMLInterface', 'Interface', 'node', 'interface');
const ENUMERATION = t('UMLEnumeration', 'Enumeration', 'node', 'enumeration');
const DATATYPE = t('UMLDataType', 'Data Type', 'node', 'dataType');
const PACKAGE = t('UMLPackage', 'Package', 'node', 'package');
const OBJECT = t('UMLObject', 'Object', 'node', 'object');
const COMPONENT = t('UMLComponent', 'Component', 'node', 'component');
const ARTIFACT = t('UMLArtifact', 'Artifact', 'node', 'artifact');
const PORT = t('UMLPort', 'Port', 'node', 'port');
const NODE = t('UMLNode', 'Node', 'node', 'node');
const ACTOR = t('UMLActor', 'Actor', 'node', 'actor');
const USE_CASE = t('UMLUseCase', 'Use Case', 'node', 'useCase');
const SUBJECT = t('UMLUseCaseSubject', 'Subject', 'node', 'subject');
const LIFELINE = t('UMLLifeline', 'Lifeline', 'node', 'lifeline');

const ASSOCIATION = t('UMLAssociation', 'Association', 'edge', 'association');
const DIRECTED_ASSOCIATION = t('UMLDirectedAssociation', 'Directed Association', 'edge', 'directedAssociation');
const AGGREGATION = t('UMLAggregation', 'Aggregation', 'edge', 'aggregation');
const COMPOSITION = t('UMLComposition', 'Composition', 'edge', 'composition');
const GENERALIZATION = t('UMLGeneralization', 'Generalization', 'edge', 'generalization');
const REALIZATION = t('UMLInterfaceRealization', 'Realization', 'edge', 'realization');
const DEPENDENCY = t('UMLDependency', 'Dependency', 'edge', 'dependency');
const INCLUDE = t('UMLInclude', 'Include', 'edge', 'include');
const EXTEND = t('UMLExtend', 'Extend', 'edge', 'extend');
const LINK = t('UMLLink', 'Link', 'edge', 'association');
const CONNECTOR = t('UMLConnector', 'Connector', 'edge', 'association');
const CONTROL_FLOW = t('UMLControlFlow', 'Control Flow', 'edge', 'controlFlow');
const OBJECT_FLOW = t('UMLObjectFlow', 'Object Flow', 'edge', 'objectFlow');
const TRANSITION = t('UMLTransition', 'Transition', 'edge', 'transition');
const MESSAGE = t('UMLMessage', 'Message', 'edge', 'message');
const ASYNC_MESSAGE = t('UMLAsyncMessage', 'Async Message', 'edge', 'asyncMessage');
const REPLY_MESSAGE = t('UMLReplyMessage', 'Return Message', 'edge', 'replyMessage');
const CREATE_MESSAGE = t('UMLCreateMessage', 'Create Message', 'edge', 'createMessage');
const DELETE_MESSAGE = t('UMLDeleteMessage', 'Delete Message', 'edge', 'deleteMessage');

const INITIAL = t('UMLInitialNode', 'Initial Node', 'node', 'initial');
const FINAL = t('UMLActivityFinalNode', 'Final Node', 'node', 'final');
const DECISION = t('UMLDecisionNode', 'Decision / Merge', 'node', 'decision');
const FORK = t('UMLForkNode', 'Fork / Join', 'node', 'fork');

const COMMON: PaletteSection = { title: 'Annotations', tools: [NOTE, NOTE_LINK, TEXT] };

// ---- Diagram kinds ---------------------------------------------------------

export const DIAGRAM_TYPES: DiagramTypeDef[] = [
  {
    type: 'UMLClassDiagram', label: 'Class Diagram', defaultName: 'ClassDiagram', category: 'structural', icon: 'classDiagram',
    palette: [
      { title: 'Classifiers', tools: [CLASS, INTERFACE, ENUMERATION, DATATYPE, t('UMLPrimitiveType', 'Primitive Type', 'node', 'dataType'), t('UMLSignal', 'Signal', 'node', 'signal'), PACKAGE] },
      {
        title: 'Relationships',
        tools: [ASSOCIATION, DIRECTED_ASSOCIATION, AGGREGATION, COMPOSITION, t('UMLAssociationClass', 'Association Class', 'edge', 'associationClass'), GENERALIZATION, REALIZATION, DEPENDENCY],
      },
      COMMON,
    ],
  },
  {
    type: 'UMLObjectDiagram', label: 'Object Diagram', defaultName: 'ObjectDiagram', category: 'structural', icon: 'objectDiagram',
    palette: [
      { title: 'Instances', tools: [OBJECT, CLASS] },
      { title: 'Relationships', tools: [LINK, DEPENDENCY] },
      COMMON,
    ],
  },
  {
    type: 'UMLComponentDiagram', label: 'Component Diagram', defaultName: 'ComponentDiagram', category: 'structural', icon: 'componentDiagram',
    palette: [
      { title: 'Components', tools: [COMPONENT, INTERFACE, PORT, ARTIFACT, PACKAGE] },
      { title: 'Relationships', tools: [ASSOCIATION, DEPENDENCY, REALIZATION, GENERALIZATION] },
      COMMON,
    ],
  },
  {
    type: 'UMLDeploymentDiagram', label: 'Deployment Diagram', defaultName: 'DeploymentDiagram', category: 'structural', icon: 'deploymentDiagram',
    palette: [
      { title: 'Deployment', tools: [NODE, ARTIFACT, COMPONENT] },
      { title: 'Relationships', tools: [ASSOCIATION, DEPENDENCY, GENERALIZATION] },
      COMMON,
    ],
  },
  {
    type: 'UMLPackageDiagram', label: 'Package Diagram', defaultName: 'PackageDiagram', category: 'structural', icon: 'packageDiagram',
    palette: [
      { title: 'Packages', tools: [PACKAGE, CLASS, INTERFACE] },
      { title: 'Relationships', tools: [DEPENDENCY, GENERALIZATION, REALIZATION] },
      COMMON,
    ],
  },
  {
    type: 'UMLCompositeStructureDiagram', label: 'Composite Structure Diagram', defaultName: 'CompositeStructureDiagram', category: 'structural', icon: 'compositeDiagram',
    palette: [
      { title: 'Structure', tools: [CLASS, t('UMLPart', 'Part', 'node', 'part'), PORT, t('UMLCollaboration', 'Collaboration', 'node', 'collaboration')] },
      { title: 'Relationships', tools: [CONNECTOR, DEPENDENCY, REALIZATION] },
      COMMON,
    ],
  },
  {
    type: 'UMLUseCaseDiagram', label: 'Use Case Diagram', defaultName: 'UseCaseDiagram', category: 'behavioral', icon: 'useCaseDiagram',
    palette: [
      { title: 'Use Cases', tools: [ACTOR, USE_CASE, SUBJECT, PACKAGE] },
      { title: 'Relationships', tools: [ASSOCIATION, DIRECTED_ASSOCIATION, GENERALIZATION, INCLUDE, EXTEND, DEPENDENCY] },
      COMMON,
    ],
  },
  {
    type: 'UMLActivityDiagram', label: 'Activity Diagram', defaultName: 'ActivityDiagram', category: 'behavioral', icon: 'activityDiagram',
    palette: [
      {
        title: 'Activities',
        tools: [
          INITIAL, FINAL, t('UMLFlowFinalNode', 'Flow Final', 'node', 'flowFinal'),
          t('UMLAction', 'Action', 'node', 'action'), DECISION, FORK,
          t('UMLObjectNode', 'Object Node', 'node', 'objectNode'),
          t('UMLSwimlane', 'Swimlane', 'node', 'swimlane'),
        ],
      },
      {
        title: 'Events & Data',
        tools: [
          t('UMLSendSignalAction', 'Send Signal', 'node', 'sendSignal'), t('UMLAcceptEventAction', 'Accept Event', 'node', 'acceptEvent'),
          t('UMLAcceptTimeEventAction', 'Time Event', 'node', 'timeEvent'), t('UMLInputPin', 'Input Pin', 'node', 'pin'),
          t('UMLOutputPin', 'Output Pin', 'node', 'pin'), t('UMLCentralBufferNode', 'Central Buffer', 'node', 'dataStore'),
          t('UMLDataStoreNode', 'Data Store', 'node', 'dataStore'),
        ],
      },
      { title: 'Flows', tools: [CONTROL_FLOW, OBJECT_FLOW] },
      COMMON,
    ],
  },
  {
    type: 'UMLStatechartDiagram', label: 'State Machine Diagram', defaultName: 'StatechartDiagram', category: 'behavioral', icon: 'stateDiagram',
    palette: [
      {
        title: 'States',
        tools: [
          t('UMLInitialState', 'Initial State', 'node', 'initial'), t('UMLFinalState', 'Final State', 'node', 'final'),
          t('UMLState', 'State', 'node', 'state'), t('UMLChoice', 'Choice', 'node', 'decision'),
          t('UMLHistoryState', 'History', 'node', 'history'), t('UMLJunction', 'Junction', 'node', 'junction'),
        ],
      },
      {
        title: 'Advanced',
        tools: [
          t('UMLDeepHistoryState', 'Deep History', 'node', 'history'), t('UMLForkState', 'Fork', 'node', 'fork'), t('UMLJoinState', 'Join', 'node', 'fork'),
          t('UMLEntryPoint', 'Entry Point', 'node', 'entryPoint'), t('UMLExitPoint', 'Exit Point', 'node', 'exitPoint'), t('UMLTerminate', 'Terminate', 'node', 'terminate'),
        ],
      },
      { title: 'Transitions', tools: [TRANSITION] },
      COMMON,
    ],
  },
  {
    type: 'UMLSequenceDiagram', label: 'Sequence Diagram', defaultName: 'SequenceDiagram', category: 'behavioral', icon: 'sequenceDiagram',
    palette: [
      { title: 'Participants', tools: [LIFELINE, t('UMLActorLifeline', 'Actor Lifeline', 'node', 'actor'), t('UMLCombinedFragment', 'Combined Fragment', 'node', 'fragment')] },
      { title: 'Messages', tools: [MESSAGE, ASYNC_MESSAGE, REPLY_MESSAGE, CREATE_MESSAGE, DELETE_MESSAGE] },
      COMMON,
    ],
  },
  {
    type: 'UMLCommunicationDiagram', label: 'Communication Diagram', defaultName: 'CommunicationDiagram', category: 'behavioral', icon: 'communicationDiagram',
    palette: [
      { title: 'Participants', tools: [LIFELINE, t('UMLActorLifeline', 'Actor Lifeline', 'node', 'actor')] },
      { title: 'Links', tools: [t('UMLConnector', 'Connector', 'edge', 'association'), t('UMLForwardMessage', 'Forward Message', 'edge', 'message'), t('UMLReverseMessage', 'Reverse Message', 'edge', 'replyMessage')] },
      COMMON,
    ],
  },
  {
    type: 'UMLTimingDiagram', label: 'Timing Diagram', defaultName: 'TimingDiagram', category: 'behavioral', icon: 'timingDiagram',
    palette: [
      { title: 'Timing', tools: [t('UMLTimingLifeline', 'Timing Lifeline', 'node', 'timingLifeline'), t('UMLTimeRuler', 'Time Ruler', 'node', 'timeTick')] },
      { title: 'Messages', tools: [MESSAGE] },
      COMMON,
    ],
  },
  {
    type: 'UMLInteractionOverviewDiagram', label: 'Interaction Overview Diagram', defaultName: 'InteractionOverviewDiagram', category: 'behavioral', icon: 'overviewDiagram',
    palette: [
      { title: 'Nodes', tools: [INITIAL, FINAL, t('UMLInteractionUse', 'Interaction Use', 'node', 'fragment'), t('UMLInteraction', 'Inline Interaction', 'node', 'sequenceDiagram'), DECISION, FORK, t('UMLAction', 'Action', 'node', 'action')] },
      { title: 'Flows', tools: [CONTROL_FLOW] },
      COMMON,
    ],
  },
];

export const DIAGRAM_TYPE_MAP: Record<string, DiagramTypeDef> = Object.fromEntries(
  DIAGRAM_TYPES.map((d) => [d.type, d]),
);

export function isDiagramType(type: string): boolean {
  return type in DIAGRAM_TYPE_MAP;
}

/** Tools that are always present at the top of the toolbox, whatever the diagram. */
export const UTILITY_TOOLS: ToolDef[] = [
  t('select', 'Select', 'utility', 'select'),
  t('hand', 'Hand (Pan)', 'utility', 'hand'),
];
