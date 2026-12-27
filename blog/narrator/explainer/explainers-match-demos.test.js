// Checks the site's own posts: a demo that lacks a name its explainer uses is not operated at all.

import { expect, test } from 'bun:test';

import { narratedPosts } from '../narrated-posts.test-support.js';
import { readSections } from '../spoken.js';
import { DEMOS } from './demos.test-support.js';
import { statesAndPointsOf } from './markup.js';

const NOTHING_KNOWN = { states: new Set(), points: new Set() };

const playablePosts = narratedPosts.filter(({ player }) => player !== null);

/** What the explainers of a post ask of demos. */
function requestsIn({ player }) {
  const blocks = readSections(player.closest('article')).flatMap((section) => section.blocks);
  const operating = new Set(blocks.map(({ explainer }) => explainer).filter((explainer) => explainer?.operatesDemo));

  return [...operating].map((explainer) => ({ src: explainer.subject.getAttribute('src'), ...statesAndPointsOf(explainer) }));
}

test.each(playablePosts)('blog/$name asks each demo only for states and points that it has', (post) => {
  const unknown = requestsIn(post).flatMap(({ src, states, points }) => {
    const demo = DEMOS.get(src) ?? NOTHING_KNOWN;

    return [
      ...states.filter((state) => !demo.states.has(state)).map((state) => `${src} has no state "${state}"`),
      ...points.filter((point) => !demo.points.has(point)).map((point) => `${src} has no point "${point}"`),
    ];
  });

  expect(unknown).toEqual([]);
});

test('the listed demos are those that posts operate', () => {
  const operated = playablePosts.flatMap(requestsIn).map(({ src }) => src);

  expect(new Set(DEMOS.keys())).toEqual(new Set(operated));
});
