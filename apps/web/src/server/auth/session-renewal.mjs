/**
 * Runs one renewal per key at a time. A refresh token works once, so requests that arrive together
 * share the first answer. It is kept for a few seconds for a request that had already read the old
 * session. A refusal or an error is never kept.
 */
export function shareRenewal(renewals, keepMs = 10_000) {
  return (key, renew) => {
    const running = renewals.get(key);
    if (running) return running;

    const forget = () => {
      if (renewals.get(key) === renewal) renewals.delete(key);
    };
    const renewal = Promise.resolve()
      .then(renew)
      .then(
        (result) => {
          if (result) setTimeout(forget, keepMs).unref?.();
          else forget();
          return result;
        },
        (error) => {
          forget();
          throw error;
        },
      );
    renewals.set(key, renewal);
    return renewal;
  };
}

/** Reads each session once while a page is drawn. Clear the map to read again. */
export function rememberSession(sessions, handle, read) {
  const known = sessions.get(handle);
  if (known) return known;
  const session = read();
  sessions.set(handle, session);
  return session;
}
