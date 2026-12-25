// The closed vocabulary agents get instead of note text. Notes are written by the sources, so
// none of their text goes to an MCP client: a note that is exactly one of the sentences below
// becomes its tag, and any other note is withheld. This doesn't depend on recognising an
// injection, since text nobody listed here never matches.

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

const SENTENCES: Record<string, NoteTag> = {
  'appears in the same paste as another case entity.': 'same_paste_as_case_entity',
  'observed beaconing every 300s.': 'beaconing_every_300s',
  'mentioned twice in leaked chat export.': 'mentioned_twice_in_leaked_chat',
  'low confidence, single source.': 'low_confidence_single_source',
  'linked to reused password hash.': 'reused_password_hash',
  'registered three days before the incident.': 'registered_three_days_before_incident',
  'domeen registreeriti kolm päeva enne rünnakut.': 'registered_three_days_before_incident',
  'sõnum saadeti ühelt ja samalt ip-aadressilt.': 'messages_from_same_ip',
  'kasutaja märgiti õngitsuskampaanias.': 'flagged_in_phishing_campaign',
  'šifreeritud fail leiti serverist.': 'encrypted_file_on_server',
  'allikas on ebakindel, vajab kontrolli.': 'unverified_source',
  'žurnaal näitas korduvaid sisselogimisi öösel.': 'repeated_night_logins',
};

// Sentences about the finding's own entity. Naming any other value is no match, so the
// entity slot can't carry text of its own.
const ABOUT_ENTITY: ((entity: string) => string)[] = [
  (entity) => `Seen in phishing kit config for ${entity}.`,
  (entity) => `${entity} resolved to known C2 range.`,
];
const ABOUT_ENTITY_TAGS: NoteTag[] = ['in_phishing_kit_config', 'resolves_to_c2_range'];

const normalize = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ');

// The tag for a note, or null when the note is not exactly one known sentence.
export function noteTag(notes: string, entity: string): NoteTag | null {
  const text = normalize(notes);
  const known = SENTENCES[text.toLowerCase()];
  if (known) return known;
  const index = ABOUT_ENTITY.findIndex((sentence) => sentence(normalize(entity)) === text);
  return index === -1 ? null : ABOUT_ENTITY_TAGS[index]!;
}
