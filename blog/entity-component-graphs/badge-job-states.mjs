// What a narration can have the figure of the badge job show, and point at.

/**
 * All that the figure needs to draw itself.
 *
 * @typedef {object} View
 * @property {string} label names the view in "Resume …"
 * @property {string} panel the id of the panel it shows
 * @property {string} plot the id of the part to keep in sight while it is explained
 * @property {'person' | 'definition'} [lookupResult] the id of what the ID that was looked up last leads to
 * @property {string} announcement what a screen reader is told when the visitor chooses it
 */

/** @type {ReadonlyMap<string, View>} in the order in which they tell the story */
export const narrationStates = new Map([
  ['job', {
    label: 'the badge job',
    panel: 'job-panel',
    plot: 'job-panel',
    announcement: 'Badge job. One entity, three components. Outcome, 200 name badges ready for check-in. Assignment, Alice. Deadline, today at 4 PM.',
  }],
  ['rust', {
    label: 'the Rust structs',
    panel: 'rust-panel',
    plot: 'samples',
    announcement: 'Rust structs, with what the card shows for each. Outcome has summary, a string. Assignment has assignee, a reference to a person. Deadline has deadline, a 64-bit signed integer.',
  }],
  ['reference', {
    label: 'the lookup for Alice',
    panel: 'ids-panel',
    plot: 'lookups',
    lookupResult: 'person',
    announcement: 'Assignment, Alice. One of the job’s three components. The assignee reference leads to Alice’s entity. Choose Look up ID to try the component ID.',
  }],
  ['ids', {
    label: 'the two lookups',
    panel: 'ids-panel',
    plot: 'lookups',
    lookupResult: 'definition',
    announcement: 'The same call reads both entities. The job’s component ID is the ID of the entity that defines Assignment. Its name is Assignment, just as the person’s name is Alice.',
  }],
]);

/** Each is marked on the parts of the figure whose `data-points` names it. */
export const narrationPoints = new Set([
  'deadline', 'alice', 'pair',
  'structs', 'fields', 'ref',
  'person', 'word', 'member', 'call',
  'definition', 'names', 'stable',
]);
