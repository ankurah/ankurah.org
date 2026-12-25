// The page of the badge job for its tests, with a narrator to talk to.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';

const PAGE = await readFile(new URL('./badge-job.html', import.meta.url), 'utf8');

export const DRAWN = {
  job: 'Badge job job-panel',
  rust: 'Rust structs rust-panel',
  reference: 'Follow IDs ids-panel question question-note',
  ids: 'Follow IDs ids-panel definition definition-note',
};

/** What a screen reader is told of each view that the visitor chooses. */
export const ANNOUNCED = {
  job: 'Badge job. One entity, three components. Outcome, 200 name badges ready for check-in. Assignment, Alice. Deadline, today at 4 PM.',
  rust: 'Rust structs, with what the card shows for each. Outcome has summary, a string. Assignment has assignee, a reference to a person. Deadline has deadline, a 64-bit signed integer.',
  reference: 'Assignment, Alice. One of the job’s three components. The assignee reference leads to Alice’s entity. Choose Look up ID to try the component ID.',
  ids: 'The same call reads both entities. The job’s component ID is the ID of the entity that defines Assignment. Its name is Assignment, just as the person’s name is Alice.',
};

export let narrator; // the embedding page's window
export let sent; // the figure's messages to it
export let focusLeavesFrame; // for another control of the embedding page

let document;
let capturing; // listeners, which linkedom would call last
let loads = 0;

/** The page before its script has run. */
export function openWithoutScript() {
  const parsed = parseHTML(PAGE);
  document = parsed.document;

  return parsed;
}

export async function open({ isAlone = false } = {}) {
  sent = [];
  narrator = Object.assign(new EventTarget(), {
    postMessage(data, targetOrigin) {
      assert.equal(targetOrigin, '*');
      sent.push(data);
    },
  });

  const parsed = openWithoutScript();
  scatter(parsed);
  letFocus(parsed);
  document.getSelection = () => ({ isCollapsed: true });
  letCapture($('figure'));

  const window = new EventTarget();
  window.parent = isAlone ? window : narrator;
  window.postMessage = () => assert.fail('a figure alone has nobody to tell');
  Object.assign(globalThis, { window, document });

  await import(`./badge-job.mjs?load=${loads++}`);
}

/** Gives every element a place of its own, so that any of several can be the one that reaches out furthest. */
function scatter({ Element }) {
  const elements = [...document.querySelectorAll('*')];

  Element.prototype.getBoundingClientRect = function () {
    const index = elements.indexOf(this);
    const top = (index * 41) % 211;
    const left = (index * 37) % 199;

    return { top, bottom: 211 + ((index * 53) % 223), left, right: 199 + ((index * 61) % 227) };
  };
}

/** As a browser does: only some elements take the focus, and one that is hidden loses it. */
function letFocus({ HTMLElement }) {
  let focused = null;
  let isFocusInFrame = true;

  HTMLElement.prototype.focus = function (options) {
    if (!this.matches('button, [tabindex]') || this.closest('[hidden]')) return;
    if (!this.closest('#views')) assert.deepEqual(options, { preventScroll: true });

    focused = this;
  };
  Object.defineProperty(document, 'activeElement', {
    get() {
      if (focused?.closest('[hidden]')) focused = null;

      return focused ?? document.body;
    },
  });
  document.hasFocus = () => isFocusInFrame;
  focusLeavesFrame = () => { isFocusInFrame = false; };
}

function letCapture(element) {
  const listen = element.addEventListener.bind(element);

  capturing = [];
  element.addEventListener = (type, listener, isCapturing) => {
    if (isCapturing) capturing.push({ type, listener });
    else listen(type, listener);
  };
}

export const $ = (selector) => document.querySelector(selector);

export function dispatch(type, target, details = {}) {
  const event = Object.assign(new document.defaultView.Event(type, { bubbles: true, cancelable: true }), details);

  for (const { listener } of capturing.filter((captured) => captured.type === type)) listener({ target });
  target.dispatchEvent(event);

  return event;
}

export const press = (selector) => dispatch('click', $(selector));
export const chooseView = (state) => press(`#views [data-state="${state}"]`);

export function tell(data) {
  window.dispatchEvent(Object.assign(new Event('message'), { data, source: narrator }));
}

export const show = (state, point = null) => tell({ narration: 'show', state, point });
export const release = (restore) => tell({ narration: 'release', restore });
export const messages = () => sent.map(({ narration }) => narration);

export const wordsOf = (element) => element.textContent.replace(/\s+/g, ' ').trim();
export const isShown = (selector) => $(selector).closest('[hidden]') === null;
export const markedParts = () => [...document.querySelectorAll('[data-pointed]')];
export const traced = () => $('#lookups').dataset.traced;

/** The view button with the focus by its name, any other element by its id. */
export function focusedPart() {
  const element = document.activeElement;
  if (element === document.body) return null;

  return element.closest('#views') ? wordsOf(element) : `#${element.id}`;
}

/** What a visitor can see: the pressed button, and in the third panel whether the component ID has been looked up. */
export function drawn() {
  const pressed = [...document.querySelectorAll('#views [aria-pressed="true"]')].map(wordsOf).join();
  const panels = [...$('#drawing').children].filter(({ hidden }) => !hidden).map(({ id }) => id);
  const lookup = ['question', 'definition', 'question-note', 'definition-note']
    .filter((id) => isShown(`#${id}`) && $(`#${id}`).getAttribute('aria-hidden') !== 'true');

  return [pressed, ...panels, ...lookup].join(' ');
}
