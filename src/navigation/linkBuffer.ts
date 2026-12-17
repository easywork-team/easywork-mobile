/**
 * Holds a warm link (or an opened notification) only while navigation is
 * starting, including session restoration, and hands it over once subscribed.
 */
export function createLinkBuffer<T = string>() {
  let listener: ((item: T) => void) | undefined;
  const pending: T[] = [];
  const flush = (next: (item: T) => void) => {
    while (listener === next && pending.length) {
      next(pending.shift()!);
    }
  };
  return {
    receive(item: T) {
      pending.push(item);
      if (listener) flush(listener);
    },
    subscribe(next: (item: T) => void) {
      listener = next;
      Promise.resolve().then(() => {
        flush(next);
      });
      return () => { if (listener === next) listener = undefined; };
    },
  };
}
