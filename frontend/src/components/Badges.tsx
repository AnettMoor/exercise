import type { FindingDto } from '@findings/types';
import { DATA_TERMS, ISSUE_TEXT, TYPE_LABELS, WARNING_ISSUES } from '../lib/format';

export function TypeBadge({ finding }: { finding: FindingDto }) {
  const term = DATA_TERMS[finding.type];
  return (
    <span className={`badge type-${finding.type}`} title={`In the data: ${finding.typeRaw || '(none)'}`}>
      {TYPE_LABELS[finding.type]}
      {term && <span className="muted"> ({term})</span>}
    </span>
  );
}

export function IssueBadge({ issues }: { issues: string[] }) {
  if (issues.length === 0) return null;
  const warning = issues.some((issue) => WARNING_ISSUES.has(issue));
  return (
    <span className={`badge ${warning ? 'warning' : 'issue'}`} title={issues.map((i) => ISSUE_TEXT[i] ?? i).join('\n')}>
      {issues.length === 1 ? '1 data issue' : `${issues.length} data issues`}
    </span>
  );
}

export function IssueList({ issues }: { issues: string[] }) {
  if (issues.length === 0) return <p className="muted">No data issues.</p>;
  return (
    <ul className="issues">
      {issues.map((issue) => (
        <li key={issue} className={WARNING_ISSUES.has(issue) ? 'warning' : undefined}>
          {ISSUE_TEXT[issue] ?? issue} <code>{issue}</code>
        </li>
      ))}
    </ul>
  );
}
