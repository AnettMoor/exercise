import type {
  CaseList,
  FindingRepository,
  SaveResult,
  SearchCriteria,
  SearchPage,
  StoredFinding,
} from '../../src/application/ports.js';
import type { Finding, TypeCounts } from '../../src/domain/finding.js';

export const sampleFinding = (extra: Partial<Finding> = {}): Finding => ({
  id: '0190a3b4-0000-8000-8000-000000000001',
  sourceId: 'F-10028',
  type: 'domain',
  typeRaw: 'domain',
  entity: 'onyx-quill.test',
  caseIds: ['C-101'],
  sourceLabel: 'chat.example',
  sourceUrl: 'https://chat.example/65984',
  sourceRaw: ' https://chat.example/65984?utm_source=x',
  observedAt: new Date('2026-09-10T11:11:30Z'),
  observedRaw: '2026-09-10T14:11:30+03:00',
  notes: 'Seen in phishing kit config.',
  lang: 'en',
  issues: [],
  duplicateOf: null,
  ingestedAt: new Date('2026-12-22T08:00:00.123Z'),
  ...extra,
});

// Records what the routes ask for and answers with canned data.
export class FakeRepository implements FindingRepository {
  criteria: SearchCriteria | undefined;
  page: SearchPage = { total: 0, items: [], typeCounts: {}, issueCounts: {} };
  typeCounts: TypeCounts = {};
  stored: StoredFinding | null = null;
  related: Finding[] = [];
  sourceIdMatches: Finding[] = [];
  failWith: Error | undefined; // thrown by search, getById and listCases
  // When set, search waits until its signal aborts, as a slow query would, and records the abort.
  hang = false;
  aborted: Promise<void> | undefined;

  async saveImport(): Promise<SaveResult> {
    throw new Error('not used');
  }

  async search(criteria: SearchCriteria, signal?: AbortSignal): Promise<SearchPage> {
    if (this.failWith) throw this.failWith;
    if (this.hang) {
      this.aborted = new Promise((resolve) => signal?.addEventListener('abort', () => resolve(), { once: true }));
      await this.aborted;
      throw signal?.reason;
    }
    this.criteria = criteria;
    return this.page;
  }

  async getById(id: string): Promise<StoredFinding | null> {
    if (this.failWith) throw this.failWith;
    return this.stored?.finding.id === id ? this.stored : null;
  }

  async getCopyGroup(): Promise<StoredFinding[]> {
    return this.stored ? [this.stored] : [];
  }

  async getRelated(): Promise<Finding[]> {
    return this.related;
  }

  async findBySourceId(sourceId: string): Promise<Finding[]> {
    return this.sourceIdMatches.filter((finding) => finding.sourceId.toLowerCase() === sourceId.toLowerCase());
  }

  async countTypes(): Promise<TypeCounts> {
    return this.typeCounts;
  }

  async listCases(): Promise<CaseList> {
    if (this.failWith) throw this.failWith;
    return {
      cases: [{ id: 'C-101', findings: 2, types: { domain: 2 }, firstSeen: new Date('2026-09-01T10:00:00Z'), lastSeen: null }],
      withoutCase: 1,
    };
  }
}
