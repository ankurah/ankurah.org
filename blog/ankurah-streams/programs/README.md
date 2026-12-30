# Ankurah Stream examples

## One title in one message

Run `cargo run --locked --bin title` in this directory. The [sender and receiver](src/bin/title.rs) use the same [Title definition](minted/title.evpack) as the playlist example. The sender finishes a message in memory. The receiver reads the name from those bytes and checks it against the original.

## One playlist in one reply

Run `cargo run --locked --bin playlist` in this directory to follow [Introducing Ankurah Stream](https://ankurah.org/blog/ankurah-streams/) with Ankurah 0.10.2.

[The program](src/bin/playlist.rs) writes the two versions of the playlist in the post. In the original, only the first track has an `AlbumRef` (the tree). Adding an `AlbumRef` to the second track gives both tracks a link to the same album (the diamond). The `encoded_sizes` test below checks that the same reader finds all three titles in both messages.

The program also writes the tree in two orders. It collects all three titles, then starts a new reader on the same bytes and stops at the first track. Try both orders in the [interactive guide](https://ankurah.org/guides/streams.html#explore-stream-shapes).

| Order in the reply | Entities read to find “Bohemian Rhapsody” | Entities in memory at each visit with `take()` |
| --- | ---: | --- |
| Leaves first (D C B A) | 4 | 4, 3, 2, 1 |
| Root first (A B C D) | 2 | 1, 1, 1, 1 |

The tree walk visits the playlist (A), both tracks (B and C) and the album (D). It saves references and releases each view before the next visit. The diamond adds a reference from C to D and keeps the shared album for both lookups.

## Encoded sizes

Run both checks in this directory. The second requires `protoc` (tested with 36.2).

```sh
cargo test --locked --bin playlist encoded_sizes
bash protobuf-sizes.sh
```

| Message | Ankurah Stream (bytes) | Protobuf (bytes) |
| --- | ---: | ---: |
| Title with “Bohemian Rhapsody” | 317 | 19 |
| Playlist with one album link | 679 | 76 |
| Playlist with both album links | 701 | 78 |
| Title with 4,096 copies of the letter x | 4,396 | 4,099 |

The Rust test counts all bytes returned by `Writer::finish()` with Ankurah Stream 0.10.2, including framing, IDs and a signature. [The Protobuf script](protobuf-sizes.sh) counts the raw bytes from `protoc --encode` using [sizes.proto](sizes.proto). Each track references the shared album by its one-based index in `Playlist.albums`. Neither count includes schema files or compression. The two title lengths show how the overhead affects a single string as it grows.

## More examples

The following programs use a Queen catalog with the artist, the album *Greatest Hits* and two tracks.

| Program | What it shows |
| --- | --- |
| `write_and_read` | 1. Start at the first track in a four-entity catalog and follow references to the album and artist. |
| `choose_components` | 2. "Bohemian Rhapsody" sent with all three of its components, then without its `Track`. |
| `send_catalog`, `list_titles` | 3. A sender with four components, and a separate program that declares only `Title`. |
| `check_the_signer` | 4. The same bytes with the sender's key required, with another key required, and altered on the way. |
| `open_stream` | 5. A reader that waits for a `Release` while the sender is still adding to the stream. |
| `nodes_and_bytes` | 6. Two nodes with no connection between them. What a stream can carry from one to the other, and what the second refuses to save. |
| `take_and_release` | 7. How many entities the reader holds, with and without `take`. |

Run `cargo test --test announcement` for the [0.10 announcement](https://ankurah.org/blog/ankurah-0-10/)
example. It sends a stored track and its album, then follows the album reference on the reader.
The example calls the catalog’s `Release` component `Album`.

The programs were built with Rust 1.100.0. The locked dependencies need at least 1.89, which `uuid`
1.30.0 declares. Run them from this folder. The first command creates `catalog.bin` in the current directory. Without `--stdin`, `write_and_read` builds the catalog in memory.

```sh
cargo run --bin send_catalog > catalog.bin
cargo run --bin write_and_read -- --stdin < catalog.bin
cargo run --bin list_titles < catalog.bin
cargo run --bin choose_components
cargo run --bin check_the_signer
cargo run --bin open_stream
cargo run --bin nodes_and_bytes
cargo run --bin take_and_release
```

`output/` holds the output of one run of each. `send_catalog` writes bytes, not text, so it has no
file there. Only the IDs that `nodes_and_bytes` prints differ from run to run.

`list_titles` prints entities in the order in which they arrived, which is how the library lists
them. Here that is the order in which `send_catalog` wrote them. It sorts the values of the entity
without a `Title`, because the library keeps them in the order of their property IDs.

## The keys

The signing keys are fixed bytes in `src/lib.rs`, for these examples only. Never use them for
anything else. A real sender keeps its signing key secret, and a reader needs the sender's public
key from a source that it trusts. `list_titles` and `take_and_release` check no particular signer.

The nodes' policy permits everything and authenticates no one. Don't copy it into an application.

## The files in `minted/`

A sender and a reader must agree on the ID of each component and of each of its properties. Each
`.evpack` file fixes those IDs for one component, and `#[component(mint = "...")]` names the file,
relative to the Rust source file.

The catalog definitions were minted with the `evpack` command from Ankurah 0.10.2. The playlist example uses the same Title definition and two more definitions minted with the 0.10.3 tool. From an Ankurah checkout, the commands are

```sh
cargo run -p ankurah-evpack-cli -- mint --label title --name Title \
  --property name:yrs:string --out title.evpack
cargo run -p ankurah-evpack-cli -- mint --label release --name Release \
  --property artist:lww:entityid --property year:lww:i32 --property label:yrs:string \
  --out release.evpack
cargo run -p ankurah-evpack-cli -- mint --label track --name Track \
  --property album:lww:entityid --property number:lww:i32 --out track.evpack
cargo run -p ankurah-evpack-cli -- mint --label artist --name Artist \
  --property name:yrs:string --property origin:yrs:string --out artist.evpack
cargo run -p ankurah-evpack-cli -- mint --label playlist --name Playlist \
  --property first:lww:entityid --property second:lww:entityid --out playlist.evpack
cargo run -p ankurah-evpack-cli -- mint --label albumref --name AlbumRef \
  --property album:lww:entityid --out albumref.evpack
```

Each run creates new IDs, so mint a component once and keep its file. The `evpack` command is not
published on crates.io. Without the repository, give the IDs in the struct instead, with
`#[component(id = "...")]` and `#[property(id = "...")]`.
