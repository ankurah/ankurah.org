import { afterEach, beforeEach, expect, type Mock, spyOn, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NarrationError, runCommand } from './narration-error.ts';

// How long a process of its own may take, on a machine that has much else to do.
const PROCESS_LIMIT_MS = 30_000;

// What the list of demos imports from a post.
const BADGE_JOB_STATES_PATH = 'blog/entity-component-graphs/badge-job-states.mjs';

let errorSpy: Mock<typeof console.error>;
let exitSpy: Mock<typeof process.exit>;

beforeEach(() => {
  errorSpy = spyOn(console, 'error').mockImplementation(() => {});
  exitSpy = spyOn(process, 'exit').mockImplementation((() => {}) as typeof process.exit);
});

afterEach(() => {
  errorSpy.mockRestore();
  exitSpy.mockRestore();
});

test('of an error the author can put right, a command prints only the message, and exits with 1', async () => {
  class PostError extends NarrationError {}

  await runCommand(async () => {
    throw new PostError('blog/post: move the text', { cause: new Error('the whole page') });
  });

  expect(errorSpy.mock.calls).toEqual([['blog/post: move the text']]);
  expect(exitSpy.mock.calls).toEqual([[1]]);
});

test('any other error passes through a command as it is', async () => {
  const defect = new TypeError('undefined is not a function');

  const run = runCommand(() => {
    throw defect;
  });

  expect(await run.catch((error) => error)).toBe(defect);
  expect(exitSpy).not.toHaveBeenCalled();
});

test.each([['narrate.ts', 'blog/post'], ['build.ts', 'book']])('%s says of a page it cannot read only what to change', (script, arg) => {
  const siteDir = mkdtempSync(join(tmpdir(), 'site-'));
  const repository = join(import.meta.dir, '../..');

  try {
    for (const folder of ['scripts/narration', 'blog/narrator']) cpSync(join(repository, folder), join(siteDir, folder), { recursive: true });
    cpSync(join(repository, BADGE_JOB_STATES_PATH), join(siteDir, BADGE_JOB_STATES_PATH));
    for (const imported of ['node_modules', 'src']) symlinkSync(join(repository, imported), join(siteDir, imported));
    mkdirSync(join(siteDir, 'blog/post'));
    writeFileSync(
      join(siteDir, 'blog/post/index.html'),
      '<!doctype html><html><body><article><figure data-narration="player"></figure><div>Loose</div></article></body></html>',
    );

    const { exitCode, stderr } = Bun.spawnSync([process.execPath, join(siteDir, 'scripts/narration', script), arg]);

    expect(stderr.toString()).toBe('blog/post: "Loose" in <div> is neither spoken nor skipped: put it in a paragraph, or mark it data-narration="skip"\n');
    expect(exitCode).toBe(1);
  } finally {
    rmSync(siteDir, { recursive: true });
  }
}, PROCESS_LIMIT_MS);
