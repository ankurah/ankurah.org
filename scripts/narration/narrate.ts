// Records the takes of a post that are missing or out of date, with ElevenLabs:
//
//   bun scripts/narration/narrate.ts blog/<post> [--dry-run] [--retake <section>]...
//
// With --dry-run, prints what would be said and sends nothing.

import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { NarrationError, runCommand } from './narration-error.ts';
import { MissingPlayerError, readNarratedPost, readPostSections, takesFolderOf } from './post.ts';
import { recordWithElevenLabs, serviceAccessFrom, type VoiceTextWithContext } from './takes/elevenlabs.ts';
import { readTake, type Recording, refuseUnusableNames, removeTake, sectionsWithTakes, writeTake } from './takes/take.ts';
import { readPronunciations, voiceTextOf } from './voice-text.ts';

type Command = { post: string; dryRun: boolean; retakes: string[] };

/** What will be done about a section's take, and why. */
type TakeDecision = { action: 'keep' } | { action: 'record'; reason: 'missing' | 'stale' | 'asked for' };

type PlannedSection = { name: string; text: string; decision: TakeDecision };

type NarrationPlan = {
  takesFolder: string;
  sections: PlannedSection[];
  /** Takes whose sections are no longer in the post. */
  takesToRemove: string[];
};

export class UnknownSectionError extends NarrationError {
  override name = 'UnknownSectionError';

  constructor(readonly post: string, readonly sectionName: string, sectionNames: string[]) {
    super(`blog/${post} has no section "${sectionName}" to retake: its sections are ${sectionNames.join(', ')}`);
  }
}

/** Reads the command line; null when it is not one this command understands. */
export function parseCommand(args: string[]): Command | null {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { 'dry-run': { type: 'boolean', default: false }, retake: { type: 'string', multiple: true, default: [] } },
    });

    const post = positionals.length === 1 ? positionals[0].match(/^blog\/(?!\.\.?\/?$)([^/\\]+)\/?$/)?.[1] : undefined;

    return post === undefined ? null : { post, dryRun: values['dry-run'], retakes: values.retake };
  } catch {
    return null;
  }
}

export async function narrate(siteDir: string, { post, dryRun, retakes }: Command, environment: Record<string, string | undefined>) {
  const plan = planNarration(siteDir, post, retakes);

  if (dryRun) {
    printPlan(plan);
    return;
  }

  // The environment is read only here, so that a run with nothing to record needs no key.
  await applyNarrationPlan(plan, async (voiceText) => recordWithElevenLabs(voiceText, serviceAccessFrom(environment)));
}

export function planNarration(siteDir: string, postName: string, retakes: string[]): NarrationPlan {
  const post = readNarratedPost(siteDir, postName);

  if (post === null) throw new MissingPlayerError(postName);

  const pageSections = readPostSections(post);
  const names = pageSections.map(({ name }) => name);
  const takesFolder = takesFolderOf(siteDir, postName);
  refuseUnusableNames(takesFolder, names);

  const unknown = retakes.find((name) => !names.includes(name));

  if (unknown !== undefined) throw new UnknownSectionError(postName, unknown, names);

  const pronunciations = readPronunciations(join(siteDir, 'scripts/narration/pronunciations.json'));

  const sections = pageSections.map((section) => {
    const { name } = section;
    const { text } = voiceTextOf(section, pronunciations);

    // A take to be replaced is not read, so that a damaged one can be.
    const decision: TakeDecision = retakes.includes(name)
      ? { action: 'record', reason: 'asked for' }
      : decisionFor(takesFolder, name, text);

    return { name, text, decision };
  });

  return { takesFolder, sections, takesToRemove: sectionsWithTakes(takesFolder).filter((name) => !names.includes(name)) };
}

function decisionFor(takesFolder: string, sectionName: string, text: string): TakeDecision {
  const take = readTake(takesFolder, sectionName);

  if (take === null) return { action: 'record', reason: 'missing' };

  return take.text === text ? { action: 'keep' } : { action: 'record', reason: 'stale' };
}

export function printPlan({ sections, takesToRemove }: NarrationPlan) {
  for (const { name, text, decision } of sections) {
    const action = decision.action === 'keep' ? 'keep' : `record (${decision.reason})`;
    console.log(`--- ${name}: ${action}, ${characterCount(text)} characters ---\n\n${text}\n`);
  }

  for (const name of takesToRemove) console.log(`--- ${name}: no longer in the post, its take would be removed ---\n`);

  printTotal('Voice text to record', sections);
}

export async function applyNarrationPlan(
  { takesFolder, sections, takesToRemove }: NarrationPlan,
  record: (voiceText: VoiceTextWithContext) => Promise<Recording>,
) {
  for (const [index, { name, text, decision }] of sections.entries()) {
    if (decision.action === 'keep') {
      console.log(`${name}: kept`);
      continue;
    }

    const recording = await record({
      sectionName: name,
      text,
      previousText: sections[index - 1]?.text,
      nextText: sections[index + 1]?.text,
    });

    writeTake(takesFolder, name, recording);
    console.log(`${name}: recorded, ${characterCount(text)} characters`);
  }

  for (const name of takesToRemove) {
    removeTake(takesFolder, name);
    console.log(`${name}: removed`);
  }

  printTotal('Voice text recorded', sections);
}

/** Prints the size of the voice texts of all sections that are to be recorded, or have been. */
function printTotal(label: string, sections: PlannedSection[]) {
  const total = sections
    .filter(({ decision }) => decision.action === 'record')
    .reduce((sum, { text }) => sum + characterCount(text), 0);

  console.log(`${label}: ${total} characters, not counting the context sent with each request`);
}

/** The size of a voice text in Unicode code points. */
function characterCount(text: string): number {
  return [...text].length;
}

if (import.meta.main) {
  const command = parseCommand(process.argv.slice(2));

  if (command === null) {
    console.error('usage: bun scripts/narration/narrate.ts blog/<post> [--dry-run] [--retake <section>]...');
    process.exit(2);
  }

  await runCommand(() => narrate(join(import.meta.dir, '../..'), command, process.env));
}
