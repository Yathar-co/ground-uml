// UML text notation: how features and relationships are written on diagrams,
// and parsing that text back (in-place editing of attributes and operations).

import { refId, type Doc, type Elem } from './core';

export type Visibility = 'public' | 'private' | 'protected' | 'package';
export const VISIBILITIES: Visibility[] = ['public', 'private', 'protected', 'package'];
const SYMBOL: Record<string, string> = { public: '+', private: '-', protected: '#', package: '~' };
const FROM_SYMBOL: Record<string, Visibility> = { '+': 'public', '-': 'private', '#': 'protected', '~': 'package' };

export const visibilitySymbol = (v: unknown) => SYMBOL[String(v)] ?? '';

/** Type text: a plain string or the name of a referenced classifier. */
export function typeName(doc: Doc, type: unknown): string {
  const r = refId(type);
  if (r) return doc.elements[r]?.name ?? '';
  return typeof type === 'string' ? type : '';
}

/** Attribute modifiers written in braces after the attribute: {readOnly, ordered, unique, id}. */
export const ATTRIBUTE_MODIFIERS: [key: string, word: string][] = [['isReadOnly', 'readOnly'], ['isOrdered', 'ordered'], ['isUnique', 'unique'], ['isID', 'id']];

/** " {readOnly, ordered}" or "" for the modifiers that are set. */
export function propertyString(el: Elem, modifiers: [string, string][]): string {
  const words = modifiers.filter(([k]) => el[k] === true).map(([, w]) => w);
  return words.length ? ` {${words.join(', ')}}` : '';
}

export function formatAttribute(doc: Doc, a: Elem, showVisibility = true): string {
  const vis = showVisibility ? visibilitySymbol(a.visibility) : '';
  const derived = a.isDerived ? '/' : '';
  const type = typeName(doc, a.type);
  const mult = a.multiplicity ? `[${a.multiplicity}]` : '';
  const def = a.defaultValue ? ` = ${a.defaultValue}` : '';
  return `${vis}${derived}${a.name ?? ''}${type ? `: ${type}` : ''}${mult}${def}${propertyString(a, ATTRIBUTE_MODIFIERS)}`;
}

export function formatParameter(doc: Doc, p: Elem): string {
  const dir = p.direction && p.direction !== 'in' ? `${p.direction} ` : '';
  const type = typeName(doc, p.type);
  return `${dir}${p.name ?? ''}${type ? `: ${type}` : ''}${p.defaultValue ? ` = ${p.defaultValue}` : ''}`;
}

export function operationParams(doc: Doc, op: Elem): { params: Elem[]; ret: Elem | undefined } {
  const all = ((op.parameters ?? []) as string[]).map((id) => doc.elements[id]).filter(Boolean);
  return { params: all.filter((p) => p.direction !== 'return'), ret: all.find((p) => p.direction === 'return') };
}

export function formatOperation(doc: Doc, op: Elem, showVisibility = true): string {
  const { params, ret } = operationParams(doc, op);
  const vis = showVisibility ? visibilitySymbol(op.visibility) : '';
  const r = ret ? typeName(doc, ret.type) : '';
  return `${vis}${op.name ?? ''}(${params.map((p) => formatParameter(doc, p)).join(', ')})${r ? `: ${r}` : ''}${propertyString(op, OPERATION_MODIFIERS)}`;
}

/** Operation modifiers written in braces: {query}. */
export const OPERATION_MODIFIERS: [key: string, word: string][] = [['isQuery', 'query']];

/** Splits a trailing "{a, b}" property string off a feature's text. */
/** Text without braces means no modifiers, so editing the text can also remove them. */
function takeModifiers(s: string, modifiers: [string, string][]): { rest: string; flags: Record<string, boolean>; braces: boolean } {
  const m = s.match(/\{([^{}]*)\}\s*$/);
  const words = m ? m[1].split(',').map((w) => w.trim().toLowerCase()).filter(Boolean) : [];
  const flags: Record<string, boolean> = {};
  for (const [k, w] of modifiers) flags[k] = words.includes(w.toLowerCase());
  return { rest: m ? s.slice(0, m.index).trim() : s, flags, braces: !!m };
}

// ---- Templates, constraints, tagged values -----------------------------------------------

/** "T", "T: Comparable", "N: Integer = 10" for one template parameter. */
export function formatTemplateParameter(doc: Doc, p: Elem): string {
  const type = typeName(doc, p.parameterType);
  return `${p.name ?? ''}${type ? `: ${type}` : ''}${p.defaultValue ? ` = ${p.defaultValue}` : ''}`;
}

/** The text shown in a classifier's template box: "K, V: Comparable". */
export function templateSignature(doc: Doc, el: Elem | undefined): string {
  const ps = ((el?.templateParameters ?? []) as string[]).map((id) => doc.elements[id]).filter(Boolean);
  return ps.map((p) => formatTemplateParameter(doc, p)).join(', ');
}

/** Parses "T", "T: Type", "T = Default" or "T: Type = Default". */
export function parseTemplateParameter(text: string): { name: string; type?: string; defaultValue?: string } | null {
  let s = text.trim();
  if (!s) return null;
  let defaultValue: string | undefined;
  const eq = s.indexOf('=');
  if (eq >= 0) { defaultValue = s.slice(eq + 1).trim() || undefined; s = s.slice(0, eq).trim(); }
  const colon = s.indexOf(':');
  const type = colon >= 0 ? s.slice(colon + 1).trim() || undefined : undefined;
  const name = (colon >= 0 ? s.slice(0, colon) : s).trim();
  return name ? { name, type, defaultValue } : null;
}

/** Constraints owned by an element, as "{specification}" lines. */
export function constraintTexts(doc: Doc, el: Elem | undefined): string[] {
  return ((el?.ownedElements ?? []) as string[]).map((id) => doc.elements[id])
    .filter((c) => c?._type === 'UMLConstraint' && String(c.specification ?? '').trim())
    .map((c) => `{${String(c.specification).trim()}}`);
}

/** "name = value" for a tagged value. */
export function formatTag(doc: Doc, t: Elem): string {
  const v = t.kind === 'reference' ? typeName(doc, t.reference) : t.kind === 'boolean' ? String(!!t.checked) : t.kind === 'number' ? String(t.number ?? 0) : String(t.value ?? '');
  return `${t.name ?? ''} = ${v}`;
}

export interface ParsedAttribute {
  visibility?: Visibility;
  name: string;
  type?: string;
  multiplicity?: string;
  defaultValue?: string;
  isDerived?: boolean;
  /** Modifiers from a "{…}" property string; absent when the text has none. */
  modifiers?: Record<string, boolean>;
}

/** Parses "+ name: Type[0..*] = value {readOnly}" (every part but the name is optional). */
export function parseAttribute(text: string): ParsedAttribute | null {
  const taken = takeModifiers(text.trim(), ATTRIBUTE_MODIFIERS);
  let s = taken.rest;
  if (!s) return null;
  const out: ParsedAttribute = { name: '', ...(taken.braces || Object.values(taken.flags).some(Boolean) ? { modifiers: taken.flags } : {}) };
  if (FROM_SYMBOL[s[0]]) { out.visibility = FROM_SYMBOL[s[0]]; s = s.slice(1).trim(); }
  if (s.startsWith('/')) { out.isDerived = true; s = s.slice(1).trim(); }
  const eq = s.indexOf('=');
  if (eq >= 0) { out.defaultValue = s.slice(eq + 1).trim(); s = s.slice(0, eq).trim(); }
  const mult = s.match(/\[([^\]]*)\]\s*$/);
  if (mult) { out.multiplicity = mult[1].trim(); s = s.slice(0, mult.index).trim(); }
  const colon = s.indexOf(':');
  if (colon >= 0) { out.type = s.slice(colon + 1).trim(); s = s.slice(0, colon).trim(); }
  out.name = s;
  return out.name ? out : null;
}

export interface ParsedParameter { name: string; type?: string; direction?: string; defaultValue?: string }
export interface ParsedOperation { visibility?: Visibility; name: string; params: ParsedParameter[]; returnType?: string; modifiers?: Record<string, boolean> }

/** Parses "+ name(a: int, out b: String): Type {query}". */
export function parseOperation(text: string): ParsedOperation | null {
  const taken = takeModifiers(text.trim(), OPERATION_MODIFIERS);
  let s = taken.rest;
  if (!s) return null;
  const out: ParsedOperation = { name: '', params: [], ...(taken.braces || Object.values(taken.flags).some(Boolean) ? { modifiers: taken.flags } : {}) };
  if (FROM_SYMBOL[s[0]]) { out.visibility = FROM_SYMBOL[s[0]]; s = s.slice(1).trim(); }
  const open = s.indexOf('(');
  if (open < 0) {
    const colon = s.indexOf(':');
    out.name = (colon >= 0 ? s.slice(0, colon) : s).trim();
    if (colon >= 0) out.returnType = s.slice(colon + 1).trim();
    return out.name ? out : null;
  }
  const close = s.lastIndexOf(')');
  out.name = s.slice(0, open).trim();
  const inner = s.slice(open + 1, close >= 0 ? close : undefined);
  const rest = close >= 0 ? s.slice(close + 1).trim() : '';
  if (rest.startsWith(':')) out.returnType = rest.slice(1).trim();
  out.params = splitParams(inner).map(parseParameter).filter((p): p is ParsedParameter => !!p);
  return out.name ? out : null;
}

function splitParams(s: string): string[] {
  // Split on commas that are not inside <> or [] (generic types, multiplicities).
  const parts: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '<' || ch === '[' || ch === '(') depth++;
    if (ch === '>' || ch === ']' || ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function parseParameter(text: string): ParsedParameter | null {
  let s = text.trim();
  if (!s) return null;
  const out: ParsedParameter = { name: '' };
  const dir = s.match(/^(in|out|inout)\s+/);
  if (dir) { out.direction = dir[1]; s = s.slice(dir[0].length); }
  const eq = s.indexOf('=');
  if (eq >= 0) { out.defaultValue = s.slice(eq + 1).trim(); s = s.slice(0, eq).trim(); }
  const colon = s.indexOf(':');
  if (colon >= 0) { out.type = s.slice(colon + 1).trim(); s = s.slice(0, colon).trim(); }
  out.name = s.trim();
  return out.name ? out : null;
}

export function stereotypeText(el: Elem | undefined, fallback?: string): string {
  const st = el?.stereotype;
  const name = typeof st === 'string' ? st : '';
  const s = name || fallback || '';
  return s ? `«${s}»` : '';
}

/** "trigger1, trigger2 [guard] / effect" for transitions. */
export function transitionLabel(doc: Doc, t: Elem): string {
  const triggers = ((t.triggers ?? []) as string[]).map((id) => doc.elements[id]?.name).filter(Boolean).join(', ');
  const effect = ((t.effects ?? []) as string[]).map((id) => doc.elements[id]?.name).filter(Boolean).join('; ');
  const guard = t.guard ? `[${t.guard}]` : '';
  return [triggers, guard].filter(Boolean).join(' ') + (effect ? ` / ${effect}` : '') || (t.name ?? '');
}

export const MESSAGE_SORTS = ['synchCall', 'asynchCall', 'asynchSignal', 'reply', 'createMessage', 'deleteMessage'] as const;
export const AGGREGATIONS = ['none', 'shared', 'composite'] as const;
export const NAVIGABILITY = ['unspecified', 'navigable', 'nonnavigable'] as const;
export const ACTION_KINDS = ['opaque', 'sendSignal', 'acceptSignal', 'acceptEvent', 'timeEvent', 'structured', 'create', 'destroy', 'read', 'write'] as const;
export const TAG_KINDS = ['string', 'boolean', 'number', 'reference'] as const;
export const INTERACTION_OPERATORS = ['alt', 'opt', 'loop', 'par', 'break', 'critical', 'neg', 'assert', 'strict', 'seq', 'ignore', 'consider'] as const;

/** Normalizes older boolean navigability values found in some files. */
export function navigability(v: unknown): 'unspecified' | 'navigable' | 'nonnavigable' {
  if (v === true) return 'navigable';
  if (v === false) return 'unspecified';
  return v === 'navigable' || v === 'nonnavigable' ? v : 'unspecified';
}
