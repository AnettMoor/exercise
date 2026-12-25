import type { FindingDto, IssueFlag } from '@findings/types';
import { ISSUE_TEXT } from '../lib/format';
import { OpenSourceButton } from './OpenSourceButton';

const SOURCE_PROBLEMS: IssueFlag[] = ['unsafe_source_url', 'invalid_source_url'];

// The source is shown defanged, as text, never as a link. Only a well-formed http(s) source
// gets a button that opens it, after a warning.
export function Source({ finding }: { finding: FindingDto }) {
  const problem = SOURCE_PROBLEMS.find((issue) => finding.issues.includes(issue));
  const shown = finding.sourceUrl ?? finding.sourceRaw;

  if (!shown) return <span className="muted">{ISSUE_TEXT.missing_source_url}</span>;
  return (
    <span className="source">
      {finding.sourceLabel && <span className="source-label">{finding.sourceLabel}</span>}
      <code className="url">{shown}</code>
      {finding.sourceUrl && <OpenSourceButton defangedUrl={finding.sourceUrl} />}
      {problem && <span className="warning-text">{ISSUE_TEXT[problem]}</span>}
    </span>
  );
}
