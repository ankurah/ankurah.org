import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildNarrations,
  MissingTakeError,
  PostBuiltIntoItselfError,
  StaleTakeError,
  StrayTakeError,
} from './build.ts';
import { MissingPlayerError, UnreadablePostError } from './post.ts';
import { FRAME_MS, silence } from './takes/silent-mp3.ts';
import { CollidingSectionNamesError, SectionFileNameError, writeTake } from './takes/take.ts';

const PLAYER = '<figure data-narration="player"><audio src="narration.mp3"></audio></figure>';
const OPENING = '<h1>Release 0.10 today</h1>';

let siteDir: string;
let outDir: string;
let takesFolder: string;
let servedPost: string;

function writePage(post: string, article: string) {
  writeFileSync(join(siteDir, 'blog', post, 'index.html'), `<!doctype html><html><body><article>${article}</article></body></html>`);
}

function linkIn(folder: string, name: string, target: string) {
  const link = join(folder, name);
  symlinkSync(target, link);

  return link;
}

beforeEach(() => {
  siteDir = mkdtempSync(join(tmpdir(), 'site-'));
  outDir = mkdtempSync(join(tmpdir(), 'out-'));
  takesFolder = join(siteDir, 'blog/post/narration');
  servedPost = join(outDir, 'blog/post');

  for (const folder of ['scripts/narration', 'blog/narrator', 'blog/post', 'blog/silent-post']) {
    mkdirSync(join(siteDir, folder), { recursive: true });
  }

  writeFileSync(join(siteDir, 'scripts/narration/pronunciations.json'), '{ "0.10": "oh point ten" }');

  writePage('silent-post', '<div>Text the walker would refuse</div>');
  writePage('post', `${OPENING}${PLAYER}<h2 id="why">Why now</h2>`);
  writeTake(takesFolder, 'opening', { text: 'Release oh point ten today', tokenTimes: [[0, 10], [10, 20], [20, 30], [30, 40], [45, 60]], mp3Bytes: silence(4) });
  writeTake(takesFolder, 'why', { text: 'Why now', tokenTimes: [[5, 20], [20, 30]], mp3Bytes: silence(2) });
});

afterEach(() => {
  rmSync(siteDir, { recursive: true });
  rmSync(outDir, { recursive: true });
});

describe('a narrated post', () => {
  test('gets its takes joined, and the time of every word of its page in the joined narration', () => {
    buildNarrations(siteDir, outDir);

    const { duration_ms, sections } = JSON.parse(readFileSync(join(servedPost, 'narration.json'), 'utf8'));
    const whyStart = 4 * FRAME_MS;

    expect(readFileSync(join(servedPost, 'narration.mp3'))).toEqual(silence(6));
    expect(duration_ms).toBe(Math.round(6 * FRAME_MS));
    expect(sections).toEqual([
      { name: 'opening', blocks: [{ text: 'Release 0.10 today', words: [[0, 10], [10, 40], [45, 60]] }] },
      {
        name: 'why',
        blocks: [{ text: 'Why now', words: [[Math.round(whyStart + 5), Math.round(whyStart + 20)], [Math.round(whyStart + 20), Math.round(whyStart + 30)]] }],
      },
    ]);
  });

  test('has its sound also under a name that changes with the sound, which its timing gives', () => {
    const soundFile = () => JSON.parse(readFileSync(join(servedPost, 'narration.json'), 'utf8')).sound;

    buildNarrations(siteDir, outDir);
    const first = soundFile();

    expect(first).toMatch(/^narration\.[0-9a-f]{12}\.mp3$/);
    expect(readFileSync(join(servedPost, first))).toEqual(silence(6));

    writeTake(takesFolder, 'why', { text: 'Why now', tokenTimes: [[5, 20], [20, 30]], mp3Bytes: silence(3) });
    buildNarrations(siteDir, outDir);

    expect(soundFile()).not.toBe(first);
    expect(readdirSync(servedPost).sort()).toEqual([soundFile(), 'narration.json', 'narration.mp3'].sort());
  });

  test('is the article its player stands in, not one before it', () => {
    const page = join(siteDir, 'blog/post/index.html');
    writeFileSync(page, readFileSync(page, 'utf8').replace('<article>', '<article><p>A teaser</p></article><article>'));
    buildNarrations(siteDir, outDir);

    const { sections } = JSON.parse(readFileSync(join(servedPost, 'narration.json'), 'utf8'));
    expect(sections[0].blocks[0].text).toBe('Release 0.10 today');
  });

  test('has its copied takes removed, and its other files left alone', () => {
    mkdirSync(join(servedPost, 'narration'), { recursive: true });
    writeFileSync(join(servedPost, 'narration-notes.html'), '');
    buildNarrations(siteDir, outDir);

    expect(existsSync(join(servedPost, 'narration'))).toBe(false);
    expect(existsSync(join(servedPost, 'narration-notes.html'))).toBe(true);
  });
});

test('a post with neither takes nor a player gets no narration, and its text is not judged', () => {
  buildNarrations(siteDir, outDir);

  expect(readdirSync(join(outDir, 'blog'))).toEqual(['post']);
});

describe('the build fails for', () => {
  test('a missing take, naming post, section and the command that records it', () => {
    rmSync(join(takesFolder, 'why.mp3'));

    expect(() => buildNarrations(siteDir, outDir)).toThrow(MissingTakeError);
    expect(() => buildNarrations(siteDir, outDir)).toThrow(/blog\/post, section "why".*narrate\.ts blog\/post/);
  });

  test('a page with a player and no takes', () => {
    rmSync(takesFolder, { recursive: true });

    expect(() => buildNarrations(siteDir, outDir)).toThrow(MissingTakeError);
  });

  test('takes of a post whose page has no player', () => {
    writePage('post', `${OPENING}<h2 id="why">Why now</h2>`);

    expect(() => buildNarrations(siteDir, outDir)).toThrow(MissingPlayerError);
  });

  test('takes without a page', () => {
    rmSync(join(siteDir, 'blog/post/index.html'));

    expect(() => buildNarrations(siteDir, outDir)).toThrow(new UnreadablePostError('post', 'it has no index.html'));
  });

  test('a take of an earlier text', () => {
    writePage('post', `${OPENING}${PLAYER}<h2 id="why">Why today</h2>`);

    expect(() => buildNarrations(siteDir, outDir)).toThrow(StaleTakeError);
    expect(() => buildNarrations(siteDir, outDir)).toThrow('section "why"');
  });

  test('a take of a section the post does not have', () => {
    writePage('post', `${OPENING}${PLAYER}`);

    expect(() => buildNarrations(siteDir, outDir)).toThrow(StrayTakeError);
  });

  test.each([
    ['that can name no files', '<h2 id="a/b">Why now</h2>', SectionFileNameError],
    ['that collide', '<h2 id="why">Why now</h2><h2 id="Why">Why now</h2>', CollidingSectionNamesError],
  ])('section names %s, also when stale takes are skipped', (_, laterSections, refusal) => {
    writePage('post', `${OPENING}${PLAYER}${laterSections}`);

    expect(() => buildNarrations(siteDir, outDir, { skipStale: true })).toThrow(refusal);
  });

  test('a page the walker refuses, naming the post', () => {
    writePage('post', `${PLAYER}<div>stray</div>`);

    expect(() => buildNarrations(siteDir, outDir)).toThrow(UnreadablePostError);
    expect(() => buildNarrations(siteDir, outDir)).toThrow('blog/post: "stray" in <div>');
  });

  test('an explainer that operates something other than a demo of the site', () => {
    writePage('post', `${PLAYER}<iframe id="demo" src="/no-such-demo.html"></iframe>
      <aside hidden data-narration="explainer" data-for="demo" data-title="T"><p data-state="one">One</p></aside>`);

    expect(() => buildNarrations(siteDir, outDir)).toThrow('blog/post, section "opening": an explainer operates "/no-such-demo.html"');
  });

  test('an article with a player and nothing to read aloud', () => {
    writePage('post', `${PLAYER}<pre>code</pre>`);

    expect(() => buildNarrations(siteDir, outDir)).toThrow(new UnreadablePostError('post', 'its article has nothing to read aloud'));
  });

  test.each([
    ['is the site folder', () => siteDir],
    ['is a link to the site folder', () => linkIn(outDir, 'site', siteDir)],
    ['has a blog folder that is a link to the site’s', () => { linkIn(outDir, 'blog', join(siteDir, 'blog')); return outDir; }],
    ['has a link to the post in a blog folder of its own', () => {
      mkdirSync(join(outDir, 'blog'));
      linkIn(join(outDir, 'blog'), 'post', join(siteDir, 'blog/post'));
      return outDir;
    }],
  ])('an output folder that %s, before anything is removed', (_, outputFolder) => {
    const output = outputFolder();

    expect(() => buildNarrations(siteDir, output)).toThrow(PostBuiltIntoItselfError);
    expect(() => buildNarrations(siteDir, output)).toThrow(/^blog\/post: /);
    expect(readdirSync(takesFolder).sort()).toEqual(['opening.json', 'opening.mp3', 'why.json', 'why.mp3']);
  });
});

test('a folder of the site beside its blog can be the output folder, again and again', () => {
  buildNarrations(siteDir, join(siteDir, 'book'));
  buildNarrations(siteDir, join(siteDir, 'book'));

  expect(existsSync(join(siteDir, 'book/blog/post/narration.mp3'))).toBe(true);
});

describe('the take of a section with an explainer', () => {
  const page = `${PLAYER}<h2 id="demo">Demo</h2><iframe id="figure"></iframe><pre id="code"><b id="part">x</b></pre>
    <aside hidden data-narration="explainer" data-for="code" data-title="Explaining it"><p data-point="code">All of it.</p></aside>`;

  beforeEach(() => {
    rmSync(takesFolder, { recursive: true });
    writeTake(takesFolder, 'demo', { text: 'Demo\n\nAll of it.', tokenTimes: [[0, 10], [10, 20], [20, 30], [30, 40]], mp3Bytes: silence(2) });
  });

  test.each([
    ['is made', page],
    ['has another title', page.replace('Explaining it', 'About it')],
    ['points elsewhere', page.replace('data-point="code"', 'data-point="part"')],
    ['explains something else', page.replace('data-for="code"', 'data-for="figure"').replace(' data-point="code"', '')],
  ])('is current when the explainer %s', (_, article) => {
    writePage('post', article);

    expect(() => buildNarrations(siteDir, outDir)).not.toThrow();
  });

  test('stays current when its demo is to show another state', () => {
    const operating = (state: string) => page
      .replace('<iframe id="figure">', '<iframe id="figure" src="/guides/stream/traversal.html">')
      .replace('data-for="code"', 'data-for="figure"')
      .replace('data-point="code"', `data-state="${state}"`);

    for (const state of ['tree-leaves-1', 'tree-root-take-2']) {
      writePage('post', operating(state));

      expect(() => buildNarrations(siteDir, outDir)).not.toThrow();
    }

    writePage('post', operating('tree-leaves-9'));
    expect(() => buildNarrations(siteDir, outDir)).toThrow('has no state "tree-leaves-9"');
  });

  test('is stale when a word of the explainer changes', () => {
    writePage('post', page.replace('All of it.', 'All of this.'));

    expect(() => buildNarrations(siteDir, outDir)).toThrow(StaleTakeError);
  });
});

describe('skipping stale takes', () => {
  test.each([
    ['of an earlier text', '<h2 id="why">Why today</h2>', 'its take speaks other text than the page'],
    ['missing for a new section', '<h2 id="why">Why now</h2><h2>How</h2>', 'section "how": it has no take'],
    ['named as its section but for case', '<h2 id="Why">Why now</h2>', 'Rename why.mp3 and why.json to Why.mp3 and Why.json'],
    ['left over from a removed section', '', 'section "why": there is a take'],
  ])('reports a take %s and serves the post without narration', (_, laterSections, report) => {
    const warn = spyOn(console, 'error').mockImplementation(() => {});

    try {
      buildNarrations(siteDir, outDir);
      writePage('post', `${OPENING}${PLAYER}${laterSections}`);
      buildNarrations(siteDir, outDir, { skipStale: true });

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain(report);
      expect(readdirSync(servedPost)).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  test('goes on after each stale post, in whatever order the folder lists them', () => {
    const report = spyOn(console, 'error').mockImplementation(() => {});

    for (const post of ['an-earlier-post', 'some-later-post']) {
      mkdirSync(join(siteDir, 'blog', post));
      writePage(post, `${PLAYER}<h1>No take yet</h1>`);
    }

    try {
      buildNarrations(siteDir, outDir, { skipStale: true });

      expect(report).toHaveBeenCalledTimes(2);
      expect(existsSync(join(servedPost, 'narration.json'))).toBe(true);
    } finally {
      report.mockRestore();
    }
  });

  test('still fails for a page the walker refuses', () => {
    writePage('post', `${PLAYER}<div>stray</div>`);

    expect(() => buildNarrations(siteDir, outDir, { skipStale: true })).toThrow(UnreadablePostError);
  });
});
