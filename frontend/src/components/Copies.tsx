import type { CopyDto } from '@findings/types';
import { formatTime } from '../lib/format';
import { findingHash } from '../lib/route';
import { InternalLink } from './InternalLink';

export function Copies({ copies }: { copies: CopyDto[] }) {
  if (copies.length === 0) return <p className="muted">No other records with the same content.</p>;
  return (
    <ul className="copies">
      {copies.map((copy) => (
        <li key={copy.finding.id}>
          <InternalLink to={findingHash(copy.finding.id)}>{copy.finding.sourceId || '(no id)'}</InternalLink>{' '}
          <span className="muted">{formatTime(copy.finding.observedAt)}</span>{' '}
          {copy.exact ? (
            <span className="badge">exact copy</span>
          ) : (
            <span className="badge">near copy, differs in: {copy.differences.join(', ')}</span>
          )}
          {copy.finding.duplicateOf === null && <span className="badge">original</span>}
        </li>
      ))}
    </ul>
  );
}
