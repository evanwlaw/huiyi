// Saving a file from the page.

const KEEP_MS = 60_000

/** Text and a file name in; the browser downloads it as that file. */
export function downloadText(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Let the browser start reading the download before releasing its copy.
  window.setTimeout(() => URL.revokeObjectURL(url), KEEP_MS)
}
