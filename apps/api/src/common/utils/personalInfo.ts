export type PersonalInfoType = 'phone' | 'email' | 'aadhaar_like' | 'address_hint';

export interface PersonalInfoFinding {
  type: PersonalInfoType;
  value: string;
}

const PHONE_PATTERN = /(?:\+?91[\s-]?)?(?<!\d)[6-9]\d{9}(?!\d)/g;
const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const AADHAAR_LIKE_PATTERN = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g;
const ADDRESS_HINT_PATTERN =
  /\b(flat|house|home|door|plot)\s*(no\.?|number|#)?\s*[a-z0-9-]{1,12}\b|\bnear my (house|home|flat)\b/gi;

const uniqueFindings = (findings: PersonalInfoFinding[]): PersonalInfoFinding[] => {
  const seen = new Set<string>();
  return findings.filter((finding) => {
    const key = `${finding.type}:${finding.value.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export function scanPersonalInfo(text: string): PersonalInfoFinding[] {
  if (!text) return [];
  const findings: PersonalInfoFinding[] = [];
  for (const match of text.matchAll(PHONE_PATTERN)) {
    if (match[0]) findings.push({ type: 'phone', value: match[0] });
  }
  for (const match of text.matchAll(EMAIL_PATTERN)) {
    if (match[0]) findings.push({ type: 'email', value: match[0] });
  }
  for (const match of text.matchAll(AADHAAR_LIKE_PATTERN)) {
    if (match[0]) findings.push({ type: 'aadhaar_like', value: match[0] });
  }
  for (const match of text.matchAll(ADDRESS_HINT_PATTERN)) {
    if (match[0]) findings.push({ type: 'address_hint', value: match[0] });
  }
  return uniqueFindings(findings);
}

export function redactPersonalInfo(text: string): string {
  if (!text) return '';
  return text
    .replace(EMAIL_PATTERN, '[email redacted]')
    .replace(PHONE_PATTERN, '[phone redacted]')
    .replace(AADHAAR_LIKE_PATTERN, '[number redacted]')
    .replace(ADDRESS_HINT_PATTERN, '[address detail redacted]');
}

export function containsPersonalInfo(text: string): boolean {
  return scanPersonalInfo(text).length > 0;
}
