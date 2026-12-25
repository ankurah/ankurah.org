import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readNarratedPost, readPostSections, UnreadablePostError } from './post.ts';

const PLAYER = '<figure data-narration="player"><audio src="narration.mp3"></audio></figure>';

let siteDir: string;

function writePage(body: string) {
  writeFileSync(join(siteDir, 'blog/post/index.html'), `<!doctype html><html><body>${body}</body></html>`);
}

beforeEach(() => {
  siteDir = mkdtempSync(join(tmpdir(), 'site-'));
  mkdirSync(join(siteDir, 'blog/post'), { recursive: true });
});

afterEach(() => rmSync(siteDir, { recursive: true }));

describe('a post’s page', () => {
  test('gives the article its player stands in, and that article’s sections', () => {
    writePage(`<article><p>A teaser</p></article><article>${PLAYER}<h1>Title</h1><h2 id="why">Why</h2></article>`);
    const post = readNarratedPost(siteDir, 'post')!;

    expect(post.name).toBe('post');
    expect(readPostSections(post).map(({ name, blocks }) => [name, blocks[0].text])).toEqual([['opening', 'Title'], ['why', 'Why']]);
  });

  test('without a player is no narrated post', () => {
    writePage('<article><h1>Title</h1></article>');

    expect(readNarratedPost(siteDir, 'post')).toBeNull();
  });

  test('whose player stands in no article is refused', () => {
    writePage(`${PLAYER}<article><h1>Title</h1></article>`);

    expect(() => readNarratedPost(siteDir, 'post')).toThrow(UnreadablePostError);
    expect(() => readNarratedPost(siteDir, 'post')).toThrow('blog/post: its figure[data-narration="player"] stands in no <article>');
  });
});

describe('a failure while reading the sections', () => {
  test('is an unreadable post when the markup is refused, with the reason and its cause', () => {
    writePage(`<article>${PLAYER}<div>stray</div></article>`);
    const post = readNarratedPost(siteDir, 'post')!;

    try {
      readPostSections(post);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(UnreadablePostError);
      expect((error as Error).message).toStartWith('blog/post: "stray" in <div>');
      expect(((error as Error).cause as Error).name).toBe('UndecidedTextError');
    }
  });

  test('passes through untouched when it is no judgement of the markup', () => {
    const bug = new TypeError('a bug');
    const article = { get childNodes() { throw bug; } } as unknown as Element;

    expect(() => readPostSections({ name: 'post', article })).toThrow(bug);
  });
});
