import { useState } from 'react';
import { FindingDetail } from './components/FindingDetail';
import { InternalLink } from './components/InternalLink';
import { SearchPage } from './components/SearchPage';
import { useHash } from './lib/navigation';
import { parseHash, searchHash } from './lib/route';

export function App() {
  const hash = useHash();
  const route = parseHash(hash);
  // Where "Back to results" goes: the last search, or a new one when a finding link was opened directly.
  // Written from the parsed search, not copied from the hash, so a hand-typed `#?q=x` or `#evil`
  // still gives an app route.
  const [lastSearch, setLastSearch] = useState('#/');
  if (route.name === 'search') {
    const current = searchHash(route.search);
    if (current !== lastSearch) setLastSearch(current);
  }

  return (
    <main>
      <header className="top">
        <h1>
          <InternalLink to="#/">Findings</InternalLink>
        </h1>
      </header>
      {route.name === 'search' ? <SearchPage state={route.search} /> : <FindingDetail id={route.id} backTo={lastSearch} />}
    </main>
  );
}
