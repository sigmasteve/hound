// Today's tiles say it in a line (Steve, Dec 2026, Today cleaner): the
// Challenges tile's pinned standing, short. "You're 3rd with 946 points,
// 96 behind Rica" in Punt, Pass & Kick reads "3rd in Punt, Pass & Kick ·
// 96 behind"; a headline with no place in it is kept as it was.
export function shortStanding(name: string, headline: string): string[] {
  const place = headline.match(/\b(\d+(?:st|nd|rd|th))\b/i)?.[1];
  if (!place) return headline.includes(name) ? [`📌 ${headline}`] : [`📌 ${name}`, headline];
  const behind = headline.match(/([\d,]+(?:\.\d+)?)\s+(?:points?\s+|steps?\s+|Move points\s+)?behind/i)?.[1];
  const ahead = headline.match(/([\d,]+(?:\.\d+)?)\s+(?:points?\s+|steps?\s+|Move points\s+)?ahead/i)?.[1];
  const gap = behind ? ` · ${behind} behind` : ahead ? ` · ${ahead} ahead` : '';
  return [`📌 ${place} in ${name}${gap}`];
}
