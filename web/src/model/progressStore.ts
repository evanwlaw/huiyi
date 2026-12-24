// Where progress is saved, as the app sees it. The app asks only this
// interface, so that step 3B can add the IndexedDB storage (eventStore.ts)
// beside the v1 log (storage.ts) without the pages knowing which is in use.

import type { LearnerEvent } from './learner.ts'
import { appendEvents, loadEvents, saveEvents, STORAGE_KEY } from './storage.ts'

export interface ProgressStore {
  /** The whole log. Raises an Error if it is damaged or cannot be read. */
  load(): Promise<LearnerEvent[]>
  /** New events in; the whole log with them added, once saved. Raises an Error if nothing was saved. */
  append(events: readonly LearnerEvent[]): Promise<LearnerEvent[]>
  /** Deletes all progress. Raises an Error if nothing was deleted. */
  reset(): Promise<void>
  /** What is stored, exactly as it is and unchecked, for a download when it cannot be loaded; null if there is nothing or it cannot be read. */
  raw(): Promise<string | null>
  /** Calls back when another tab changed the progress. Returns a function that stops this. */
  watch(onChange: () => void): () => void
}

/**
 * The v1 log in local storage. Each call reads or writes before it returns,
 * not later: an answer is saved even if the tab closes straight after.
 * `storage` is a function because a browser that blocks storage raises an
 * Error as soon as it is asked for.
 */
export function localStore(storage: () => Storage = () => localStorage): ProgressStore {
  return {
    load: async () => loadEvents(storage()),
    append: async (events) => appendEvents([...events], storage()),
    reset: async () => saveEvents([], storage()),
    raw: async () => {
      try {
        return storage().getItem(STORAGE_KEY)
      } catch {
        return null
      }
    },
    watch(onChange) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === STORAGE_KEY || event.key === null) onChange() // null: all storage was cleared
      }
      window.addEventListener('storage', onStorage)
      return () => window.removeEventListener('storage', onStorage)
    },
  }
}
