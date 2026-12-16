// Properties inspector. Shows the properties of the selected element, by
// kind: classifiers (with attribute/operation/literal tables), features,
// relationships and their ends, messages, transitions, flows, fragments,
// objects, timing lifelines, notes, diagrams; plus the style of selected
// views and the element's documentation. Every edit is applied immediately
// (typing is merged into one undo step), so the canvas updates live.

import { useEffect, useState, type ReactNode } from 'react';
import { DIAGRAM_TYPE_MAP, isDiagramType } from '../../shared/diagramTypes';
import { addFeature, featureKindsFor, moveFeature, styleSelection, type FeatureKind } from '../app/editing';
import { childrenIn, isViewType, ref, refId, removeElems, updateElem, type Doc, type Elem } from '../model/core';
import { CLASSIFIER_TYPES, iconForType } from '../model/kinds';
import {
  ACTION_KINDS, AGGREGATIONS, INTERACTION_OPERATORS, MESSAGE_SORTS, navigability, operationParams, parseOperation, typeName, VISIBILITIES, formatParameter,
  formatTemplateParameter, TAG_KINDS,
} from '../model/notation';
import {
  addConstraint, addRegion, addTag, addTemplateParameter, allDiagrams, applyTemplateParameterText, classifierChoices, displayName, explorerChildren,
  isEdgeView, resolveType, setEffect, setParameters, setReturnType, setStateActivities, setTriggers, typeLabel,
} from '../model/project';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';
import { Icon } from './icons';

// ---- Editing helpers -------------------------------------------------------------------

const apply = (label: string, fn: (d: Doc) => Doc, coalesce?: string) => useProject.getState().apply(label, fn, coalesce ? { coalesce } : undefined);
const setProp = (id: string, key: string, value: unknown, live = false) =>
  apply(`Change ${key}`, (d) => updateElem(d, id, { [key]: value }), live ? `${id}:${key}` : undefined);

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="prop-row" title={hint}>
      <span className="prop-label">{label}</span>
      <span className="prop-value">{children}</span>
    </label>
  );
}

function TextProp({ el, k, label, placeholder, invalidWhenEmpty, mono }: { el: Elem; k: string; label: string; placeholder?: string; invalidWhenEmpty?: boolean; mono?: boolean }) {
  const v = String(el[k] ?? '');
  const invalid = invalidWhenEmpty && !v.trim();
  return (
    <Field label={label}>
      <input
        className={`prop-input${invalid ? ' invalid' : ''}${mono ? ' mono' : ''}`}
        value={v}
        placeholder={placeholder}
        spellCheck={false}
        aria-invalid={invalid || undefined}
        aria-label={label}
        onChange={(e) => setProp(el._id, k, e.target.value, true)}
      />
    </Field>
  );
}

/** An input that commits on Enter or blur (for values that are parsed). */
function DraftInput({ value, onCommit, label, placeholder, list, className = 'prop-input' }: { value: string; onCommit: (v: string) => void; label: string; placeholder?: string; list?: string; className?: string }) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  const commit = () => {
    setEditing(false);
    if (draft !== value) onCommit(draft);
  };
  return (
    <input
      className={className}
      value={editing ? draft : value}
      placeholder={placeholder}
      spellCheck={false}
      aria-label={label}
      list={list}
      onFocus={() => { setDraft(value); setEditing(true); }}
      onChange={(e) => { setEditing(true); setDraft(e.target.value); }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') { setDraft(value); setEditing(false); (e.target as HTMLInputElement).blur(); }
      }}
    />
  );
}

function CheckProp({ el, k, label, hint }: { el: Elem; k: string; label: string; hint?: string }) {
  return (
    <label className="prop-check" title={hint}>
      <input type="checkbox" checked={!!el[k]} onChange={(e) => setProp(el._id, k, e.target.checked)} />
      {label}
    </label>
  );
}

function SelectProp({ el, k, label, options, fallback }: { el: Elem; k: string; label: string; options: readonly string[]; fallback?: string }) {
  const v = String(el[k] ?? fallback ?? options[0]);
  return (
    <Field label={label}>
      <select className="prop-input" value={v} aria-label={label} onChange={(e) => setProp(el._id, k, e.target.value)}>
        {!options.includes(v) && <option value={v}>{v}</option>}
        {options.map((o) => <option key={o} value={o}>{humanize(o)}</option>)}
      </select>
    </Field>
  );
}

const humanize = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

function TypeInput({ doc, el, k = 'type', label = 'Type' }: { doc: Doc; el: Elem; k?: string; label?: string }) {
  return (
    <DraftInput
      value={typeName(doc, el[k])}
      label={label}
      placeholder="e.g. String"
      list="grounduml-types"
      onCommit={(v) => apply(`Change ${label.toLowerCase()}`, (d) => updateElem(d, el._id, { [k]: resolveType(d, v) }))}
    />
  );
}

function ElementLink({ doc, id }: { doc: Doc; id: string | null }) {
  const el = id ? doc.elements[id] : undefined;
  if (!el) return <span className="prop-static muted">(none)</span>;
  return (
    <button type="button" className="prop-link" onClick={() => useWorkspace.getState().select([el._id])}>
      <Icon name={iconForType(el._type, el)} size={12} /> {displayName(doc, el)}
    </button>
  );
}

function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="prop-section">
      <div className="prop-section-head">
        <h4>{title}</h4>
        {actions}
      </div>
      {children}
    </section>
  );
}

function IconButton({ icon, label, onClick, disabled }: { icon: string; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="icon-btn" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
      <Icon name={icon} size={12} />
    </button>
  );
}

const removeOne = (id: string, label: string) => apply(`Delete ${label}`, (d) => removeElems(d, [id]).doc);

// ---- Feature tables ------------------------------------------------------------------------

function FeatureRowActions({ id, index, count, label }: { id: string; index: number; count: number; label: string }) {
  return (
    <span className="row-actions">
      <IconButton icon="chevronUp" label="Move up" disabled={index === 0} onClick={() => moveFeature(id, -1)} />
      <IconButton icon="chevronDown" label="Move down" disabled={index === count - 1} onClick={() => moveFeature(id, 1)} />
      <IconButton icon="close" label={`Delete ${label}`} onClick={() => removeOne(id, label)} />
    </span>
  );
}

function AttributeTable({ doc, owner }: { doc: Doc; owner: Elem }) {
  const attrs = childrenIn(doc, owner, 'attributes').filter((a) => a._type === 'UMLAttribute');
  return (
    <Section title={`Attributes (${attrs.length})`} actions={<IconButton icon="plus" label="Add attribute" onClick={() => addFeature('attribute', owner._id)} />}>
      {attrs.length === 0 && <div className="prop-empty">No attributes.</div>}
      {attrs.map((a, i) => (
        <div className="feature-row" key={a._id}>
          <select className="vis-select" aria-label="Visibility" value={a.visibility ?? 'public'} onChange={(e) => setProp(a._id, 'visibility', e.target.value)}>
            {VISIBILITIES.map((v) => <option key={v} value={v}>{({ public: '+', private: '−', protected: '#', package: '~' })[v]}</option>)}
          </select>
          <input className={`prop-input${String(a.name ?? '').trim() ? '' : ' invalid'}`} aria-label="Attribute name" value={a.name ?? ''} spellCheck={false} onChange={(e) => setProp(a._id, 'name', e.target.value, true)} />
          <span className="colon">:</span>
          <TypeInput doc={doc} el={a} />
          <button type="button" className={`toggle${a.isStatic ? ' on' : ''}`} title="Static" aria-pressed={!!a.isStatic} onClick={() => setProp(a._id, 'isStatic', !a.isStatic)}>S</button>
          <FeatureRowActions id={a._id} index={i} count={attrs.length} label="attribute" />
        </div>
      ))}
    </Section>
  );
}

function paramsText(doc: Doc, op: Elem) {
  return operationParams(doc, op).params.map((p) => formatParameter(doc, p)).join(', ');
}

function applyParams(opId: string, text: string) {
  apply('Change parameters', (d) => {
    const parsed = parseOperation(`x(${text})`);
    if (!parsed) throw new Error('Parameters look like "a: Type, b: Type".');
    const ret = operationParams(d, d.elements[opId]).ret;
    return setParameters(d, opId, parsed.params, ret ? typeName(d, ret.type) : undefined);
  });
}

function OperationTable({ doc, owner }: { doc: Doc; owner: Elem }) {
  const ops = childrenIn(doc, owner, 'operations');
  return (
    <Section title={`Operations (${ops.length})`} actions={<IconButton icon="plus" label="Add operation" onClick={() => addFeature('operation', owner._id)} />}>
      {ops.length === 0 && <div className="prop-empty">No operations.</div>}
      {ops.map((o, i) => (
        <div className="feature-block" key={o._id}>
          <div className="feature-row">
            <select className="vis-select" aria-label="Visibility" value={o.visibility ?? 'public'} onChange={(e) => setProp(o._id, 'visibility', e.target.value)}>
              {VISIBILITIES.map((v) => <option key={v} value={v}>{({ public: '+', private: '−', protected: '#', package: '~' })[v]}</option>)}
            </select>
            <input className={`prop-input${String(o.name ?? '').trim() ? '' : ' invalid'}`} aria-label="Operation name" value={o.name ?? ''} spellCheck={false} onChange={(e) => setProp(o._id, 'name', e.target.value, true)} />
            <button type="button" className={`toggle${o.isStatic ? ' on' : ''}`} title="Static" aria-pressed={!!o.isStatic} onClick={() => setProp(o._id, 'isStatic', !o.isStatic)}>S</button>
            <button type="button" className={`toggle${o.isAbstract ? ' on' : ''}`} title="Abstract" aria-pressed={!!o.isAbstract} onClick={() => setProp(o._id, 'isAbstract', !o.isAbstract)}>A</button>
            <FeatureRowActions id={o._id} index={i} count={ops.length} label="operation" />
          </div>
          <div className="feature-row sub">
            <span className="paren">(</span>
            <DraftInput value={paramsText(doc, o)} label="Parameters" placeholder="a: Type, b: Type" onCommit={(v) => applyParams(o._id, v)} />
            <span className="paren">):</span>
            <DraftInput
              value={typeName(doc, operationParams(doc, o).ret?.type)}
              label="Return type"
              placeholder="void"
              list="grounduml-types"
              className="prop-input narrow"
              onCommit={(v) => apply('Change return type', (d) => setReturnType(d, o._id, v))}
            />
          </div>
        </div>
      ))}
    </Section>
  );
}

function NamedList({ doc, owner, field, kind, title, extra }: { doc: Doc; owner: Elem; field: string; kind: FeatureKind; title: string; extra?: (el: Elem) => ReactNode }) {
  const items = childrenIn(doc, owner, field);
  return (
    <Section title={`${title} (${items.length})`} actions={<IconButton icon="plus" label={`Add ${kind}`} onClick={() => addFeature(kind, owner._id)} />}>
      {items.length === 0 && <div className="prop-empty">None.</div>}
      {items.map((it, i) => (
        <div className="feature-row" key={it._id}>
          <input className="prop-input" aria-label={`${kind} name`} value={it.name ?? ''} spellCheck={false} onChange={(e) => setProp(it._id, 'name', e.target.value, true)} />
          {extra?.(it)}
          <FeatureRowActions id={it._id} index={i} count={items.length} label={kind} />
        </div>
      ))}
    </Section>
  );
}

// ---- Advanced modelling: templates, constraints, tagged values ------------------------------

function TemplateParameters({ doc, owner }: { doc: Doc; owner: Elem }) {
  const items = childrenIn(doc, owner, 'templateParameters');
  return (
    <Section title={`Template parameters (${items.length})`} actions={<IconButton icon="plus" label="Add template parameter" onClick={() => apply('Add template parameter', (d) => addTemplateParameter(d, owner._id).doc)} />}>
      {items.length === 0 && <div className="prop-empty">Not a template. Add a parameter to make it generic, e.g. <code>T</code> or <code>K: Comparable</code>.</div>}
      {items.map((p, i) => (
        <div className="feature-row" key={p._id}>
          <DraftInput value={formatTemplateParameter(doc, p)} label="Template parameter" placeholder="T: Type = Default" onCommit={(v) => apply('Change template parameter', (d) => applyTemplateParameterText(d, p._id, v))} />
          <FeatureRowActions id={p._id} index={i} count={items.length} label="template parameter" />
        </div>
      ))}
    </Section>
  );
}

function Constraints({ doc, owner }: { doc: Doc; owner: Elem }) {
  const items = childrenIn(doc, owner, 'ownedElements').filter((c) => c._type === 'UMLConstraint');
  return (
    <Section title={`Constraints (${items.length})`} actions={<IconButton icon="plus" label="Add constraint" onClick={() => apply('Add constraint', (d) => addConstraint(d, owner._id).doc)} />}>
      {items.length === 0 && <div className="prop-empty">None. Constraints are shown in braces, e.g. <code>{'{balance >= 0}'}</code>.</div>}
      {items.map((c) => (
        <div className="feature-row" key={c._id}>
          <span className="paren">{'{'}</span>
          <input className="prop-input mono" aria-label="Constraint" placeholder="e.g. self.balance >= 0" value={c.specification ?? ''} spellCheck={false} onChange={(e) => setProp(c._id, 'specification', e.target.value, true)} />
          <span className="paren">{'}'}</span>
          <IconButton icon="close" label="Delete constraint" onClick={() => removeOne(c._id, 'constraint')} />
        </div>
      ))}
    </Section>
  );
}

function TaggedValues({ doc, owner }: { doc: Doc; owner: Elem }) {
  const items = childrenIn(doc, owner, 'tags');
  return (
    <Section title={`Tagged values (${items.length})`} actions={<IconButton icon="plus" label="Add tagged value" onClick={() => apply('Add tagged value', (d) => addTag(d, owner._id).doc)} />}>
      {items.length === 0 && <div className="prop-empty">None. Tagged values add extra properties, often with a stereotype.</div>}
      {items.map((t) => (
        <div className="feature-row" key={t._id}>
          <input className="prop-input narrow" aria-label="Tag name" value={t.name ?? ''} spellCheck={false} onChange={(e) => setProp(t._id, 'name', e.target.value, true)} />
          <select className="vis-select wide" aria-label="Tag kind" value={t.kind ?? 'string'} onChange={(e) => setProp(t._id, 'kind', e.target.value)}>
            {TAG_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          {t.kind === 'boolean'
            ? <input type="checkbox" aria-label="Tag value" checked={!!t.checked} onChange={(e) => setProp(t._id, 'checked', e.target.checked)} />
            : t.kind === 'number'
              ? <input className="prop-input" type="number" aria-label="Tag value" value={Number(t.number ?? 0)} onChange={(e) => setProp(t._id, 'number', Number(e.target.value), true)} />
              : t.kind === 'reference'
                ? <TypeInput doc={doc} el={t} k="reference" label="Referenced element" />
                : <input className="prop-input" aria-label="Tag value" value={t.value ?? ''} spellCheck={false} onChange={(e) => setProp(t._id, 'value', e.target.value, true)} />}
          <IconButton icon="close" label="Delete tagged value" onClick={() => removeOne(t._id, 'tagged value')} />
        </div>
      ))}
    </Section>
  );
}

/** The association-class link that involves an element, if any. */
function associationClassLink(doc: Doc, el: Elem): Elem | undefined {
  return Object.values(doc.elements).find((x) => x._type === 'UMLAssociationClassLink' && (refId(x.classSide) === el._id || refId(x.associationSide) === el._id));
}

// ---- Kind-specific sections ---------------------------------------------------------------

function EndSection({ doc, endId, title }: { doc: Doc; endId: string | undefined; title: string }) {
  const end = endId ? doc.elements[endId] : undefined;
  if (!end) return null;
  return (
    <Section title={title}>
      <Field label="Element"><ElementLink doc={doc} id={refId(end.reference)} /></Field>
      <TextProp el={end} k="name" label="Role" placeholder="role name" />
      <TextProp el={end} k="multiplicity" label="Multiplicity" placeholder="e.g. 0..*" />
      {end._type === 'UMLAssociationEnd' && (
        <>
          <Field label="Navigable">
            <select className="prop-input" aria-label="Navigable" value={navigability(end.navigable)} onChange={(e) => setProp(end._id, 'navigable', e.target.value)}>
              <option value="unspecified">Unspecified</option>
              <option value="navigable">Navigable</option>
              <option value="nonnavigable">Not navigable</option>
            </select>
          </Field>
          <SelectProp el={end} k="aggregation" label="Aggregation" options={AGGREGATIONS} fallback="none" />
        </>
      )}
    </Section>
  );
}

function KindSections({ doc, el }: { doc: Doc; el: Elem }) {
  const t = el._type;
  const out: ReactNode[] = [];

  if (CLASSIFIER_TYPES.has(t) && t !== 'UMLUseCaseSubject') {
    if (t === 'UMLEnumeration') out.push(<NamedList key="lit" doc={doc} owner={el} field="literals" kind="literal" title="Literals" />);
    if (featureKindsFor(el).includes('attribute')) {
      out.push(<AttributeTable key="attr" doc={doc} owner={el} />);
      out.push(<OperationTable key="ops" doc={doc} owner={el} />);
    }
    if (/^UML(Class|Interface|DataType|Signal|Component|Collaboration)$/.test(t)) out.push(<TemplateParameters key="tpl" doc={doc} owner={el} />);
    out.push(<Constraints key="cons" doc={doc} owner={el} />);
  }

  const acLink = /^UML(Class|Association)$/.test(t) ? associationClassLink(doc, el) : t === 'UMLAssociationClassLink' ? el : undefined;
  if (acLink) {
    out.push(
      <Section key="ac" title="Association class">
        <Field label="Class"><ElementLink doc={doc} id={refId(acLink.classSide)} /></Field>
        <Field label="Association"><ElementLink doc={doc} id={refId(acLink.associationSide)} /></Field>
      </Section>,
    );
  }

  if (t === 'UMLState') {
    const acts = (field: string) => childrenIn(doc, el, field).map((b) => b.name).join('; ');
    const regions = childrenIn(doc, el, 'regions');
    out.push(
      <Section key="st" title="State">
        {(['entryActivities', 'doActivities', 'exitActivities'] as const).map((f) => (
          <Field key={f} label={f.replace('Activities', '')}>
            <DraftInput value={acts(f)} label={`${f.replace('Activities', '')} behaviour`} placeholder="action; another action" onCommit={(v) => apply('Change state behaviour', (d) => setStateActivities(d, el._id, f, v))} />
          </Field>
        ))}
        <Field label="Regions" hint="A composite state has one region; orthogonal (concurrent) states have more.">
          <span className="prop-static">{regions.length === 0 ? 'Simple state' : regions.length === 1 ? 'Composite (1 region)' : `Orthogonal (${regions.length} regions)`}</span>
        </Field>
        <div className="prop-actions">
          <button type="button" className="btn small" onClick={() => apply('Add region', (d) => {
            let cur = d;
            // A simple state becomes composite with its first region; the next one makes it orthogonal.
            if (!((cur.elements[el._id].regions ?? []) as string[]).length) cur = addRegion(cur, el._id).doc;
            return addRegion(cur, el._id).doc;
          })}>{regions.length === 0 ? 'Make orthogonal' : 'Add region'}</button>
          {regions.length > 0 && (
            <button type="button" className="btn small" disabled={childrenIn(doc, regions[regions.length - 1], 'vertices').length > 0}
              title="Only an empty region can be removed" onClick={() => removeOne(regions[regions.length - 1]._id, 'region')}>Remove last region</button>
          )}
        </div>
        <div className="prop-hint">Draw states inside this state to make them substates.</div>
      </Section>,
    );
  }

  if (t === 'UMLAction' && !el.frameKind) {
    out.push(<Section key="act" title="Action"><SelectProp el={el} k="kind" label="Kind" options={ACTION_KINDS} fallback="opaque" /></Section>);
  }

  if (t === 'UMLInputPin' || t === 'UMLOutputPin') {
    out.push(
      <Section key="pin" title="Pin">
        <Field label="Type"><TypeInput doc={doc} el={el} /></Field>
        <TextProp el={el} k="multiplicity" label="Multiplicity" placeholder="e.g. 1" />
      </Section>,
    );
  }

  if (t === 'UMLAttribute' || t === 'UMLPort') {
    out.push(
      <Section key="attr" title="Attribute">
        <Field label="Type"><TypeInput doc={doc} el={el} /></Field>
        <TextProp el={el} k="multiplicity" label="Multiplicity" placeholder="e.g. 1..*" />
        <TextProp el={el} k="defaultValue" label="Default" />
        <div className="prop-checks">
          <CheckProp el={el} k="isStatic" label="Static" />
          <CheckProp el={el} k="isReadOnly" label="Read-only" />
          <CheckProp el={el} k="isDerived" label="Derived" />
        </div>
        <div className="prop-checks">
          <CheckProp el={el} k="isOrdered" label="Ordered" hint="Shown as {ordered}" />
          <CheckProp el={el} k="isUnique" label="Unique" hint="Shown as {unique}" />
          <CheckProp el={el} k="isID" label="Identifier" hint="Shown as {id}" />
        </div>
        {el.aggregation !== undefined && <SelectProp el={el} k="aggregation" label="Aggregation" options={AGGREGATIONS} fallback="none" />}
      </Section>,
    );
  }

  if (t === 'UMLOperation') {
    out.push(
      <Section key="op" title="Operation">
        <Field label="Parameters"><DraftInput value={paramsText(doc, el)} label="Parameters" placeholder="a: Type, b: Type" onCommit={(v) => applyParams(el._id, v)} /></Field>
        <Field label="Returns">
          <DraftInput value={typeName(doc, operationParams(doc, el).ret?.type)} label="Return type" placeholder="void" list="grounduml-types" onCommit={(v) => apply('Change return type', (d) => setReturnType(d, el._id, v))} />
        </Field>
        <div className="prop-checks">
          <CheckProp el={el} k="isStatic" label="Static" />
          <CheckProp el={el} k="isAbstract" label="Abstract" />
          <CheckProp el={el} k="isQuery" label="Query" />
        </div>
      </Section>,
    );
  }

  if (t === 'UMLParameter') {
    out.push(
      <Section key="par" title="Parameter">
        <Field label="Type"><TypeInput doc={doc} el={el} /></Field>
        <SelectProp el={el} k="direction" label="Direction" options={['in', 'inout', 'out', 'return']} fallback="in" />
        <TextProp el={el} k="defaultValue" label="Default" />
      </Section>,
    );
  }

  if (el.end1 && el.end2) {
    out.push(<EndSection key="e1" doc={doc} endId={el.end1} title="End 1 (source)" />);
    out.push(<EndSection key="e2" doc={doc} endId={el.end2} title="End 2 (target)" />);
  }

  if (el.source !== undefined && el.target !== undefined) {
    out.push(
      <Section key="rel" title="Connects">
        <Field label="Source"><ElementLink doc={doc} id={refId(el.source)} /></Field>
        <Field label="Target"><ElementLink doc={doc} id={refId(el.target)} /></Field>
      </Section>,
    );
  }

  if (t === 'UMLMessage') {
    out.push(
      <Section key="msg" title="Message">
        <SelectProp el={el} k="messageSort" label="Kind" options={MESSAGE_SORTS} fallback="synchCall" />
        <TextProp el={el} k="arguments" label="Arguments" placeholder="e.g. id, amount" />
        <TextProp el={el} k="guard" label="Guard" />
      </Section>,
    );
  }

  if (t === 'UMLTransition') {
    const triggers = childrenIn(doc, el, 'triggers').map((tr) => tr.name).join(', ');
    const effect = childrenIn(doc, el, 'effects').map((ef) => ef.name).join('; ');
    out.push(
      <Section key="tr" title="Transition">
        <Field label="Triggers"><DraftInput value={triggers} label="Triggers" placeholder="event1, event2" onCommit={(v) => apply('Change triggers', (d) => setTriggers(d, el._id, v))} /></Field>
        <TextProp el={el} k="guard" label="Guard" placeholder="condition" />
        <Field label="Effect"><DraftInput value={effect} label="Effect" placeholder="action" onCommit={(v) => apply('Change effect', (d) => setEffect(d, el._id, v))} /></Field>
      </Section>,
    );
  }

  if (t === 'UMLControlFlow' || t === 'UMLObjectFlow') {
    out.push(<Section key="flow" title="Flow"><TextProp el={el} k="guard" label="Guard" placeholder="condition" /></Section>);
  }

  if (t === 'UMLCombinedFragment') {
    out.push(
      <Section key="cf" title="Combined Fragment">
        <SelectProp el={el} k="interactionOperator" label="Operator" options={INTERACTION_OPERATORS} fallback="alt" />
      </Section>,
    );
    out.push(
      <NamedList key="operands" doc={doc} owner={el} field="operands" kind="operand" title="Operands"
        extra={(op) => <input className="prop-input" aria-label="Guard" placeholder="[guard]" value={op.guard ?? ''} spellCheck={false} onChange={(e) => setProp(op._id, 'guard', e.target.value, true)} />} />,
    );
  }

  if (t === 'UMLObject') {
    const choices = classifierChoices(doc);
    const cls = refId(el.classifier);
    out.push(
      <Section key="obj" title="Object">
        <Field label="Classifier">
          <select className="prop-input" aria-label="Classifier" value={cls ?? ''} onChange={(e) => apply('Change classifier', (d) => updateElem(d, el._id, { classifier: e.target.value ? ref(e.target.value) : null }))}>
            <option value="">(none)</option>
            {choices.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        </Field>
      </Section>,
    );
    out.push(
      <NamedList key="slots" doc={doc} owner={el} field="slots" kind="slot" title="Slots"
        extra={(s) => <input className="prop-input" aria-label="Value" placeholder="value" value={s.value ?? ''} spellCheck={false} onChange={(e) => setProp(s._id, 'value', e.target.value, true)} />} />,
    );
  }

  if (t === 'UMLLifeline') {
    out.push(<Section key="ll" title="Lifeline"><div className="prop-checks"><CheckProp el={el} k="isActor" label="Show as actor" /></div></Section>);
  }

  if (el.timingStates !== undefined) {
    out.push(
      <Section key="timing" title="Timing">
        <div className="prop-hint">States, one per line (top to bottom):</div>
        <textarea className="doc-input small" aria-label="States" value={el.timingStates ?? ''} onChange={(e) => setProp(el._id, 'timingStates', e.target.value, true)} />
        <div className="prop-hint">Timeline, one change per line as <code>time state</code>:</div>
        <textarea className="doc-input small mono" aria-label="Timeline" value={el.timingTimeline ?? ''} onChange={(e) => setProp(el._id, 'timingTimeline', e.target.value, true)} />
      </Section>,
    );
  }

  if (t === 'UMLPseudostate') {
    out.push(
      <Section key="ps" title="Pseudostate">
        <SelectProp el={el} k="kind" label="Kind" options={['initial', 'choice', 'junction', 'shallowHistory', 'deepHistory', 'fork', 'join', 'entryPoint', 'exitPoint', 'terminate']} />
      </Section>,
    );
  }

  if (t === 'UMLActivityPartition') {
    out.push(<Section key="sw" title="Swimlane"><div className="prop-checks"><CheckProp el={el} k="isDimension" label="Dimension" /></div></Section>);
  }

  return <>{out}</>;
}

// ---- View style ----------------------------------------------------------------------------

function ColorField({ label, value, fallback, onChange }: { label: string; value: string | undefined; fallback: string; onChange: (v: string | undefined) => void }) {
  return (
    <Field label={label}>
      <span className="color-field">
        <input type="color" aria-label={label} value={value || fallback} onChange={(e) => onChange(e.target.value)} />
        <span className="mono muted">{value || 'default'}</span>
        {value && <IconButton icon="close" label={`Reset ${label.toLowerCase()}`} onClick={() => onChange(undefined)} />}
      </span>
    </Field>
  );
}

function StyleSection({ views }: { views: Elem[] }) {
  const first = views[0];
  const common = (k: string) => (views.every((v) => v[k] === first[k]) ? (first[k] as string | undefined) : undefined);
  const edges = views.filter(isEdgeView);
  return (
    <Section title={views.length > 1 ? `Style (${views.length} views)` : 'Style'}>
      {views.some((v) => !isEdgeView(v)) && <ColorField label="Fill" value={common('fillColor')} fallback="#ffffff" onChange={(v) => styleSelection({ fillColor: v }, 'Fill Color')} />}
      <ColorField label="Line" value={common('lineColor')} fallback="#2b2f36" onChange={(v) => styleSelection({ lineColor: v }, 'Line Color')} />
      <ColorField label="Text" value={common('fontColor')} fallback="#16191d" onChange={(v) => styleSelection({ fontColor: v }, 'Text Color')} />
      {edges.length > 0 && (
        <Field label="Line style">
          <select className="prop-input" aria-label="Line style" value={edges.every((e) => Number(e.lineStyle ?? 1) === 0) ? '0' : '1'} onChange={(e) => styleSelection({ lineStyle: Number(e.target.value) }, 'Line Style')}>
            <option value="1">Oblique</option>
            <option value="0">Rectilinear</option>
          </select>
        </Field>
      )}
      {views.length === 1 && /^UML(Class|Interface|Enumeration|DataType|Signal|PrimitiveType)View$/.test(first._type) && (
        <div className="prop-checks">
          <label className="prop-check"><input type="checkbox" checked={first.showVisibility !== false} onChange={(e) => setProp(first._id, 'showVisibility', e.target.checked)} />Show visibility</label>
          <label className="prop-check"><input type="checkbox" checked={!!first.suppressAttributes} onChange={(e) => setProp(first._id, 'suppressAttributes', e.target.checked)} />Hide attributes</label>
          <label className="prop-check"><input type="checkbox" checked={!!first.suppressOperations} onChange={(e) => setProp(first._id, 'suppressOperations', e.target.checked)} />Hide operations</label>
        </div>
      )}
      {views.length === 1 && first._type === 'UMLInterfaceView' && (
        <div className="prop-checks">
          <label className="prop-check" title="Draw the interface as a ball: realizations become provided interfaces, dependencies required ones (ball and socket).">
            <input type="checkbox" checked={first.stereotypeDisplay === 'icon'} onChange={(e) => setProp(first._id, 'stereotypeDisplay', e.target.checked ? 'icon' : 'label')} />Draw as ball (lollipop)
          </label>
        </div>
      )}
      {views.length === 1 && !isEdgeView(first) && first.width !== undefined && (
        <div className="prop-geom mono muted">x {Math.round(Number(first.left) || 0)} · y {Math.round(Number(first.top) || 0)} · {Math.round(Number(first.width) || 0)} × {Math.round(Number(first.height) || 0)}</div>
      )}
    </Section>
  );
}

// ---- Inspector ------------------------------------------------------------------------------

const NAMELESS_OK = /Generalization|Realization|Dependency|Include|Extend|Association|Link|Connector|Flow|Transition|Pseudostate|InitialNode|FinalNode|ForkNode|DecisionNode|JoinNode|MergeNode|FinalState|Region/;

export function Inspector() {
  const doc = useProject((s) => s.doc);
  const selection = useWorkspace((s) => s.selection);
  const selectedViews = useWorkspace((s) => s.selectedViews);
  const { openDiagram } = useWorkspace.getState();

  if (!doc) return <div className="panel-empty">No project is open.</div>;
  const views = selectedViews.map((id) => doc.elements[id]).filter(Boolean);
  const types = (
    <datalist id="grounduml-types">
      {['String', 'Integer', 'Boolean', 'Real', 'void', 'int', 'long', 'double', 'float', 'char', 'Date', 'List', 'Map'].map((t) => <option key={t} value={t} />)}
      {classifierChoices(doc).map((c) => <option key={c._id} value={c.name} />)}
    </datalist>
  );

  if (selection.length > 1) {
    return (
      <div className="inspector">
        {types}
        <div className="inspector-head">
          <Icon name="select" size={20} />
          <div>
            <div className="inspector-name">{selection.length} elements selected</div>
            <div className="inspector-type">Edit one element at a time to see its properties</div>
          </div>
        </div>
        {views.length > 0 && <StyleSection views={views} />}
      </div>
    );
  }

  const el = selection[0] ? doc.elements[selection[0]] : undefined;
  if (!el) {
    return <div className="panel-empty">Select an element on the canvas or in the Model Explorer to edit its properties.</div>;
  }

  // A view with no model element (note, text, …).
  if (isViewType(el._type)) {
    return (
      <div className="inspector" key={el._id}>
        <div className="inspector-head">
          <Icon name={el._type === 'UMLNoteView' ? 'note' : el._type === 'UMLTextView' ? 'text' : 'select'} size={20} />
          <div>
            <div className="inspector-name">{typeLabel(el._type)}</div>
            <div className="inspector-type">Diagram annotation</div>
          </div>
        </div>
        {el.text !== undefined && (
          <Section title="Text">
            <textarea className="doc-input" aria-label="Text" value={el.text ?? ''} onChange={(e) => setProp(el._id, 'text', e.target.value, true)} />
          </Section>
        )}
        <StyleSection views={views.length ? views : [el]} />
      </div>
    );
  }

  const parent = el._parent ? doc.elements[el._parent] : undefined;
  const diagramDef = DIAGRAM_TYPE_MAP[el._type];
  const isDiagram = isDiagramType(el._type);
  const isRoot = el._id === doc.rootId;
  const owned = explorerChildren(doc, el).length;
  const diagramCount = isDiagram ? 0 : allDiagrams(doc, el._id).length;
  const nameOptional = NAMELESS_OK.test(el._type) || /End$/.test(el._type);
  const hasVisibility = !isDiagram && !isRoot && (CLASSIFIER_TYPES.has(el._type) || /^UML(Attribute|Operation|Package|Port|Association)$/.test(el._type));
  const canAbstract = CLASSIFIER_TYPES.has(el._type) && el._type !== 'UMLUseCaseSubject' && el._type !== 'UMLActor';

  return (
    <div className="inspector" key={el._id}>
      {types}
      <div className="inspector-head">
        <Icon name={diagramDef?.icon ?? iconForType(el._type, el)} size={20} />
        <div>
          <div className="inspector-name">{displayName(doc, el)}</div>
          <div className="inspector-type">{typeLabel(el._type, el)}</div>
        </div>
      </div>

      <Section title="General">
        <TextProp el={el} k="name" label="Name" invalidWhenEmpty={!nameOptional} />
        {!isDiagram && !isRoot && <TextProp el={el} k="stereotype" label="Stereotype" placeholder="e.g. entity" />}
        {hasVisibility && <SelectProp el={el} k="visibility" label="Visibility" options={VISIBILITIES} fallback="public" />}
        {canAbstract && (
          <div className="prop-checks">
            <CheckProp el={el} k="isAbstract" label="Abstract" />
            <CheckProp el={el} k="isLeaf" label="Leaf (final)" />
            {el._type === 'UMLClass' && <CheckProp el={el} k="isActive" label="Active" />}
          </div>
        )}
        {parent && !isRoot && (
          <Field label="Owner"><ElementLink doc={doc} id={parent._id} /></Field>
        )}
        {isDiagram ? (
          <div className="prop-actions">
            <button className="btn small" onClick={() => openDiagram(el._id)}>Open Diagram</button>
          </div>
        ) : (
          owned + diagramCount > 0 && <Field label="Contents"><span className="prop-static">{owned} owned, {diagramCount} diagram{diagramCount === 1 ? '' : 's'}</span></Field>
        )}
        <Field label="ID"><span className="prop-static mono" title="Element identifier (stored as _id in .mdj files)">{el._id}</span></Field>
      </Section>

      <KindSections doc={doc} el={el} />
      {!isDiagram && !isRoot && !/End$/.test(el._type) && <TaggedValues doc={doc} owner={el} />}

      {views.length > 0 && <StyleSection views={views} />}

      <section className="prop-section grow">
        <div className="prop-section-head"><h4>Documentation</h4></div>
        <textarea
          className="doc-input"
          value={el.documentation ?? ''}
          placeholder={isDiagram ? 'Describe this diagram…' : 'Describe this element…'}
          aria-label="Documentation"
          onChange={(e) => setProp(el._id, 'documentation', e.target.value, true)}
        />
      </section>
    </div>
  );
}
