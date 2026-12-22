import type { Range } from '@findings/types';
import { segments } from '../lib/highlight';

// Text from the data is only ever rendered as text; marks are separate elements.
export function Highlight({ text, ranges }: { text: string; ranges: readonly Range[] }) {
  return (
    <>
      {segments(text, ranges).map((part, i) => (part.marked ? <mark key={i}>{part.text}</mark> : part.text))}
    </>
  );
}
