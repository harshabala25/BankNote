export interface SearchResult {
  sources: { url: string; title: string; content: string }[];
}

export class SearchError extends Error {
  constructor(readonly status: number) {
    super("Search failed");
  }
  /** Missing or rejected key, or no quota left: further searches would fail too */
  get unavailable(): boolean {
    return [0, 401, 429, 432, 433].includes(this.status);
  }
}

/** True for pages of another country's site, e.g. /in/ or /ao-en/, whose prices differ */
function isForeign(url: string): boolean {
  const locale = /^\/([a-z]{2}(?:[-_][a-z]{2})?)(?:\/|$)/i.exec(
    new URL(url).pathname,
  )?.[1];
  return (
    locale !== undefined && !/^(us|en|en[-_]us|us[-_]en)$/i.test(locale)
  );
}

export async function tavilySearch(
  query: string,
  signal: AbortSignal,
): Promise<SearchResult> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) throw new SearchError(0);

  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      query,
      max_results: 8,
      country: "united states",
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new SearchError(response.status);

  const data = (await response.json()) as {
    results?: { url?: string; title?: string; content?: string }[];
  };
  return {
    sources: (data.results ?? []).flatMap(({ url, title, content }) =>
      url?.startsWith("https://") && !isForeign(url)
        ? [{ url, title: title ?? "", content: (content ?? "").slice(0, 1500) }]
        : [],
    ),
  };
}
