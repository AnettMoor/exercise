import { useState } from 'react';
import type { FindingDetailResponse, SearchHitDto } from '@findings/types';
import { useApi } from '../lib/api';
import { formatTime, MATCH_TEXT } from '../lib/format';
import { findingHash } from '../lib/route';
import { IssueBadge, TypeBadge } from './Badges';
import { Copies } from './Copies';
import { Highlight } from './Highlight';
import { InternalLink } from './InternalLink';

export function ResultItem({ hit }: { hit: SearchHitDto }) {
  const { finding, highlights } = hit;
  const [open, setOpen] = useState(false);

  return (
    <li className="result">
      <div className="result-head">
        <TypeBadge finding={finding} />
        <InternalLink to={findingHash(finding.id)} className="entity">
          {finding.entity ? <Highlight text={finding.entity} ranges={highlights.entity} /> : <span className="muted">(no entity)</span>}
        </InternalLink>
        <IssueBadge issues={finding.issues} />
        {hit.groupSize > 1 && (
          <button type="button" className="small" aria-expanded={open} onClick={() => setOpen(!open)}>
            {hit.groupSize} records
          </button>
        )}
      </div>
      {finding.notes && (
        <p className="notes">
          <Highlight text={finding.notes} ranges={highlights.notes} />
        </p>
      )}
      <div className="meta">
        <span>{finding.caseIds.length ? finding.caseIds.join(', ') : 'no case'}</span>
        {finding.sourceLabel && <span>{finding.sourceLabel}</span>}
        <span>{finding.observedAt ? formatTime(finding.observedAt) : 'no time'}</span>
        <span>{finding.sourceId}</span>
        {hit.matchedBy.length > 0 && <span className="muted">matched: {hit.matchedBy.map((m) => MATCH_TEXT[m]).join(', ')}</span>}
      </div>
      {open && <GroupRecords id={finding.id} />}
    </li>
  );
}

function GroupRecords({ id }: { id: string }) {
  const { data, error, loading } = useApi<FindingDetailResponse>(`/api/findings/${encodeURIComponent(id)}`);
  if (error) return <p className="error">Could not load the records: {error.message}</p>;
  if (loading || !data) return <p className="muted">Loading records...</p>;
  return (
    <div className="group">
      <Copies copies={data.copies} />
    </div>
  );
}
