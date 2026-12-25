import { useState } from 'react';
import type { FindingDetailResponse, SearchHitDto } from '@findings/types';
import { findingPath, useApi } from '../lib/api';
import { formatCases, formatTime, MATCH_TEXT, NO_ENTITY } from '../lib/format';
import { findingHash } from '../lib/route';
import { IssueBadge, TypeBadge } from './Badges';
import { Copies } from './Copies';
import { ErrorBox } from './ErrorBox';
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
          {finding.entity ? <Highlight text={finding.entity} ranges={highlights.entity} /> : <span className="muted">{NO_ENTITY}</span>}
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
        <span>{formatCases(finding.caseIds)}</span>
        {finding.sourceLabel && <span>{finding.sourceLabel}</span>}
        <span>{formatTime(finding.observedAt)}</span>
        <span>{finding.sourceId}</span>
        {hit.matchedBy.length > 0 && <span className="muted">matched: {hit.matchedBy.map((m) => MATCH_TEXT[m]).join(', ')}</span>}
      </div>
      {open && <GroupRecords id={finding.id} />}
    </li>
  );
}

function GroupRecords({ id }: { id: string }) {
  const { data, error, loading, retry } = useApi<FindingDetailResponse>(findingPath(id));
  if (error) return <ErrorBox onRetry={retry}>Could not load the records: {error.message}</ErrorBox>;
  if (loading || !data) return <p className="muted">Loading records...</p>;
  return (
    <div className="group">
      <Copies copies={data.copies} />
    </div>
  );
}
