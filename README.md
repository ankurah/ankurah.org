# Ankurah.org Website

This repository contains the source code for the [Ankurah](https://ankurah.org) documentation website.

## Ankurah 0.10

- [Querying Data](src/queries/index.md) compares a component view, a tuple
  and a whole entity in a [runnable Rust example](example/entity-access/README.md).
- [Ankurah Commons](src/commons.md) covers shared definitions and compatibility.
- [Node Identity and Reset](src/guides/node-lifecycle.md) covers stored
  keys, per-incarnation epochs and reset. The [startup example](example/startup/README.md)
  supplies native and WASM snippets.
- [Digest Trees](src/digest-tree/index.md) covers tree maintenance, query
  synchronization and durable replication. See the [example README](example/digest-tree/README.md)
  for trace regeneration and verification.

The examples above pin their dependencies independently of the 0.9 Album
application workspace. Run `./scripts/check-preview.sh` to check the Rust examples,
interactive figures and recorded trace. CI also checks the application workspace.
Only `main` publishes the site.

The lifecycle chapter and its diagram source live in the ankurah repository's
`docs/internals/` directory. Keep the website copies in sync when revising them.
For a documentation-only local preview, run `mdbook serve --hostname 127.0.0.1`
and open `/internals/entity-lifecycle.html`. To see the interactive figures working, use
`./dev.sh`: some of them load modules that only the complete build has.

## Structure

- `index.html` - Custom landing page
- `styles.css` - Landing page styling
- `images/` - Logo and other assets
- `src/` - mdBook chapters and figures
- `sections.js` and `sections.css` - collapsible sidebar groups from the part titles in `src/SUMMARY.md`
- `blog/` - posts, their shared `post.css` and `cover.svg`, and downloadable examples
- `blog/narrator/` - player that reads a post aloud, marks its words, keeps them in view and points at what it explains
- `scripts/narration/` - tools for recording and assembling [post narrations](#narrated-posts)
- `ecosystem/` - crate catalog and interactive map
- `performance/` - [benchmark dashboard](PERFORMANCE.md)
- `book/` - Generated output (not committed)
- `.github/workflows/` - GitHub Actions for deployment

## Development

### Prerequisites

The complete local preview uses:

- [Bun](https://bun.sh/) for the ecosystem map, narrated posts and fallback static server
- [mdBook](https://rust-lang.github.io/mdBook/) and `mdbook-mermaid`
- [liaison](https://github.com/dnorman/liaison) for keeping embedded examples in sync

Install the Rust-based tools with:

```bash
cargo install mdbook --version 0.5.3 --locked
cargo install mdbook-mermaid --version 0.17.0 --locked
```

Install the JavaScript dependencies with:

```bash
bun install
```

### Local Development

Use `dev.sh` as the authoritative local workflow:

```bash
./dev.sh
```

It transcludes the example code, builds mdBook, overlays the custom landing page
and assets into `book/`, and starts a local server. It prints the selected URL
when ready and watches the source, landing-page, and example directories when a
supported file watcher is available.

### Building

For a one-off complete build without starting the development server, run:

```bash
bun install
find "$PWD/src" -type f -name '*.md' -print0 | xargs -0 liaison "$PWD/index.html"
mdbook build
bash scripts/build-assets.sh
python3 scripts/check-links.py
```

The complete static site will be in `book/`. Running `mdbook build` by itself
only builds the documentation surface; it does not install the custom landing
page at `book/index.html`.

## Deployment

The site is automatically deployed to GitHub Pages when changes are pushed to the `main` branch.

The deployment workflow:

1. Builds the mdBook documentation
2. Bundles the ecosystem map and copies the site assets
3. Deploys to GitHub Pages

## Content Organization

### Landing Page

- `index.html` - Main landing page HTML
- `styles.css` - Custom CSS for landing page
- `images/logo-128.png` - Ankurah logo

### Documentation (mdBook)

- `src/SUMMARY.md` - Navigation structure
- `src/what-is-ankurah.md` - Overview and introduction
- `src/getting-started/` - Quick Start, Basic Usage, templates and manual setup
- `src/architecture.md` - System architecture
- `src/glossary.md` - Terminology reference
- `src/design-goals.md` - Design philosophy
- `src/examples.md` - Code examples

## Adding Content

### Adding a New Page

1. Create a new markdown file in `src/`:

   ```bash
   touch src/new-page.md
   ```

2. Add it to `src/SUMMARY.md`:

   ```markdown
   [New Page Title](new-page.md)
   ```

3. Write your content using markdown

4. Build and test locally:
   ```bash
   python3 scripts/check-links.py
   ./dev.sh
   ```

### Adding Images

1. Place images in `images/` directory
2. Reference them in markdown:
   ```markdown
   ![Alt text](../images/your-image.png)
   ```

### Narrated Posts

The player highlights words as the post is read aloud. In the post's `index.html`,
put the `<link>` in `<head>`, the `<figure>` inside `<article>` and the `<script>`
just before `</body>`:

```html
<!-- in <head> -->
<link rel="stylesheet" href="/blog/narrator/narrator.css">

<!-- inside <article> -->
<figure data-narration="player">
  <audio controls preload="none" src="narration.mp3" data-timing="narration.json"></audio>
  <figcaption>Listen to this post</figcaption>
</figure>

<!-- just before </body> -->
<script type="module" src="/blog/narrator/narrator.js"></script>
```

Each `<h2>` starts a section. Give it a unique, stable `id` without slashes,
backslashes or a leading dot: the `id` names the section. Without one, the heading's
text does, and rewording the heading means recording the section again. The text
before the first `<h2>` belongs to `opening`.

The narrator speaks headings, paragraphs, lists, block quotes and captions. It skips
code blocks and interactive figures. To omit another element, add
`data-narration="skip"`. Any other text, such as text directly in a `<div>` or an
`<h5>`, is an error, in `dev.sh` too: put it in a paragraph or mark it to be skipped.

To have something explained instead, such as a card, a code sample or an interactive
demo, write an explainer after it: a hidden `<aside>` whose words are spoken at its place
in the post, while the page points at what they speak of. A visitor who turns on captions
in the player also sees them, beside the thing explained.

```html
<pre id="fetch"><code>ctx.fetch(<span id="predicate">"done = ?"</span>, false)</code></pre>
<aside hidden data-narration="explainer" data-for="fetch" data-title="Explaining the query">
  <p>This call finds what is left to do. <span data-point="predicate">See the predicate?</span></p>
  <p data-point="predicate">Its question mark stands for a value.</p>
</aside>
```

`data-for` is the `id` of the thing explained, its subject. The subject stands earlier in
the same section and has one explainer. `data-title` is read out by screen readers when the
explainer begins, and is not part of the recording. The `<aside>` holds only paragraphs, and
those only text and `<span data-point="…">`. `data-point` names an `id` inside the subject,
which is marked while the words of the paragraph or the span are spoken. A span starts and
ends between words, with their punctuation. Mark a subject that would be read as well, such as
a figure with a caption, with `data-narration="skip"`, and put the `<aside>` after it, not
inside it.

An explainer can also operate a demo in an `<iframe>`. Each of its paragraphs then names the
demo's state to show, as in `<p data-state="step-2" data-point="node-a">`, and its points are
the demo's own. The demo's module exports the names of its states and points;
`scripts/narration/demos.ts` lists each demo with them, under the `src` of the `<iframe>`.
A post with a figure in an `<iframe data-fit-figure>` also loads the module
`/blog/fit-figures.js`, which gives the `<iframe>` the height of the figure's `<main>`.

The narrator and the demo talk with `postMessage`. Each message is an object whose
`narration` says which of these it is:

| From | `narration` | Other fields | Meaning |
|---|---|---|---|
| narrator | `quiet` | | Do not play by yourself, and stop if you do. The demo answers `ready`. |
| narrator | `show` | `state`, `point` | Show this state and point at this part, or at none if `point` is `null`. The demo stops playing. The first `show` after a `release` saves the visitor's own view. The demo answers `shown`. |
| narrator | `release` | `restore` | The demo is the visitor's again, and points at nothing. `true` brings back the saved view, paused; `false` keeps the demo as it is. |
| demo | `ready` | `states`, `points` | The names it knows, as arrays. A demo that lacks a name its explainer uses is not operated. |
| demo | `shown` | `state`, `point`, `label`, `plot`, `pointed` | It has drawn what these two name. `label` names it for the player's Resume button, for example `“Leaves first” at step 3`. `plot` is the part to keep in view and `pointed` the part pointed at, or `null`, both as `{ top, bottom, left, right }` in the demo's own viewport. |
| demo | `input` | | The visitor has used one of its controls while it was shown a state. The narration pauses and answers `release`; until then the demo ignores `show` and restores nothing. |
| demo | `explain` | | The visitor has clicked its drawing while it was not shown a state. |

A demo listens only to its parent window. Until it has answered `ready` it is not operated, and
where it has not answered `show` within 250 ms, or not with usable edges, its whole frame is
kept in view instead. `blog/narrator/explainer/answer-narrator.js` is the demo's side, for any figure
to use, and `blog/narrator/explainer/demo.js` is the narrator's.

Anything else in an explainer, a part of it that would be skipped, an unknown `id`, state or
point, and a demo that is not listed are errors that name the element or the section.

For a word the voice misreads, add its spelling and spoken form to
`scripts/narration/pronunciations.json`, for example `"IndexedDB": "indexed D B"`.
Match the case and omit surrounding punctuation. Pronunciations apply to every post.

After adding or changing a narrated post, see what there is to record. From the
repository root, run the following command, replacing `my-post` with the post's
directory name:

```bash
bun scripts/narration/narrate.ts blog/my-post --dry-run
```

It shows each section's voice text, its size and whether it would be recorded, along
with any takes to remove. It needs no credentials, sends nothing and changes no files.

To record, set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` in your environment or
in a `.env` file at the repository root, which Git ignores. Never put either in a
committed file. Then run the same command without `--dry-run`. It records the missing
and outdated takes with [ElevenLabs](https://elevenlabs.io/) and removes the takes of
deleted sections. Add `--retake why` to replace a current or damaged take of the
section named `why`; repeat the option for other sections. `ELEVENLABS_MODEL` selects
another model than the default. A changed voice or model alone makes no take outdated,
and neither does a changed title, point or state of an explainer.

The command creates a take for each section in `narration/` beside `index.html`: an
MP3, and a JSON file with the exact voice text and the start and end times of each
token (a run of non-whitespace characters). Listen to the new takes, then commit the
new, changed and deleted files in `narration/`.

`scripts/build-assets.sh` joins the takes into `narration.mp3` and `narration.json`.
It fails when a take is missing, is out of date or belongs to no section. `dev.sh`
serves such a post without its narration instead.

Look at a built post through a server that answers byte-range requests, as those of
`dev.sh` do. Without them a browser cannot seek in the recording, and a click on a
sentence starts it again from the beginning.

## Configuration

Edit `book.toml` to change:

- Site title and description
- Theme settings
- GitHub repository links
- Search configuration
- Other mdBook options

## Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test locally with `python3 scripts/check-links.py` and `./dev.sh`
5. Submit a pull request

## License

The Ankurah project is dual-licensed under MIT or Apache-2.0.

The documentation content in this repository is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Links

- [Ankurah Main Repository](https://github.com/ankurah/ankurah)
- [Discord Community](https://discord.gg/XMUUxsbT5S)
- [Live Website](https://ankurah.org)
