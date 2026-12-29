import { isIP } from 'node:net';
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

// The characters addresses use in practice, at a domain name. Anything wider lets markup such as
// `![x](//host/p.png)@a.example` pass as an email.
const EMAIL = /^[a-z0-9._%+-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
// Ethereum, and Bitcoin bech32 (bc1..., one case throughout) are case-insensitive. Bitcoin base58
// (1... or 3..., no 0, O, I or l) is case-sensitive.
const ETHEREUM = /^0x[0-9a-f]{40}$/i;
const BITCOIN_BECH32 = /^(?:bc1[ac-hj-np-z02-9]{11,71}|BC1[AC-HJ-NP-Z02-9]{11,71})$/;
const BITCOIN_BASE58 = /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/;
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
// Only heuristics: usernames look like `salt_drift73`, pseudonyms like `Öökull`.
const USERNAME = /^[\p{L}\d]+(?:[._-][\p{L}\d]+)*$/u;
const PSEUDONYM = /^\p{Lu}\p{Ll}+$/u;

// ip, email, wallet and domain have a fixed format, so the entity itself says what it is.
// An IPv6 zone (`fe80::1%eth0`) is free text, so it is not an IP here.
export function typeFromFormat(entity: string): FindingType | null {
  if (isIP(entity) !== 0 && !entity.includes('%')) return 'ip';
  if (EMAIL.test(entity)) return 'email';
  if (isCaseInsensitiveWallet(entity) || BITCOIN_BASE58.test(entity)) return 'wallet';
  if (DOMAIN.test(entity)) return 'domain';
  return null;
}

// Wallets whose address means the same in any case, so they can be stored lowercase.
export function isCaseInsensitiveWallet(entity: string): boolean {
  return ETHEREUM.test(entity) || BITCOIN_BECH32.test(entity);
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

// A format the entity has wins over the declared type. Between username and pseudonym the
// format is only a guess, so the declared type is kept and a disagreement is flagged.
export function resolveType(typeRaw: unknown, entity: string): { type: FindingType; issues: IssueFlag[] } {
  const declared = declaredType(typeRaw);
  const fromFormat = typeFromFormat(entity);

  if (fromFormat) {
    if (declared === fromFormat) return { type: fromFormat, issues: [] };
    // Only a known type can mismatch. A missing or unknown one (`url`) is not recognised, as for a
    // name below.
    return { type: fromFormat, issues: [declared ? 'type_mismatch' : 'unknown_type'] };
  }

  const guess = guessNameType(entity);
  if (declared === 'username' || declared === 'pseudonym') {
    if (guess) return { type: declared, issues: guess !== declared ? ['type_mismatch'] : [] };
    // Neither a username nor a pseudonym, such as a sentence: the declared type stays, as for a
    // wallet below, but the entity is flagged.
    return { type: declared, issues: entity ? ['unrecognised_format'] : [] };
  }
  if (declared === 'wallet') {
    // Wallet formats are open-ended: another chain's address is still a wallet. A name guess is
    // too weak to overrule that, so the declared type stays.
    return { type: declared, issues: entity ? ['unrecognised_format'] : [] };
  }
  if (declared) {
    // Declared as ip/email/domain, whose valid forms are all recognised, so the entity is not one
    // (F-10582: `IP` for zephyr_raven92).
    return { type: guess ?? 'unknown', issues: ['type_mismatch'] };
  }
  return { type: guess ?? 'unknown', issues: ['unknown_type'] };
}
