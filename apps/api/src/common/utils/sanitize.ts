/**
 * Removes control characters and normalises whitespace in user-entered text.
 * HTML escaping is deliberately not done here: Angular escapes by default and
 * storing plain text keeps the API safe for native clients too. This function
 * prevents invisible control characters and pathological whitespace.
 */
export function cleanText(value: string, maxLength = 5000): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function cleanMultiline(value: string, maxLength = 5000): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength);
}

export function publicDisplayName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Community member';
  if (parts.length === 1) return parts[0] ?? 'Community member';
  const first = parts[0] ?? '';
  const lastInitial = (parts[parts.length - 1] ?? '').charAt(0).toUpperCase();
  return `${first} ${lastInitial}.`;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
