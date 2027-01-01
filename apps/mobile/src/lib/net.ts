/** Worst case for one request. A weak signal can leave a request hanging with no error at all. */
const DATA_MS = 30_000;
const PHOTO_MS = 180_000;

/** fetch that always ends. What was not sent stays in the queue and goes up on a later try. */
export const fetchWithLimit: typeof fetch = (input, init) => {
  const limit = new AbortController();
  const outer = init?.signal;
  if (outer?.aborted) limit.abort();
  outer?.addEventListener('abort', () => limit.abort());
  const isPhoto = Boolean(init?.body) && typeof init?.body !== 'string';
  // Not cleared on reply: the headers may arrive and the rest still hang.
  setTimeout(() => limit.abort(), isPhoto ? PHOTO_MS : DATA_MS);
  return fetch(input, { ...init, signal: limit.signal });
};

/** For calls that cannot be cancelled: stop waiting for them. */
export function within<T>(ms: number, work: Promise<T>, late: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(late()), ms)));
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}
