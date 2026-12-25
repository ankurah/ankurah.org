// What is wrong in a post's markup, told by quoting the element.

/** The page's markup leaves open what is spoken, or how its sections are named. */
export class SpokenMarkupError extends Error {
  constructor(message, element) {
    super(message);
    this.name = new.target.name;
    this.element = element;
  }
}

export function openingTag(element) {
  return element.cloneNode(false).outerHTML.replace(/<\/[^>]*>$/, '');
}
