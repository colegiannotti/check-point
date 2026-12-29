// Hands a file to the person to keep: the share sheet on a phone ("Save to
// Files"), a download on a computer.
//
// Why not a download everywhere: in an iPhone home-screen app a download opens
// a preview with no way back, so the app has to be force-quit (WebKit bugs
// 290847 and 236943). A phone that can't share files still downloads, because
// a stuck screen is better than no backup.

/** 'cancelled' = I closed the share sheet. A download can't tell, so it counts as saved. */
export async function saveFile(text: string, name: string): Promise<'saved' | 'cancelled'> {
  const file = new File([text], name, { type: 'application/json' })
  const phone = window.matchMedia('(pointer: coarse)').matches
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'saved'
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled'
      throw error
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // The browser reads the file after the click, so it can't be dropped right away.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'saved'
}
