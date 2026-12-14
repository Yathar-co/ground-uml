// Element ids: 16 random bytes, base64-encoded (24 characters), the same shape
// as the ids found in .mdj files.

export function newId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
