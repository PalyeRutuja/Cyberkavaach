type SearchParamsLike = {
  get: (name: string) => string | null;
};

export const DECOY_QUERY_KEY = "rk";
export const DECOY_QUERY_VALUE = "c29";

export function isDecoySession(searchParams: SearchParamsLike | null | undefined): boolean {
  return searchParams?.get(DECOY_QUERY_KEY) === DECOY_QUERY_VALUE;
}

export function withDecoyQuery(path: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${DECOY_QUERY_KEY}=${DECOY_QUERY_VALUE}`;
}
