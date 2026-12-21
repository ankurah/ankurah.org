# Testing Your App

Test the local query first, then repeat the same change on a second node.
That separates a filter or UI problem from a connection problem.

## Exercise a live query

Start with the [Quick Start](../getting-started/quick-start.md) filter
`year = 1984`. Initialize the query before the first edit. Keep the
[subscription guard](../reactivity/index.md#subscribe-to-the-result-set)
alive for all three commits.

| Commit | Expected change | What to check |
| --- | --- | --- |
| Correct the year from 1983 to 1984 | `Add` | The album enters the list once. |
| Edit the album name | `Update` | The same ID stays in the list with the new name. |
| Change the year to 1985 | `Remove` | The list empties. A lookup by ID still finds the album. |

Try rolling back an edit as well. The pending read should see your edit
while the committed list stays unchanged.

## Verify synchronization in two windows

Start the [server and browser example](../getting-started/manual.md).
For a [generated web app](../getting-started/template.md), run `./dev.sh`
and open the URL it prints.

1. Open a regular browser window and a private window. Two ordinary tabs
   can share one IndexedDB store, which makes it hard to tell whether
   changes traveled through the server.
2. Wait for both clients to be ready. Create a matching record in one.
   Check that the other displays it without a refresh.
3. Edit the same record in the second window. Confirm the first window
   updates and shows a single row. For a chat template, send a reply in
   the other direction.
4. Reload one client. Check that it reconnects, initializes its query
   and displays the expected set.

For a native client, use independent storage directories or separate
simulators. The React Native runner targets one simulator at a time.

## If an update goes missing

- **Neither screen updates.** Check the commit result, permissions and
  query predicate. Read the record by ID on the writing node.
- **Only the writer updates.** Check the WebSocket connection, the
  connector's lifetime and whether the reader still has a live query.
- **The data changes but the screen doesn't.** Check that you read the
  query inside an [observed render](../reactivity/index.md).

Stop a generated app with `./dev.sh --stop`. For the repository example,
stop the foreground processes with Ctrl-C in each terminal.
