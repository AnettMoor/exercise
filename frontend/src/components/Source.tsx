import type { FindingDto } from '@findings/types';
import { ISSUE_TEXT } from '../lib/format';
import { CopyButton } from './CopyButton';

// The source is shown defanged, as text, never as a link. Copying copies the defanged
// form too, so pasting it anywhere doesn't create a live link.
export function Source({ finding }: { finding: FindingDto }) {
  const problem = ['unsafe_source_url', 'invalid_source_url'].find((issue) => finding.issues.includes(issue));
  const shown = finding.sourceUrl ?? finding.sourceRaw;

  if (!shown) return <span className="muted">{ISSUE_TEXT.missing_source_url}</span>;
  return (
    <span className="source">
      {finding.sourceLabel && <span className="source-label">{finding.sourceLabel}</span>}
      <code className="url">{shown}</code>
      <CopyButton value={shown} />
      {problem && <span className="warning-text">{ISSUE_TEXT[problem]}</span>}
    </span>
  );
}
