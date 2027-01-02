// What scrolls on the screen showing now (P2.23). With a bottom bar that is the
// part between the title and the bar (see Shell), otherwise the page itself.
// Code that reads or sets the scroll position asks here, never `window`.
export function pageScroller(): Element {
  return document.querySelector('.shell-scroll') ?? document.scrollingElement ?? document.documentElement
}
