export function getJson(fetchImpl) {
  return async (url, headers = {}) => {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json', ...headers },
      redirect: 'error',
      signal: AbortSignal.timeout(4200),
    });
    if (!response.ok) throw new Error('Provider request failed');
    return response.json();
  };
}

export function endpoint(origin, path, parameters = {}) {
  const url = new URL(path, origin);
  for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, String(value));
  return url;
}

export function cacheRequests() {
  const entries = new Map();
  return (key, ttl, load) => {
    const cached = entries.get(key);
    if (cached && cached.validUntil > Date.now()) return cached.promise;

    const entry = { validUntil: Infinity };
    entry.promise = Promise.resolve().then(load).then(
      (data) => {
        entry.validUntil = Date.now() + ttl;
        return data;
      },
      () => {
        entry.validUntil = Date.now() + 30_000;
        return null;
      },
    );
    entries.set(key, entry);
    return entry.promise;
  };
}
