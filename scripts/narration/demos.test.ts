import { expect, test } from 'bun:test';
import { join } from 'node:path';

import { parseHTML } from 'linkedom';

import { type Demos, UnknownDemoNameError } from './demos.ts';
import { readNarratedPost, readPostSections } from './post.ts';

const SITE_DIR = join(import.meta.dir, '../..');

const DEMOS: Demos = new Map([['/demo.html', { states: new Map([['one', { step: 1 }], ['two', { step: 2 }]]), points: new Set(['node-a']) }]]);

function postExplaining(src: string, paragraphs: string) {
  const { document } = parseHTML(`<article><h2 id="shapes">Shapes</h2><iframe id="demo" src="${src}"></iframe>
    <aside hidden data-narration="explainer" data-for="demo" data-title="Explaining the demo">${paragraphs}</aside></article>`);

  return { name: 'post', article: document.querySelector('article')! };
}

function read(paragraphs: string, src = '/demo.html') {
  return readPostSections(postExplaining(src, paragraphs), DEMOS);
}

test('an explainer may use every state and point of a listed demo', () => {
  expect(read('<p data-state="one" data-point="node-a">One</p><p data-state="two">Two</p>')[0].blocks).toHaveLength(3);
});

test('an explainer that only speaks about a demo needs none that is listed', () => {
  expect(() => read('<p>Try it.</p>', '/other.html')).not.toThrow();
});

test.each([
  ['a demo that is not listed', '<p data-state="one">One</p>', '/other.html', 'an explainer operates "/other.html", which is not listed in scripts/narration/demos.ts'],
  ['a state the demo lacks', '<p data-state="one">One</p><p data-state="three">Three</p>', '/demo.html', 'the demo "/demo.html" has no state "three"'],
  ['a point the demo lacks', '<p data-state="one">One <span data-point="node-b">B</span></p>', '/demo.html', 'the demo "/demo.html" has no point "node-b"'],
  ['a point the demo lacks, though a span takes over all its words', '<p data-state="one" data-point="node-b"><span data-point="node-a">One</span></p>', '/demo.html', 'the demo "/demo.html" has no point "node-b"'],
])('%s is refused, naming the post and the section', (_, paragraphs, src, problem) => {
  expect(() => read(paragraphs, src)).toThrow(UnknownDemoNameError);
  expect(() => read(paragraphs, src)).toThrow(`blog/post, section "shapes": ${problem}`);
});

test.each([
  ['ankurah-streams', '/guides/stream/traversal.html'],
  ['entity-component-graphs', '/blog/entity-component-graphs/badge-job.html'],
])('the site lists the demo in %s under the address and with the names that the post uses', (name, address) => {
  const post = readNarratedPost(SITE_DIR, name)!;
  const explained = readPostSections(post).flatMap(({ blocks }) => blocks.filter(({ explainer }) => explainer?.operatesDemo));

  expect(new Set(explained.map(({ explainer }) => explainer!.subject.getAttribute('src')))).toEqual(new Set([address]));

  explained[0].explainer!.subject.setAttribute('src', '/moved.html');
  expect(() => readPostSections(post)).toThrow('an explainer operates "/moved.html"');
});
