// The site's demos that a narration can operate, and what each can show.

import { type Explainer, statesAndPointsOf } from '../../blog/narrator/explainer/markup.js';
import type { Section } from '../../blog/narrator/spoken.js';
import * as badgeJob from '../../blog/entity-component-graphs/badge-job-states.mjs';
import * as stream from '../../src/guides/stream/walk.mjs';
import { NarrationError } from './narration-error.ts';

type Names = ReadonlySet<string> | ReadonlyMap<string, unknown>;

/** The names of a demo's states, and of the parts it can point at. */
export type DemoNames = { states: Names; points: Names };

/** Each demo by the `src` of its iframe, as a post writes it. */
export type Demos = ReadonlyMap<string, DemoNames>;

export const DEMOS: Demos = new Map([
  ['/guides/stream/traversal.html', { states: stream.narrationStates, points: stream.narrationPoints }],
  ['/blog/entity-component-graphs/badge-job.html', { states: badgeJob.narrationStates, points: badgeJob.narrationPoints }],
]);

export class UnknownDemoNameError extends NarrationError {
  override name = 'UnknownDemoNameError';

  constructor(readonly post: string, readonly sectionName: string, problem: string) {
    super(`blog/${post}, section "${sectionName}": ${problem}`);
  }
}

/** Refuses a post with an explainer that asks for what no demo of the site can show. */
export function refuseUnknownDemoNames(post: string, sections: Section[], demos: Demos) {
  for (const { name, blocks } of sections) {
    for (const explainer of new Set(blocks.map((block) => block.explainer))) {
      const problem = explainer?.operatesDemo && problemWith(explainer, demos);

      if (problem) throw new UnknownDemoNameError(post, name, problem);
    }
  }
}

function problemWith(explainer: Explainer, demos: Demos): string | undefined {
  const src = explainer.subject.getAttribute('src') ?? '';
  const demo = demos.get(src);

  if (!demo) return `an explainer operates "${src}", which is not listed in scripts/narration/demos.ts`;

  const { states, points } = statesAndPointsOf(explainer);
  const unknownState = states.find((state) => !demo.states.has(state));
  const unknownPoint = points.find((point) => !demo.points.has(point));

  if (unknownState !== undefined) return `the demo "${src}" has no state "${unknownState}"`;
  if (unknownPoint !== undefined) return `the demo "${src}" has no point "${unknownPoint}"`;
}
