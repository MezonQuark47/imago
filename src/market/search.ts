const begins = (text: string, word: string) => (text.startsWith(word) ? 3 : text.includes(` ${word}`) ? 2 : 0);

/** A name counts most, also from its middle. Of everything else only the beginnings of words count. */
export function score(wanted: string[], name: string, others: (string | undefined)[] = []): number {
  let sum = 0.1;
  for (const word of wanted) {
    const own = begins(name.toLowerCase(), word) || (name.toLowerCase().includes(word) ? 1 : 0);
    const best = Math.max(own * 4, ...others.map((text) => begins(text?.toLowerCase() ?? "", word)));
    if (best === 0) return 0;
    sum += best;
  }
  return sum;
}

export function best<T>(all: Iterable<T>, rate: (one: T) => number, most: number): T[] {
  return [...all].map((one) => ({ one, rate: rate(one) })).filter(({ rate }) => rate > 0).sort((a, b) => b.rate - a.rate).slice(0, most).map(({ one }) => one);
}
