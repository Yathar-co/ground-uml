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

export function formatAttribute(doc: Doc, a: Elem, showVisibility = true): string {
  const vis = showVisibility ? visibilitySymbol(a.visibility) : '';
  const derived = a.isDerived ? '/' : '';
  const type = typeName(doc, a.type);
  const mult = a.multiplicity ? `[${a.multiplicity}]` : '';
  const def = a.defaultValue ? ` = ${a.defaultValue}` : '';
  return `${vis}${derived}${a.name ?? ''}${type ? `: ${type}` : ''}${mult}${def}`;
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
  return `${vis}${op.name ?? ''}(${params.map((p) => formatParameter(doc, p)).join(', ')})${r ? `: ${r}` : ''}`;
}

export interface ParsedAttribute {
  visibility?: Visibility;
  name: string;
  type?: string;
  multiplicity?: string;
  defaultValue?: string;
  isDerived?: boolean;
}

/** Parses "+ name: Type[0..*] = value" (every part but the name is optional). */
export function parseAttribute(text: string): ParsedAttribute | null {
  let s = text.trim();
  if (!s) return null;
  const out: ParsedAttribute = { name: '' };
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
export interface ParsedOperation { visibility?: Visibility; name: string; params: ParsedParameter[]; returnType?: string }

/** Parses "+ name(a: int, out b: String): Type". */
export function parseOperation(text: string): ParsedOperation | null {
  let s = text.trim();
  if (!s) return null;
  const out: ParsedOperation = { name: '', params: [] };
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
export const INTERACTION_OPERATORS = ['alt', 'opt', 'loop', 'par', 'break', 'critical', 'neg', 'assert', 'strict', 'seq', 'ignore', 'consider'] as const;

/** Normalizes older boolean navigability values found in some files. */
export function navigability(v: unknown): 'unspecified' | 'navigable' | 'nonnavigable' {
  if (v === true) return 'navigable';
  if (v === false) return 'unspecified';
  return v === 'navigable' || v === 'nonnavigable' ? v : 'unspecified';
}
