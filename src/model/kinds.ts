// UML metamodel catalogue: what each toolbox tool creates.
//
// Model and view `_type` names follow StarUML's .mdj vocabulary wherever
// StarUML has an equivalent, so projects open in either tool.

import type { Elem } from './core';

/** Where a new model element is stored relative to the diagram's context. */
export type OwnerSlot =
  | 'package'        // ownedElements of the nearest model/package (or a package under the cursor)
  | 'participants' | 'messages' | 'fragments'   // the diagram's UMLInteraction
  | 'nodes' | 'edges' | 'groups'                // the diagram's UMLActivity
  | 'vertices' | 'transitions'                  // the state machine's first UMLRegion
  | 'classifierAttr'                            // attributes of the classifier under the cursor
  | 'actionPin'                                 // inputs/outputs of the action under the cursor
  | 'source'                                    // ownedElements of the relationship's source element
  | 'none';                                     // view-only (notes, text, note links)

export interface NodeKind {
  tool: string;
  label: string;
  modelType: string | null;
  viewType: string;
  owner: OwnerSlot;
  size: [number, number];
  /** Base for default names ("Class" → Class1, Class2 …). */
  baseName?: string;
  init?: Record<string, unknown>;
  viewInit?: Record<string, unknown>;
  resizable?: boolean;
  /** Other node views placed inside this one move with it. */
  container?: boolean;
}

export interface EdgeKind {
  tool: string;
  label: string;
  modelType: string | null;
  viewType: string;
  owner: OwnerSlot;
  /** Association-like relationships have end1/end2 children instead of source/target. */
  ends?: 'UMLAssociationEnd' | 'UMLLinkEnd' | 'UMLConnectorEnd';
  init?: Record<string, unknown>;
  /** Also creates a class joined to the association by a dashed line (association class). */
  associationClass?: boolean;
  end1?: Record<string, unknown>;
  end2?: Record<string, unknown>;
  viewInit?: Record<string, unknown>;
}

const n = (tool: string, label: string, modelType: string | null, viewType: string, owner: OwnerSlot, size: [number, number], extra: Partial<NodeKind> = {}): NodeKind =>
  ({ tool, label, modelType, viewType, owner, size, ...extra });
const e = (tool: string, label: string, modelType: string | null, viewType: string, owner: OwnerSlot, extra: Partial<EdgeKind> = {}): EdgeKind =>
  ({ tool, label, modelType, viewType, owner, ...extra });

const CLASSIFIER_INIT = { visibility: 'public', isAbstract: false, isLeaf: false, attributes: [], operations: [], ownedElements: [] };

export const NODE_KINDS: Record<string, NodeKind> = Object.fromEntries([
  n('UMLClass', 'Class', 'UMLClass', 'UMLClassView', 'package', [160, 80], { init: CLASSIFIER_INIT, container: true }),
  n('UMLInterface', 'Interface', 'UMLInterface', 'UMLInterfaceView', 'package', [160, 70], { init: CLASSIFIER_INIT }),
  n('UMLEnumeration', 'Enumeration', 'UMLEnumeration', 'UMLEnumerationView', 'package', [160, 80], { init: { ...CLASSIFIER_INIT, literals: [] } }),
  n('UMLDataType', 'Data Type', 'UMLDataType', 'UMLDataTypeView', 'package', [140, 60], { baseName: 'DataType', init: CLASSIFIER_INIT }),
  n('UMLPrimitiveType', 'Primitive Type', 'UMLPrimitiveType', 'UMLPrimitiveTypeView', 'package', [140, 50], { baseName: 'PrimitiveType', init: CLASSIFIER_INIT }),
  n('UMLSignal', 'Signal', 'UMLSignal', 'UMLSignalView', 'package', [150, 70], { init: CLASSIFIER_INIT }),
  n('UMLPackage', 'Package', 'UMLPackage', 'UMLPackageView', 'package', [200, 140], { init: { visibility: 'public', ownedElements: [] }, container: true }),
  n('UMLObject', 'Object', 'UMLObject', 'UMLObjectView', 'package', [160, 60], { init: { visibility: 'public', slots: [] } }),
  n('UMLComponent', 'Component', 'UMLComponent', 'UMLComponentView', 'package', [170, 80], { init: CLASSIFIER_INIT, container: true }),
  n('UMLArtifact', 'Artifact', 'UMLArtifact', 'UMLArtifactView', 'package', [150, 60], { init: CLASSIFIER_INIT }),
  n('UMLNode', 'Node', 'UMLNode', 'UMLNodeView', 'package', [180, 110], { init: CLASSIFIER_INIT, container: true }),
  n('UMLPort', 'Port', 'UMLPort', 'UMLPortView', 'classifierAttr', [16, 16], { init: { visibility: 'public', type: '' }, resizable: false }),
  n('UMLPart', 'Part', 'UMLAttribute', 'UMLPartView', 'classifierAttr', [130, 50], { baseName: 'part', init: { visibility: 'private', type: '', aggregation: 'composite', multiplicity: '' } }),
  n('UMLCollaboration', 'Collaboration', 'UMLCollaboration', 'UMLCollaborationView', 'package', [170, 80], { init: { ...CLASSIFIER_INIT } }),
  n('UMLActor', 'Actor', 'UMLActor', 'UMLActorView', 'package', [40, 80], { init: CLASSIFIER_INIT }),
  n('UMLUseCase', 'Use Case', 'UMLUseCase', 'UMLUseCaseView', 'package', [150, 60], { baseName: 'UseCase', init: { ...CLASSIFIER_INIT, extensionPoints: [] } }),
  n('UMLUseCaseSubject', 'Subject', 'UMLUseCaseSubject', 'UMLUseCaseSubjectView', 'package', [260, 320], { baseName: 'Subject', init: { visibility: 'public' }, container: true }),
  n('UMLNote', 'Note', null, 'UMLNoteView', 'none', [170, 70], { viewInit: { text: '' } }),
  n('UMLText', 'Text', null, 'UMLTextView', 'none', [120, 24], { viewInit: { text: 'Text' } }),

  // Sequence / communication / timing
  n('UMLLifeline', 'Lifeline', 'UMLLifeline', 'UMLSeqLifelineView', 'participants', [110, 320], { init: { visibility: 'public', isMultiInstance: false } }),
  n('UMLActorLifeline', 'Actor Lifeline', 'UMLLifeline', 'UMLSeqLifelineView', 'participants', [110, 320], { baseName: 'Actor', init: { visibility: 'public', isMultiInstance: false, isActor: true } }),
  n('UMLCombinedFragment', 'Combined Fragment', 'UMLCombinedFragment', 'UMLCombinedFragmentView', 'fragments', [320, 160], { baseName: 'CombinedFragment', init: { interactionOperator: 'alt', operands: [] }, container: true }),
  n('UMLCommLifeline', 'Lifeline', 'UMLLifeline', 'UMLCommLifelineView', 'participants', [120, 40], { baseName: 'Lifeline', init: { visibility: 'public' } }),
  n('UMLCommActorLifeline', 'Actor Lifeline', 'UMLLifeline', 'UMLCommLifelineView', 'participants', [120, 40], { baseName: 'Actor', init: { visibility: 'public', isActor: true } }),
  n('UMLTimingLifeline', 'Timing Lifeline', 'UMLLifeline', 'UMLTimingLifelineView', 'participants', [520, 150], {
    baseName: 'Lifeline', init: { visibility: 'public', timingStates: 'Idle\nActive\nDone', timingTimeline: '0 Idle\n120 Active\n320 Done' },
  }),
  n('UMLTimeRuler', 'Time Ruler', null, 'UMLTimeRulerView', 'none', [520, 32], { viewInit: { tickSpacing: 40, unit: 'ms' } }),

  // Activity / interaction overview
  n('UMLInitialNode', 'Initial Node', 'UMLInitialNode', 'UMLControlNodeView', 'nodes', [20, 20], { resizable: false }),
  n('UMLActivityFinalNode', 'Final Node', 'UMLActivityFinalNode', 'UMLControlNodeView', 'nodes', [26, 26], { resizable: false }),
  n('UMLFlowFinalNode', 'Flow Final', 'UMLFlowFinalNode', 'UMLControlNodeView', 'nodes', [24, 24], { resizable: false }),
  n('UMLAction', 'Action', 'UMLAction', 'UMLActionView', 'nodes', [130, 46], { init: { visibility: 'public', kind: 'opaque' } }),
  n('UMLDecisionNode', 'Decision / Merge', 'UMLDecisionNode', 'UMLControlNodeView', 'nodes', [36, 36], { baseName: 'Decision', resizable: false }),
  n('UMLForkNode', 'Fork / Join', 'UMLForkNode', 'UMLControlNodeView', 'nodes', [120, 8], { baseName: 'Fork' }),
  n('UMLObjectNode', 'Object Node', 'UMLObjectNode', 'UMLObjectNodeView', 'nodes', [120, 44], { baseName: 'ObjectNode', init: { visibility: 'public' } }),
  n('UMLCentralBufferNode', 'Central Buffer', 'UMLCentralBufferNode', 'UMLCentralBufferNodeView', 'nodes', [130, 50], { baseName: 'Buffer', init: { visibility: 'public' } }),
  n('UMLDataStoreNode', 'Data Store', 'UMLDataStoreNode', 'UMLDataStoreNodeView', 'nodes', [130, 50], { baseName: 'DataStore', init: { visibility: 'public' } }),
  n('UMLSendSignalAction', 'Send Signal', 'UMLAction', 'UMLActionView', 'nodes', [140, 46], { baseName: 'SendSignal', init: { visibility: 'public', kind: 'sendSignal' } }),
  n('UMLAcceptEventAction', 'Accept Event', 'UMLAction', 'UMLActionView', 'nodes', [140, 46], { baseName: 'AcceptEvent', init: { visibility: 'public', kind: 'acceptSignal' } }),
  n('UMLAcceptTimeEventAction', 'Time Event', 'UMLAction', 'UMLActionView', 'nodes', [34, 40], { baseName: 'TimeEvent', init: { visibility: 'public', kind: 'timeEvent' }, resizable: false }),
  n('UMLInputPin', 'Input Pin', 'UMLInputPin', 'UMLInputPinView', 'actionPin', [16, 16], { baseName: 'in', init: { visibility: 'public', type: '' }, resizable: false }),
  n('UMLOutputPin', 'Output Pin', 'UMLOutputPin', 'UMLOutputPinView', 'actionPin', [16, 16], { baseName: 'out', init: { visibility: 'public', type: '' }, resizable: false }),
  n('UMLSwimlane', 'Swimlane', 'UMLActivityPartition', 'UMLSwimlaneView', 'groups', [220, 420], { baseName: 'Partition', viewInit: { isVertical: true }, container: true }),
  n('UMLInteractionUse', 'Interaction Use', 'UMLAction', 'UMLActionView', 'nodes', [190, 64], { baseName: 'InteractionUse', init: { visibility: 'public', kind: 'opaque', frameKind: 'ref' } }),
  n('UMLInteraction', 'Inline Interaction', 'UMLAction', 'UMLActionView', 'nodes', [220, 120], { baseName: 'Interaction', init: { visibility: 'public', kind: 'opaque', frameKind: 'sd' }, container: true }),

  // State machine
  n('UMLInitialState', 'Initial State', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [20, 20], { baseName: 'Initial', init: { kind: 'initial' }, resizable: false }),
  n('UMLFinalState', 'Final State', 'UMLFinalState', 'UMLFinalStateView', 'vertices', [26, 26], { resizable: false }),
  n('UMLState', 'State', 'UMLState', 'UMLStateView', 'vertices', [140, 60], { init: { regions: [], entryActivities: [], doActivities: [], exitActivities: [] } }),
  n('UMLChoice', 'Choice', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [30, 30], { baseName: 'Choice', init: { kind: 'choice' }, resizable: false }),
  n('UMLHistoryState', 'History', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [28, 28], { baseName: 'History', init: { kind: 'shallowHistory' }, resizable: false }),
  n('UMLJunction', 'Junction', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [16, 16], { baseName: 'Junction', init: { kind: 'junction' }, resizable: false }),
  n('UMLDeepHistoryState', 'Deep History', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [28, 28], { baseName: 'DeepHistory', init: { kind: 'deepHistory' }, resizable: false }),
  n('UMLForkState', 'Fork', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [120, 8], { baseName: 'Fork', init: { kind: 'fork' } }),
  n('UMLJoinState', 'Join', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [120, 8], { baseName: 'Join', init: { kind: 'join' } }),
  n('UMLEntryPoint', 'Entry Point', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [18, 18], { baseName: 'Entry', init: { kind: 'entryPoint' }, resizable: false }),
  n('UMLExitPoint', 'Exit Point', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [18, 18], { baseName: 'Exit', init: { kind: 'exitPoint' }, resizable: false }),
  n('UMLTerminate', 'Terminate', 'UMLPseudostate', 'UMLPseudostateView', 'vertices', [20, 20], { baseName: 'Terminate', init: { kind: 'terminate' }, resizable: false }),
].map((k) => [k.tool, k]));

export const EDGE_KINDS: Record<string, EdgeKind> = Object.fromEntries([
  e('UMLAssociation', 'Association', 'UMLAssociation', 'UMLAssociationView', 'source', {
    ends: 'UMLAssociationEnd', end1: { navigable: 'unspecified', aggregation: 'none' }, end2: { navigable: 'unspecified', aggregation: 'none' },
  }),
  e('UMLDirectedAssociation', 'Directed Association', 'UMLAssociation', 'UMLAssociationView', 'source', {
    ends: 'UMLAssociationEnd', end1: { navigable: 'nonnavigable', aggregation: 'none' }, end2: { navigable: 'navigable', aggregation: 'none' },
  }),
  // The diamond sits at the whole: drag from the part to the whole.
  e('UMLAggregation', 'Aggregation', 'UMLAssociation', 'UMLAssociationView', 'source', {
    ends: 'UMLAssociationEnd', end1: { navigable: 'unspecified', aggregation: 'none' }, end2: { navigable: 'unspecified', aggregation: 'shared' },
  }),
  e('UMLComposition', 'Composition', 'UMLAssociation', 'UMLAssociationView', 'source', {
    ends: 'UMLAssociationEnd', end1: { navigable: 'unspecified', aggregation: 'none' }, end2: { navigable: 'unspecified', aggregation: 'composite' },
  }),
  // Draws the association and a class joined to it by a dashed line.
  e('UMLAssociationClass', 'Association Class', 'UMLAssociation', 'UMLAssociationView', 'source', {
    ends: 'UMLAssociationEnd', end1: { navigable: 'unspecified', aggregation: 'none' }, end2: { navigable: 'unspecified', aggregation: 'none' }, associationClass: true,
  }),
  e('UMLGeneralization', 'Generalization', 'UMLGeneralization', 'UMLGeneralizationView', 'source'),
  e('UMLInterfaceRealization', 'Realization', 'UMLInterfaceRealization', 'UMLInterfaceRealizationView', 'source'),
  e('UMLDependency', 'Dependency', 'UMLDependency', 'UMLDependencyView', 'source'),
  e('UMLInclude', 'Include', 'UMLInclude', 'UMLIncludeView', 'source'),
  e('UMLExtend', 'Extend', 'UMLExtend', 'UMLExtendView', 'source'),
  e('UMLLink', 'Link', 'UMLLink', 'UMLLinkView', 'source', { ends: 'UMLLinkEnd', end1: {}, end2: {} }),
  e('UMLConnector', 'Connector', 'UMLConnector', 'UMLConnectorView', 'source', { ends: 'UMLConnectorEnd', end1: {}, end2: {} }),
  e('UMLControlFlow', 'Control Flow', 'UMLControlFlow', 'UMLControlFlowView', 'edges', { init: { guard: '' } }),
  e('UMLObjectFlow', 'Object Flow', 'UMLObjectFlow', 'UMLObjectFlowView', 'edges', { init: { guard: '' } }),
  e('UMLTransition', 'Transition', 'UMLTransition', 'UMLTransitionView', 'transitions', { init: { guard: '', triggers: [], effects: [] } }),
  e('UMLMessage', 'Message', 'UMLMessage', 'UMLSeqMessageView', 'messages', { init: { messageSort: 'synchCall', visibility: 'public' } }),
  e('UMLAsyncMessage', 'Async Message', 'UMLMessage', 'UMLSeqMessageView', 'messages', { init: { messageSort: 'asynchCall', visibility: 'public' } }),
  e('UMLReplyMessage', 'Return Message', 'UMLMessage', 'UMLSeqMessageView', 'messages', { init: { messageSort: 'reply', visibility: 'public' } }),
  e('UMLCreateMessage', 'Create Message', 'UMLMessage', 'UMLSeqMessageView', 'messages', { init: { messageSort: 'createMessage', visibility: 'public' } }),
  e('UMLDeleteMessage', 'Delete Message', 'UMLMessage', 'UMLSeqMessageView', 'messages', { init: { messageSort: 'deleteMessage', visibility: 'public' } }),
  e('UMLForwardMessage', 'Forward Message', 'UMLMessage', 'UMLCommMessageView', 'messages', { init: { messageSort: 'synchCall', visibility: 'public' } }),
  e('UMLReverseMessage', 'Reverse Message', 'UMLMessage', 'UMLCommMessageView', 'messages', { init: { messageSort: 'reply', visibility: 'public' } }),
  e('UMLTimingMessage', 'Message', 'UMLMessage', 'UMLTimingMessageView', 'messages', { init: { messageSort: 'synchCall', visibility: 'public' } }),
  e('UMLNoteLink', 'Note Link', null, 'UMLNoteLinkView', 'none'),
].map((k) => [k.tool, k]));

/** Tool ids that resolve differently depending on the diagram kind. */
const DIAGRAM_TOOL_OVERRIDES: Record<string, Record<string, string>> = {
  UMLCommunicationDiagram: { UMLLifeline: 'UMLCommLifeline', UMLActorLifeline: 'UMLCommActorLifeline' },
  UMLTimingDiagram: { UMLMessage: 'UMLTimingMessage' },
};

export function resolveTool(tool: string, diagramType: string): { node?: NodeKind; edge?: EdgeKind } {
  const id = DIAGRAM_TOOL_OVERRIDES[diagramType]?.[tool] ?? tool;
  return { node: NODE_KINDS[id], edge: EDGE_KINDS[id] };
}

// ---- Classification helpers -------------------------------------------------

export const CLASSIFIER_TYPES = new Set([
  'UMLClass', 'UMLInterface', 'UMLEnumeration', 'UMLDataType', 'UMLPrimitiveType', 'UMLSignal', 'UMLActor', 'UMLUseCase',
  'UMLComponent', 'UMLArtifact', 'UMLNode', 'UMLCollaboration', 'UMLUseCaseSubject',
]);
export const PACKAGE_TYPES = new Set(['UMLModel', 'UMLPackage', 'UMLSubsystem', 'UMLProfile']);
export const STATE_VERTEX_TYPES = new Set(['UMLState', 'UMLFinalState', 'UMLPseudostate']);
export const ACTIVITY_NODE_TYPES = new Set([
  'UMLAction', 'UMLInitialNode', 'UMLActivityFinalNode', 'UMLFlowFinalNode', 'UMLDecisionNode', 'UMLMergeNode',
  'UMLForkNode', 'UMLJoinNode', 'UMLObjectNode', 'UMLCentralBufferNode', 'UMLDataStoreNode', 'UMLActivityParameterNode',
  'UMLInputPin', 'UMLOutputPin',
]);

/** Types that may own pins. */
export const ACTION_TYPES = new Set(['UMLAction']);

/** Element types that can hold attributes and operations. */
export const FEATURE_OWNERS = new Set(['UMLClass', 'UMLInterface', 'UMLDataType', 'UMLEnumeration', 'UMLSignal', 'UMLComponent', 'UMLActor', 'UMLUseCase', 'UMLNode', 'UMLArtifact', 'UMLCollaboration']);

/**
 * Checks whether a relationship of this kind may connect two elements.
 * Returns an explanation when it may not.
 */
export function connectionError(kind: EdgeKind, src: Elem | null, tgt: Elem | null, srcView: Elem, tgtView: Elem): string | null {
  if (kind.tool === 'UMLNoteLink') {
    return srcView._type === 'UMLNoteView' || tgtView._type === 'UMLNoteView' ? null : 'A note link must start or end at a note.';
  }
  if (!src || !tgt) return `${kind.label} must connect two model elements (not notes or text).`;
  const s = src._type, t = tgt._type;
  switch (kind.modelType) {
    case 'UMLMessage':
      return s === 'UMLLifeline' && t === 'UMLLifeline' ? null : 'Messages connect lifelines.';
    case 'UMLTransition':
      if (!STATE_VERTEX_TYPES.has(s) || !STATE_VERTEX_TYPES.has(t)) return 'Transitions connect states and pseudostates.';
      if (s === 'UMLFinalState') return 'A final state cannot have outgoing transitions.';
      if (t === 'UMLPseudostate' && tgt.kind === 'initial') return 'An initial state cannot have incoming transitions.';
      if (s === 'UMLPseudostate' && src.kind === 'terminate') return 'A terminate pseudostate cannot have outgoing transitions.';
      return null;
    case 'UMLControlFlow':
    case 'UMLObjectFlow':
      if (!ACTIVITY_NODE_TYPES.has(s) || !ACTIVITY_NODE_TYPES.has(t)) return 'Flows connect activity nodes.';
      if (s === 'UMLActivityFinalNode' || s === 'UMLFlowFinalNode') return 'A final node cannot have outgoing flows.';
      if (t === 'UMLInitialNode') return 'An initial node cannot have incoming flows.';
      if (s === 'UMLInputPin') return 'An input pin receives flows; start the flow at an output pin.';
      if (t === 'UMLOutputPin') return 'An output pin sends flows; end the flow at an input pin.';
      return null;
    case 'UMLInclude':
    case 'UMLExtend':
      return s === 'UMLUseCase' && t === 'UMLUseCase' ? null : `${kind.label} connects two use cases.`;
    case 'UMLGeneralization':
      if (src._id === tgt._id) return 'An element cannot generalize itself.';
      return CLASSIFIER_TYPES.has(s) && CLASSIFIER_TYPES.has(t) ? null : 'Generalization connects classifiers.';
    case 'UMLInterfaceRealization':
      if (t !== 'UMLInterface') return 'The target of a realization must be an interface.';
      return CLASSIFIER_TYPES.has(s) ? null : 'Only classifiers can realize interfaces.';
    case 'UMLAssociation':
      if (kind.associationClass && (s === 'UMLInterface' || t === 'UMLInterface')) return 'An association class joins two classes, not interfaces.';
      return CLASSIFIER_TYPES.has(s) && CLASSIFIER_TYPES.has(t) ? null : 'Associations connect classifiers (classes, interfaces, actors, use cases, …).';
    case 'UMLLink':
      return s === 'UMLObject' && t === 'UMLObject' ? null : 'Links connect objects.';
    case 'UMLConnector':
      return null;
    default:
      return null;
  }
}

/** Icon key for an element type (explorer, inspector). */
export function iconForType(type: string, el?: Elem): string {
  switch (type) {
    case 'Project': return 'project';
    case 'UMLModel': return 'model';
    case 'UMLPackage': case 'UMLSubsystem': case 'UMLProfile': return 'package';
    case 'UMLClass': return 'class';
    case 'UMLInterface': return 'interface';
    case 'UMLEnumeration': return 'enumeration';
    case 'UMLDataType': case 'UMLPrimitiveType': return 'dataType';
    case 'UMLSignal': return 'signal';
    case 'UMLTemplateParameter': return 'template';
    case 'UMLConstraint': return 'constraint';
    case 'UMLTag': return 'tag';
    case 'UMLAssociationClassLink': return 'associationClass';
    case 'UMLInputPin': case 'UMLOutputPin': return 'pin';
    case 'UMLCentralBufferNode': case 'UMLDataStoreNode': return 'dataStore';
    case 'UMLAttribute': return 'attribute';
    case 'UMLOperation': return 'operation';
    case 'UMLParameter': return 'attribute';
    case 'UMLEnumerationLiteral': return 'literal';
    case 'UMLObject': return 'object';
    case 'UMLComponent': return 'component';
    case 'UMLArtifact': return 'artifact';
    case 'UMLNode': return 'node';
    case 'UMLPort': return 'port';
    case 'UMLCollaboration': return 'collaboration';
    case 'UMLInteraction': return 'sequenceDiagram';
    case 'UMLActor': return 'actor';
    case 'UMLUseCase': return 'useCase';
    case 'UMLUseCaseSubject': return 'subject';
    case 'UMLLifeline': return 'lifeline';
    case 'UMLMessage': return 'message';
    case 'UMLCombinedFragment': return 'fragment';
    case 'UMLInteractionOperand': return 'fragment';
    case 'UMLActivity': return 'activityDiagram';
    case 'UMLAction':
      if (el?.frameKind) return 'fragment';
      return el?.kind === 'sendSignal' ? 'sendSignal' : el?.kind === 'acceptSignal' || el?.kind === 'acceptEvent' ? 'acceptEvent' : el?.kind === 'timeEvent' ? 'timeEvent' : 'action';
    case 'UMLInitialNode': return 'initial';
    case 'UMLActivityFinalNode': return 'final';
    case 'UMLFlowFinalNode': return 'flowFinal';
    case 'UMLDecisionNode': case 'UMLMergeNode': return 'decision';
    case 'UMLForkNode': case 'UMLJoinNode': return 'fork';
    case 'UMLObjectNode': return 'objectNode';
    case 'UMLActivityPartition': return 'swimlane';
    case 'UMLStateMachine': return 'stateDiagram';
    case 'UMLRegion': return 'swimlane';
    case 'UMLState': return 'state';
    case 'UMLFinalState': return 'final';
    case 'UMLPseudostate':
      switch (el?.kind) {
        case 'initial': return 'initial';
        case 'choice': return 'decision';
        case 'junction': return 'junction';
        case 'fork': case 'join': return 'fork';
        case 'entryPoint': return 'entryPoint';
        case 'exitPoint': return 'exitPoint';
        case 'terminate': return 'terminate';
        default: return 'history';
      }
    case 'UMLAssociation': return 'association';
    case 'UMLGeneralization': return 'generalization';
    case 'UMLInterfaceRealization': case 'UMLRealization': case 'UMLComponentRealization': return 'realization';
    case 'UMLDependency': case 'UMLAbstraction': return 'dependency';
    case 'UMLInclude': return 'include';
    case 'UMLExtend': return 'extend';
    case 'UMLLink': case 'UMLConnector': return 'association';
    case 'UMLControlFlow': return 'controlFlow';
    case 'UMLObjectFlow': return 'objectFlow';
    case 'UMLTransition': return 'transition';
    case 'UMLEvent': case 'UMLOpaqueBehavior': return 'operation';
    default: return 'class';
  }
}
