// Compile-time checks that the unions in @findings/types match the backend's own lists.
// The shared package is type-only, so it can't import them; adding a value on one side
// without the other fails typecheck here.
import type * as Shared from '@findings/types';
import type { IssueCounts, MatchKind, SearchSort, SearchView } from '../../application/ports.js';
import type { FindingType, Language, Range, TypeCounts } from '../../domain/finding.js';
import type { IssueFlag } from '../../domain/issues.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;

export type Contract = [
  Assert<Equal<FindingType, Shared.FindingType>>,
  Assert<Equal<Language, Shared.Language>>,
  Assert<Equal<MatchKind, Shared.MatchKind>>,
  Assert<Equal<IssueFlag, Shared.IssueFlag>>,
  Assert<Equal<SearchView, Shared.SearchView>>,
  Assert<Equal<SearchSort, Shared.SearchSort>>,
  Assert<Equal<TypeCounts, Shared.TypeCounts>>,
  Assert<Equal<IssueCounts, Shared.IssueCounts>>,
  Assert<Equal<Range, Shared.Range>>,
];
