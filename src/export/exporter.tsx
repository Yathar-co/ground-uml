// Export of diagrams (SVG, PNG, PDF) and of the model (JSON, MDJ).
//
// Diagram images are rendered from the same SVG components as the canvas, as a
// standalone SVG document cropped to the diagram's content with a margin.

import { renderToStaticMarkup } from 'react-dom/server';
import type { Doc } from '../model/core';
import { buildScene, DiagramDrawing, PAPER } from '../diagram/render';
import { nest, writeMdj } from '../serialization/mdj';

export interface DiagramImage {
  svg: string;
  width: number;
  height: number;
}

const MARGIN = 24;

/** Standalone SVG markup of a diagram, or null when the diagram is empty. */
export function diagramSvg(doc: Doc, diagramId: string, opts: { margin?: number; background?: boolean } = {}): DiagramImage | null {
  const scene = buildScene(doc, diagramId);
  if (!scene.bounds) return null;
  const m = opts.margin ?? MARGIN;
  const b = scene.bounds;
  const width = Math.ceil(b.width + m * 2);
  const height = Math.ceil(b.height + m * 2);
  const body = renderToStaticMarkup(
    <g transform={`translate(${m - b.x} ${m - b.y})`}>
      <DiagramDrawing doc={doc} scene={scene} />
    </g>,
  );
  const title = escapeXml(String(doc.elements[diagramId]?.name ?? 'Diagram'));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<title>${title}</title>` +
    (opts.background !== false ? `<rect width="100%" height="100%" fill="${PAPER}"/>` : '') +
    body +
    `</svg>`;
  return { svg, width, height };
}

function escapeXml(s: string) {
  return s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
}

/** Rasterises SVG to PNG bytes (base64) at the given scale. */
export async function svgToPngBase64(image: DiagramImage, scale = 2): Promise<string> {
  const blob = new Blob([image.svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('The diagram could not be rasterised.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available.');
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, image.width, image.height);
    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.slice(dataUrl.indexOf(',') + 1);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The model as plain, readable JSON (the same tree as .mdj, two-space indented). */
export function modelJson(doc: Doc): string {
  return JSON.stringify(nest(doc, doc.rootId), null, 2);
}

export function projectMdj(doc: Doc): string {
  return writeMdj(doc);
}

export { downloadFile, safeFileName } from './download';
