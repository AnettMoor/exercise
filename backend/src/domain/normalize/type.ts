import type { FindingType } from '../finding.js';
import type { IssueFlag } from '../issues.js';

const DECLARED: Record<string, FindingType> = {
  domain: 'domain',
  ip: 'ip',
  ipv4: 'ip',
  ipv6: 'ip',
  email: 'email',
  wallet: 'wallet',
  username: 'username',
  pseudonym: 'pseudonym',
  // the source data's words for username and pseudonym
  handle: 'username',
  alias: 'pseudonym',
};

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`);
// The characters addresses use in practice, at a domain name. Anything wider lets markup such as
// `![x](//host/p.png)@a.example` pass as an email.
const EMAIL = /^[a-z0-9._%+-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const WALLET = /^0x[0-9a-f]{40}$/i;
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
// Only heuristics: usernames look like `salt_drift73`, pseudonyms like `Öökull`.
const USERNAME = /^[\p{L}\d]+(?:[._-][\p{L}\d]+)*$/u;
const PSEUDONYM = /^\p{Lu}\p{Ll}+$/u;

// ip, email, wallet and domain have a fixed format, so the entity itself says what it is.
export function typeFromFormat(entity: string): FindingType | null {
  if (IPV4.test(entity)) return 'ip';
  if (EMAIL.test(entity)) return 'email';
  if (WALLET.test(entity)) return 'wallet';
  if (DOMAIN.test(entity)) return 'domain';
  return null;
}

function guessNameType(entity: string): 'username' | 'pseudonym' | null {
  if (PSEUDONYM.test(entity)) return 'pseudonym';
  if (USERNAME.test(entity) && /[_\d]/.test(entity) && /\p{L}/u.test(entity)) return 'username';
  return null;
}

// Whether the entity has the shape of one of the types, rather than being free text.
export function hasEntityFormat(entity: string): boolean {
  return typeFromFormat(entity) !== null || guessNameType(entity) !== null;
}

export function declaredType(typeRaw: unknown): FindingType | null {
  if (typeof typeRaw !== 'string') return null;
  return DECLARED[typeRaw.trim().toLowerCase()] ?? null;
}

// The entity's format wins over the declared type. Between username and pseudonym the
// format is only a guess, so the declared type is kept and a disagreement is flagged.
export function resolveType(typeRaw: unknown, entity: string): { type: FindingType; issues: IssueFlag[] } {
  const declared = declaredType(typeRaw);
  const fromFormat = typeFromFormat(entity);

  if (fromFormat) {
    return { type: fromFormat, issues: declared === fromFormat ? [] : ['type_mismatch'] };
  }

  const guess = guessNameType(entity);
  if (declared === 'username' || declared === 'pseudonym') {
    return { type: declared, issues: guess && guess !== declared ? ['type_mismatch'] : [] };
  }
  if (declared) {
    // Declared as ip/email/wallet/domain, but the entity doesn't have that format.
    return { type: guess ?? 'unknown', issues: ['type_mismatch'] };
  }
  return { type: guess ?? 'unknown', issues: ['unknown_type'] };
}
