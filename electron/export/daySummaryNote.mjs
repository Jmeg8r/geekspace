// WHAT: what a day's summary could not cover, said plainly; null when it covered everything.
// Used by the Day record page and by its export, so both say the same.
export function summaryNote({ unsourced, leftOut, truncated }) {
  const parts = [];
  if (leftOut) parts.push(`${leftOut} of the day's items didn't fit within the cap and aren't in it`);
  if (truncated) parts.push(`${truncated} long item(s) were only partly read`);
  if (unsourced) parts.push(`${unsourced} line(s) Claude couldn't tie to the record were left out`);
  return parts.length ? `This summary is partial: ${parts.join("; ")}.` : null;
}
