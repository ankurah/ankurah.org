// Marks text by the names the style sheet gives colours to, without changing the page's elements.

/** Whether the browser has the CSS Custom Highlight API. Without it, the words of the article stay unmarked. */
export function canHighlight() {
  return 'highlights' in CSS;
}

/** Marks a range under a name, in place of the one before; null marks nothing. */
export function setHighlight(name, range, priority) {
  if (!canHighlight()) return;

  if (range === null) {
    CSS.highlights.delete(name);
    return;
  }

  const highlight = new Highlight(range);
  highlight.priority = priority;
  CSS.highlights.set(name, highlight);
}
