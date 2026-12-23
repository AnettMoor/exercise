import type { FindingDetailResponse } from '@findings/types';
import { ApiError, useApi } from '../lib/api';
import { formatTime } from '../lib/format';
import { findingHash } from '../lib/route';
import { IssueList, TypeBadge } from './Badges';
import { Copies } from './Copies';
import { CopyButton } from './CopyButton';
import { InternalLink } from './InternalLink';
import { Source } from './Source';

export function FindingDetail({ id, backTo }: { id: string; backTo: string }) {
  const { data, error, loading, retry } = useApi<FindingDetailResponse>(`/api/findings/${encodeURIComponent(id)}`);
  const current = data?.finding.id === id ? data : undefined;

  return (
    <article className="detail">
      <InternalLink to={backTo}>Back to results</InternalLink>
      {error && (
        <div className="error" role="alert">
          {error instanceof ApiError && error.status === 404
            ? 'This finding does not exist.'
            : error instanceof ApiError && error.status === 400
              ? 'This is not a valid finding link.'
              : `Could not load the finding: ${error.message}`}
          {!(error instanceof ApiError && error.status < 500) && (
            <button type="button" className="small" onClick={retry}>
              Try again
            </button>
          )}
        </div>
      )}
      {!error && (loading || !current) && <p className="muted">Loading...</p>}
      {!error && current && <Detail data={current} />}
    </article>
  );
}

export function Detail({ data }: { data: FindingDetailResponse }) {
  const { finding } = data;
  return (
    <>
      <h2>
        <TypeBadge finding={finding} /> <span className="entity">{finding.entity || '(no entity)'}</span>{' '}
        {finding.entity && <CopyButton value={finding.entity} />}
      </h2>

      <h3>Notes</h3>
      {finding.notes ? <p className="notes">{finding.notes}</p> : <p className="muted">No notes.</p>}

      <dl className="fields">
        <dt>Cases</dt>
        <dd>{finding.caseIds.length ? finding.caseIds.join(', ') : 'none'}</dd>
        <dt>Observed</dt>
        <dd>
          {finding.observedAt ? formatTime(finding.observedAt) : 'unknown'}
          {finding.observedRaw && finding.observedRaw !== finding.observedAt && (
            <span className="muted"> (in the data: {finding.observedRaw})</span>
          )}
        </dd>
        <dt>Source</dt>
        <dd>
          <Source finding={finding} />
        </dd>
        <dt>Type in the data</dt>
        <dd>{finding.typeRaw || '(none)'}</dd>
        <dt>Language</dt>
        <dd>{{ et: 'Estonian', en: 'English', unknown: 'unknown' }[finding.lang]}</dd>
        <dt>Source id</dt>
        <dd>{finding.sourceId || '(none)'}</dd>
        <dt>Record id</dt>
        <dd>
          <code>{finding.id}</code>
        </dd>
        <dt>Imported</dt>
        <dd>{formatTime(finding.ingestedAt)}</dd>
        {finding.duplicateOf && (
          <>
            <dt>Copy of</dt>
            <dd>
              <InternalLink to={findingHash(finding.duplicateOf)}>the original record</InternalLink>
            </dd>
          </>
        )}
      </dl>

      <h3>Data issues</h3>
      <IssueList issues={finding.issues} />

      <h3>Other records with the same content</h3>
      <Copies copies={data.copies} />

      <h3>Other sightings of this entity</h3>
      {data.related.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <ul className="related">
          {data.related.map((f) => (
            <li key={f.id}>
              <InternalLink to={findingHash(f.id)}>{formatTime(f.observedAt) || 'no time'}</InternalLink>{' '}
              <span className="muted">
                {f.caseIds.join(', ') || 'no case'}, {f.sourceLabel ?? 'no source'}
              </span>{' '}
              {f.notes}
            </li>
          ))}
        </ul>
      )}

      <details>
        <summary>Record as imported</summary>
        <pre className="raw">{JSON.stringify(data.raw, null, 2)}</pre>
      </details>
    </>
  );
}
