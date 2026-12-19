/** One in-flight request per resource; failures are retryable. No UI dependency. */
export function createLazyResource<T>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined
  return {
    load(): Promise<T> {
      if (!pending) {
        const request = Promise.resolve().then(load)
        pending = request
        void request.catch(() => { if (pending === request) pending = undefined })
      }
      return pending
    },
  }
}
