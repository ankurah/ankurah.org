// Explainers: the passages of the script that are not article text. Each is written as a hidden aside after its
// subject, the thing on the page that it explains.

import { openingTag, SpokenMarkupError } from '../markup-error.js';

/**
 * @typedef {{ element: Element, subject: Element, title: string, operatesDemo: boolean, captionOnly?: boolean }} Explainer
 *   `operatesDemo` says that the subject is a demo in an iframe, and that every paragraph names the state it shows.
 */

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const DOCUMENT_POSITION_PRECEDING = 2;

export class MalformedExplainerError extends SpokenMarkupError {
  constructor(element, problem) {
    super(`${openingTag(element)}: ${problem}`, element);
  }
}

export function isExplainer(element) {
  return element.getAttribute('data-narration') === 'explainer';
}

/**
 * Reads what an explainer explains, and how. Its words, and their points, are read paragraph by paragraph.
 *
 * @returns {Explainer}
 */
export function readExplainer(aside) {
  if (!aside.matches('aside[hidden]')) throw new MalformedExplainerError(aside, 'an explainer is an <aside hidden>');

  for (const name of ['data-point', 'data-state']) {
    if (aside.hasAttribute(name)) throw new MalformedExplainerError(aside, `${name} belongs on a paragraph`);
  }

  const title = aside.getAttribute('data-title')?.trim();

  if (!title) throw new MalformedExplainerError(aside, 'it needs a data-title, which a screen reader is told when it begins');

  refuseOtherContent(aside);
  const elementsById = indexById(aside.ownerDocument);
  const subject = subjectOf(aside, elementsById);
  const operatesDemo = subject.localName === 'iframe' && aside.querySelector('[data-state], [data-point]') !== null;
  refuseUnusablePointsAndStates(aside, { subject, operatesDemo, elementsById });

  // A short spoken aside can follow ordinary prose. Keep the sentence jump targets on that prose.
  const captionOnly = aside.hasAttribute('data-caption-only');
  if (captionOnly && operatesDemo) throw new MalformedExplainerError(aside, 'a caption-only aside cannot operate a demo');
  return { element: aside, subject, title, operatesDemo, captionOnly };
}

/** An explainer stands in the section of its subject, so that the visitor hears of both together. */
export function refuseSubjectBefore(sectionHeading, { element, subject }) {
  if (precedes(subject, sectionHeading)) {
    throw new MalformedExplainerError(element, `its subject ${openingTag(subject)} stands in another section`);
  }
}

/**
 * The names of all states and points that an explainer asks its demo for.
 *
 * @param {Pick<Explainer, 'element'>} explainer
 * @returns {{ states: string[], points: string[] }}
 */
export function statesAndPointsOf({ element: aside }) {
  const namesIn = (attribute) => [...aside.querySelectorAll(`[${attribute}]`)].map((element) => element.getAttribute(attribute));

  return { states: namesIn('data-state'), points: namesIn('data-point') };
}

/** The name of the part of the subject to point at during the words of a text node, or null. */
export function pointAround(textNode) {
  // Text in an explainer stands only in a paragraph or in a span that points.
  return textNode.parentElement.getAttribute('data-point');
}

/** An explainer is paragraphs of text, in which spans may point. */
function refuseOtherContent(aside) {
  for (const node of aside.childNodes) {
    if (node.nodeType === TEXT_NODE && node.data.trim()) {
      throw new MalformedExplainerError(aside, `"${node.data.trim()}" stands in no paragraph`);
    }

    if (node.nodeType !== ELEMENT_NODE) continue;
    if (node.localName !== 'p') throw new MalformedExplainerError(node, 'an explainer holds only paragraphs');

    refuseWordless(node);
    refuseOtherThanPointingSpans(node);
    refusePointsInsideWords(node);
  }

  if (aside.children.length === 0) throw new MalformedExplainerError(aside, 'it holds no paragraph');
}

function refuseOtherThanPointingSpans(paragraph) {
  for (const element of paragraph.querySelectorAll('*')) {
    if (!element.matches('span[data-point]')) {
      throw new MalformedExplainerError(element, 'a paragraph of an explainer holds only text and <span data-point>');
    }

    if (element.hasAttribute('data-state')) throw new MalformedExplainerError(element, 'data-state belongs on a paragraph');

    refuseWordless(element);
  }
}

function refuseWordless(element) {
  if (!element.textContent.trim()) throw new MalformedExplainerError(element, 'it has no words');
}

/** A word is spoken at one time, so it has one point. */
function refusePointsInsideWords(paragraph) {
  let before = null;

  for (const text of textNodesOf(paragraph)) {
    const [start] = before?.data.match(/\S+$/) ?? [''];
    const [end] = text.data.match(/^\S+/) ?? [''];

    if (start && end && before.parentElement !== text.parentElement) {
      const span = before.parentElement.contains(text.parentElement) ? text.parentElement : before.parentElement;
      throw new MalformedExplainerError(span, `it starts or ends inside the word "${start}${end}"`);
    }

    before = text;
  }
}

function* textNodesOf(parent) {
  for (const node of parent.childNodes) {
    if (node.nodeType === TEXT_NODE) yield node;
    else yield* textNodesOf(node);
  }
}

function subjectOf(aside, elementsById) {
  const id = aside.getAttribute('data-for');

  if (!id) throw new MalformedExplainerError(aside, 'it needs a data-for with the id of the thing it explains');

  const article = aside.closest('article');
  const subject = elementWithId(id, { elementsById, within: article, askedBy: aside });

  if (!precedes(subject, aside)) throw new MalformedExplainerError(aside, `its subject ${openingTag(subject)} must stand before it`);

  const others = [...article.querySelectorAll('[data-narration="explainer"]')].filter((element) => element !== aside);

  if (others.some((other) => other.getAttribute('data-for') === id)) {
    throw new MalformedExplainerError(aside, `another explainer is for "${id}" too`);
  }

  return subject;
}

/** Checks the names of points and states as far as the page can tell: only a demo knows its own. */
function refuseUnusablePointsAndStates(aside, { subject, operatesDemo, elementsById }) {
  const pointing = [...aside.querySelectorAll('[data-point]')];
  const stating = [...aside.querySelectorAll('[data-state]')];

  for (const [name, elements] of [['data-point', pointing], ['data-state', stating]]) {
    const nameless = elements.find((element) => !element.getAttribute(name).trim());

    if (nameless) throw new MalformedExplainerError(nameless, `its ${name} is empty`);
  }

  if (operatesDemo) {
    const stateless = [...aside.children].find((paragraph) => !stating.includes(paragraph));

    if (stateless) throw new MalformedExplainerError(stateless, 'every paragraph of an explainer that operates a demo needs a data-state');

    return;
  }

  if (stating.length > 0) throw new MalformedExplainerError(stating[0], `only a demo in an iframe has states, not ${openingTag(subject)}`);

  for (const element of pointing) elementWithId(element.getAttribute('data-point'), { elementsById, within: subject, askedBy: element });
}

/** The elements of a page by their ids, which a page may wrongly give twice. */
function indexById(document) {
  const elementsById = new Map();

  for (const element of document.querySelectorAll('[id]')) {
    if (elementsById.has(element.id)) elementsById.get(element.id).push(element);
    else elementsById.set(element.id, [element]);
  }

  return elementsById;
}

function elementWithId(id, { elementsById, within, askedBy }) {
  const elements = elementsById.get(id) ?? [];

  if (elements.length > 1) throw new MalformedExplainerError(askedBy, `the page has more than one element with the id "${id}"`);

  if (elements.length === 0 || !within.contains(elements[0])) {
    throw new MalformedExplainerError(askedBy, `${openingTag(within)} holds no element with the id "${id}"`);
  }

  return elements[0];
}

/** Whether an element ends before another starts. */
function precedes(element, other) {
  // The production HTML parser compares depths instead of document order for
  // elements with different parents. Compare the sibling branches they occupy.
  if (element.contains(other) || other.contains(element)) return false;
  while (!element.parentNode.contains(other)) element = element.parentNode;
  while (other.parentNode !== element.parentNode) other = other.parentNode;
  return other.compareDocumentPosition(element) === DOCUMENT_POSITION_PRECEDING;
}
