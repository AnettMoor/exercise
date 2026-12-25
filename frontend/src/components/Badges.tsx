import type { FindingDto, IssueFlag } from '@findings/types';
import { ISSUE_TEXT, TYPE_LABELS, WARNING_ISSUES } from '../lib/format';

export function TypeBadge({ finding }: { finding: FindingDto }) {
  return (
    <span className={`badge type-${finding.type}`} title={`In the data: ${finding.typeRaw || '(none)'}`}>
      {TYPE_LABELS[finding.type]}
    </span>
  );
}

export function IssueBadge({ issues }: { issues: IssueFlag[] }) {
  if (issues.length === 0) return null;
  const warning = issues.some((issue) => WARNING_ISSUES.has(issue));
  return (
    <span className={`badge ${warning ? 'warning' : 'issue'}`} title={issues.map((i) => ISSUE_TEXT[i]).join('\n')}>
      {issues.length === 1 ? '1 data issue' : `${issues.length} data issues`}
    </span>
  );
}

export function IssueList({ issues }: { issues: IssueFlag[] }) {
  if (issues.length === 0) return <p className="muted">No data issues.</p>;
  return (
    <ul className="issues">
      {issues.map((issue) => (
        <li key={issue} className={WARNING_ISSUES.has(issue) ? 'warning' : undefined}>
          {ISSUE_TEXT[issue]} <code>{issue}</code>
        </li>
      ))}
    </ul>
  );
}
