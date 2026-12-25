import { collapseSpaces } from './normalize/text.js';

// The closed vocabulary agents get instead of note text. Notes are written by the sources, so
// none of their text goes to an MCP client: a note made only of the sentences below becomes
// their tags, and any other note is withheld. This doesn't depend on recognising an injection,
// since text nobody listed here never matches.

export const NOTE_TAGS = [
  'same_paste_as_case_entity',
  'beaconing_every_300s',
  'mentioned_twice_in_leaked_chat',
  'low_confidence_single_source',
  'reused_password_hash',
  'registered_three_days_before_incident',
  'messages_from_same_ip',
  'flagged_in_phishing_campaign',
  'encrypted_file_on_server',
  'unverified_source',
  'repeated_night_logins',
  'in_phishing_kit_config',
  'resolves_to_c2_range',
] as const;

export type NoteTag = (typeof NOTE_TAGS)[number];

// Each tag's sentences in English and Estonian. The first of each pair occurs in the data;
// the other is our translation, so a source writing in the other language gets the same tag.
const SENTENCES: [string, NoteTag][] = [
  ['Appears in the same paste as another case entity.', 'same_paste_as_case_entity'],
  ['Esineb samas pastes kui mõni teine juhtumi objekt.', 'same_paste_as_case_entity'],
  ['Observed beaconing every 300s.', 'beaconing_every_300s'],
  ['Täheldati majakasignaali iga 300 sekundi järel.', 'beaconing_every_300s'],
  ['Mentioned twice in leaked chat export.', 'mentioned_twice_in_leaked_chat'],
  ['Mainiti kaks korda lekkinud vestluste ekspordis.', 'mentioned_twice_in_leaked_chat'],
  ['Low confidence, single source.', 'low_confidence_single_source'],
  ['Madal usaldusväärsus, üks allikas.', 'low_confidence_single_source'],
  ['Linked to reused password hash.', 'reused_password_hash'],
  ['Seotud korduvkasutatud parooliräsiga.', 'reused_password_hash'],
  ['Registered three days before the incident.', 'registered_three_days_before_incident'],
  ['Domeen registreeriti kolm päeva enne rünnakut.', 'registered_three_days_before_incident'],
  ['Registreeriti kolm päeva enne intsidenti.', 'registered_three_days_before_incident'],
  ['Domain was registered three days before the attack.', 'registered_three_days_before_incident'],
  ['Sõnum saadeti ühelt ja samalt IP-aadressilt.', 'messages_from_same_ip'],
  ['The message was sent from one and the same IP address.', 'messages_from_same_ip'],
  ['Kasutaja märgiti õngitsuskampaanias.', 'flagged_in_phishing_campaign'],
  ['The user was flagged in a phishing campaign.', 'flagged_in_phishing_campaign'],
  ['Šifreeritud fail leiti serverist.', 'encrypted_file_on_server'],
  ['An encrypted file was found on the server.', 'encrypted_file_on_server'],
  ['Allikas on ebakindel, vajab kontrolli.', 'unverified_source'],
  ['The source is unreliable, needs verification.', 'unverified_source'],
  ['Žurnaal näitas korduvaid sisselogimisi öösel.', 'repeated_night_logins'],
  ['The log showed repeated logins at night.', 'repeated_night_logins'],
];

// Sentences about the finding's own entity. Naming any other value is no match, so the
// entity slot can't carry text of its own.
const ABOUT_ENTITY: [(entity: string) => string, NoteTag][] = [
  [(entity) => `Seen in phishing kit config for ${entity}.`, 'in_phishing_kit_config'],
  [(entity) => `${entity} leiti õngitsuskomplekti seadistusest.`, 'in_phishing_kit_config'],
  [(entity) => `${entity} resolved to known C2 range.`, 'resolves_to_c2_range'],
  [(entity) => `${entity} lahendus teadaolevasse C2-vahemikku.`, 'resolves_to_c2_range'],
];

// Lowercase, one kind of quote and dash, single spaces, and a final period added when it is
// missing, so these differences never decide whether a note matches.
function normalize(text: string): string {
  const flat = collapseSpaces(
    text
      .normalize('NFC')
      .toLowerCase()
      .replace(/[‘’‚‛′]/g, "'")
      .replace(/[“”„‟″]/g, '"')
      .replace(/[‐-―−]/g, '-'),
  );
  return flat === '' || flat.endsWith('.') ? flat : `${flat}.`;
}

const FIXED = SENTENCES.map(([sentence, tag]) => [normalize(sentence), tag] as const);

// The tags of a note made only of known sentences, in the order they appear, or null when any
// part of it is not a known sentence.
export function noteTags(notes: string, entity: string): NoteTag[] | null {
  const known = [...FIXED, ...ABOUT_ENTITY.map(([sentence, tag]) => [normalize(sentence(entity.trim())), tag] as const)];
  const tags: NoteTag[] = [];
  let rest = normalize(notes);
  while (rest !== '') {
    const match = known.find(([sentence]) => rest === sentence || rest.startsWith(`${sentence} `));
    if (!match) return null;
    if (!tags.includes(match[1])) tags.push(match[1]);
    rest = rest.slice(match[0].length).trimStart();
  }
  return tags.length > 0 ? tags : null;
}
