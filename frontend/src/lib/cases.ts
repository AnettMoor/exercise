import type { CasesResponse } from '@findings/types';

export interface CaseOption {
  value: string; // '' for all cases, 'none' for findings without a case, otherwise the case id
  label: string;
  count?: number;
}

// C-104, c-104, c104 and "c 104" all compare as c104.
const key = (text: string) => text.toLowerCase().replace(/[\s-]/g, '');

export function caseOptions(cases: CasesResponse | undefined): CaseOption[] {
  const options: CaseOption[] = [{ value: '', label: 'All cases' }];
  if (cases) {
    options.push({ value: 'none', label: 'No case', count: cases.withoutCase });
    for (const c of cases.cases) options.push({ value: c.id, label: c.id, count: c.findings });
  }
  return options;
}

export function filterCaseOptions(options: CaseOption[], text: string): CaseOption[] {
  const typed = key(text);
  return typed ? options.filter((o) => key(o.label).includes(typed)) : options;
}

// What Enter picks: the option whose label is what was typed, in any spelling.
export function exactCaseOption(options: CaseOption[], text: string): CaseOption | undefined {
  const typed = key(text);
  return typed ? options.find((o) => key(o.label) === typed) : options[0];
}
