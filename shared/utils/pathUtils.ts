const IGNORED_QUERY_KEYS = new Set([
  "g",
  "k",
  "n",
  "name",
  "fbclid",
  "gclid",
  "yclid",
  "_openstat",
  "ttclid",
]);

export function cleanQueryString(search: string): string {
  if (!search) return "";
  const s = search.startsWith("?") ? search.slice(1) : search;
  if (!s) return "";

  const searchParams = new URLSearchParams(s);
  const filteredParams: [string, string][] = [];

  searchParams.forEach((value, key) => {
    const lowerKey = key.toLowerCase();
    if (
      !IGNORED_QUERY_KEYS.has(lowerKey) &&
      !lowerKey.startsWith("utm_") &&
      value.trim() !== ""
    ) {
      filteredParams.push([key, value.trim()]);
    }
  });

  if (filteredParams.length === 0) return "";

  filteredParams.sort((a, b) => {
    if (a[0] === b[0]) return a[1].localeCompare(b[1]);
    return a[0].localeCompare(b[0]);
  });

  const cleanSearchParams = new URLSearchParams();
  for (const [k, v] of filteredParams) {
    cleanSearchParams.append(k, v);
  }

  return cleanSearchParams.toString();
}

export function safeDecodeURI(str: string): string {
  if (!str) return "";
  let curr = str;
  for (let i = 0; i < 3; i++) {
    try {
      const decoded = decodeURI(curr);
      if (decoded === curr) break;
      curr = decoded;
    } catch {
      break;
    }
  }
  return curr;
}

export function cleanPagePath(
  pathname: string,
  search?: string,
  hash?: string,
): string {
  let p = safeDecodeURI((pathname || "").trim());
  if (!p) p = "/";
  if (!p.startsWith("/")) p = "/" + p;
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);

  const cleanQuery = search ? cleanQueryString(search) : "";
  const queryPart = cleanQuery ? `?${cleanQuery}` : "";
  const hashPart = hash && hash !== "#" ? hash : "";

  return `${p}${queryPart}${hashPart}`;
}
