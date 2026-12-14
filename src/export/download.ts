// Small helpers shared by saving and exporting (kept out of the exporter chunk).

/** File-name-safe version of an element name. */
export function safeFileName(name: string, fallback = 'diagram'): string {
  // Control characters are not allowed in file names on any platform.
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

/** Browser fallback: trigger a download. */
export function downloadFile(name: string, content: string, mime: string, base64 = false) {
  const data = base64 ? Uint8Array.from(atob(content), (c) => c.charCodeAt(0)) : content;
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
