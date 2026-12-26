// F-10578, f-10578, f10578 and 10578 all name source id F-10578. The search box and finding
// lookups (REST and MCP) accept the same spellings.
const SOURCE_ID = /^(?:f-?)?(\d+)$/i;

// The source id in lowercase (`f-10578`), as it is compared, or null when the text isn't one.
export function parseSourceId(text: string): string | null {
  const digits = SOURCE_ID.exec(text.trim())?.[1];
  return digits === undefined ? null : `f-${digits}`;
}
