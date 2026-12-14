// Drag handle between panels. `axis="x"` resizes a width, `axis="y"` a height.
// `direction` is +1 when dragging right/down grows the panel, -1 otherwise.

import { useRef } from 'react';

interface SplitterProps {
  axis: 'x' | 'y';
  value: number;
  direction: 1 | -1;
  onChange: (size: number) => void;
  onReset?: () => void;
  label: string;
}

export function Splitter({ axis, value, direction, onChange, onReset, label }: SplitterProps) {
  const start = useRef<{ pos: number; value: number } | null>(null);

  return (
    <div
      className={`splitter splitter-${axis}`}
      role="separator"
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuenow={value}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { pos: axis === 'x' ? e.clientX : e.clientY, value };
        document.body.classList.add(axis === 'x' ? 'resizing-x' : 'resizing-y');
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const pos = axis === 'x' ? e.clientX : e.clientY;
        onChange(start.current.value + (pos - start.current.pos) * direction);
      }}
      onPointerUp={(e) => {
        start.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
        document.body.classList.remove('resizing-x', 'resizing-y');
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 40 : 10;
        const grow = axis === 'x' ? (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) : (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0);
        if (!grow) return;
        e.preventDefault();
        onChange(value + grow * step * direction);
      }}
    />
  );
}
