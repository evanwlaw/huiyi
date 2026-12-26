/**
 * Whether progress is saved in the browser's database. Set to false to undo
 * the move: each learner's progress is written back to the v1 log the next
 * time they open the app, unless it holds something the log cannot, such as a
 * skipped word; then it stays where it is. `VITE_STORAGE=old` does the same
 * for one build, for testing.
 */
export const USE_NEW_STORAGE = import.meta.env.VITE_STORAGE !== 'old'
