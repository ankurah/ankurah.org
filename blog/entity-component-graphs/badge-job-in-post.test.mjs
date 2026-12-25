// The badge job and the narrator's own `Demo`, in the page of the post.

import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';

import { Demo } from '../narrator/explainer/demo.js';
import { readSections } from '../narrator/spoken.js';
import { narrationPoints, narrationStates } from './badge-job-states.mjs';
import { chooseView, drawn, DRAWN, markedParts, narrator, open, press } from './badge-job.test-support.mjs';

const POST = await readFile(new URL('./index.html', import.meta.url), 'utf8');
const FRAME = { top: 500, bottom: 1042, left: 20, right: 370 };

/** Messages arrive when `deliver` is called: in a browser, too, the sender goes on before they do. */
async function openInPost() {
  await open();
  const figureWindow = window;
  const { document: post } = parseHTML(POST);
  const frame = post.querySelector('#entity');
  const underway = [];
  const send = (to, source) => (data) => underway.push(() => to.dispatchEvent(Object.assign(new Event('message'), { data, source })));

  frame.contentWindow = figureWindow;
  Object.assign(frame, { clientLeft: 0, clientTop: 0, getBoundingClientRect: () => FRAME });
  figureWindow.postMessage = send(figureWindow, narrator);
  narrator.postMessage = send(narrator, figureWindow);
  Object.assign(globalThis, { window: narrator, ResizeObserver: class { observe() {} } });

  const demo = new Demo(frame, { states: [...narrationStates.keys()], points: [...narrationPoints], mustBeQuiet: () => true });
  const deliver = () => { while (underway.length > 0) underway.shift()(); };
  demo.quiet();
  deliver();

  const blocks = readSections(post.querySelector('article')).flatMap((section) => section.blocks);

  return { demo, deliver, explained: blocks.filter(({ explainer }) => explainer?.subject === frame) };
}

test('the figure shows, marks and places everything that the post\'s explainer points at', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { demo, deliver, explained } = await openInPost();
  assert.ok(explained.length > 0);

  for (const { state, words } of explained) {
    for (const point of new Set(words.map((word) => word.point))) {
      demo.show(state, point);
      deliver();

      assert.equal(drawn(), DRAWN[state]);
      assert.equal(demo.label, narrationStates.get(state).label);
      if (point !== null) {
        assert.ok(markedParts().length > 0, `"${point}" marks something in "${state}"`);
        assert.equal(demo.rects.pointed.top, FRAME.top + Math.min(...markedParts().map((part) => part.getBoundingClientRect().top)));
      }
    }
  }
});

test('a visitor\'s use crosses with what the voice asks for, and the figure comes back to what they made of it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { demo, deliver } = await openInPost();
  const onInput = mock.fn(() => demo.release({ restore: false }));
  demo.addEventListener('input', onInput);
  demo.show('reference', 'call');
  deliver();

  demo.show('job', 'pair');
  press('#lookup');
  assert.equal(drawn(), DRAWN.ids);
  chooseView('rust');
  assert.equal(onInput.mock.callCount(), 0);
  deliver();
  assert.equal(onInput.mock.callCount(), 1);
  assert.equal(drawn(), DRAWN.rust);

  demo.show('job', 'pair');
  deliver();
  assert.equal(drawn(), DRAWN.job);
  assert.ok(markedParts().length > 0);
  demo.release({ restore: true });
  deliver();
  assert.equal(drawn(), DRAWN.rust);
  assert.equal(markedParts().length, 0);
});
