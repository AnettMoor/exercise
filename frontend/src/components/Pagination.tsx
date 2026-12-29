import { lastPage, PAGE_SIZE, previousPage } from '../lib/route';

export function Pagination({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const pages = lastPage(total);
  if (pages === 1) return null;
  return (
    <nav className="pagination" aria-label="Pages">
      <button type="button" disabled={page <= 1} onClick={() => onPage(previousPage(page, total))}>
        Previous
      </button>
      <span>
        Page {Math.min(page, pages)} of {pages}
      </span>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </button>
      {pages * PAGE_SIZE < total && <span className="muted">Narrow the search to see the rest.</span>}
    </nav>
  );
}
