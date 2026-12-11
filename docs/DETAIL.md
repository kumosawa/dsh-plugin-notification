# Notification center

When a session stops and waits for you, a reminder card appears in the frame-wide floating layer at the top of the DSH window, and a chime plays according to your settings. Three kinds of "waiting for you" events are covered:

| Kind | When it fires | Card title |
|---|---|---|
| Approval | A tool or sandbox operation needs your confirmation, for example an escalated command | Approval needed |
| Question | The agent asks you something with `ask_user_question` | Your answer is needed |
| Plan review | Plan mode waits for your confirmation | Plan awaiting review |

## Usage

- Cards appear top-center, above every column, and span sessions: requests from background sessions reach you even while you are reading another one.
- The session you are looking at does not raise a card, because its approval UI is already in front of you. Entering a session from elsewhere (through a card's button or the sidebar) removes that session's cards, whether or not you handled the request.
- Several waiting requests stack: the newest card is full size on top, older cards shrink, move down, and sit behind it with only their edge showing. Hovering the stack, or focusing it from the keyboard, expands every card downward.
- A card never expires on a timer. It disappears when its request is answered or cancelled, or when you dismiss it; dismissing only hides the card, the request keeps waiting in its session.
- "Open session" switches to the requesting session and removes that card. The decision itself stays in the session's own approval UI; the notification never answers for you.
- Each new request chimes once.
- While the window is in the background (covered or minimized) each request raises one operating-system notification. A request that arrived while you were present is announced when you leave the window with it still waiting. One notification per request: minimizing or restoring the window does not repeat it. Clicking the system notification tries to bring the window forward and opens the session.

## Switches

All three switches live in **Settings → Plugins → Installed → Notification center → Configure on its row**. The plugin draws that page itself, because the Plugins page does not generate a form from a configuration schema.

| Field | Default | Meaning |
|---|---|---|
| `popup` | on | Show the top-layer cards (the chime still plays when off) |
| `sound` | on | Play the chime |
| `system` | on | Send an operating-system notification while the window is in the background |

The chime is synthesized at runtime with Web Audio: no audio file ships with the plugin.

## Configuration and cleanup

The plugin persists only those three booleans and keeps no per-session or per-event state, so the stored configuration does not grow with use.

- After the first switch edit, the profile's `cordis.patch.yml` holds one override row with exactly those three booleans. Setting them back to the defaults does not delete that row (known behavior for volatile fields); it stays three lines and never grows.
- On activation the plugin drops any leftover field that is not part of the current schema, so adding or removing options later cannot accumulate stale fields.
- Uninstalling cannot run plugin code, so that override row stays in `cordis.patch.yml`. Delete the lines from `- id: notification-center` by hand; the loader skips a patch that targets no row.

## Known limitations

- The system notification is a Windows notification and obeys the system's notification settings and Focus Assist; when it is suppressed only the chime remains.
- The system notification is silent: the plugin's sound switch owns the audio so the two never overlap.
- One system notification per request. Turning the system switch on after a request arrived does not announce that older request.
- Clicking the system notification only asks the window to come forward; whether it takes focus is the operating system's decision.
- At most 5 cards render; older requests are still waiting in their sessions but no longer take a card.
- A session keeps only its highest-precedence pending interaction, so it maps to at most one card.
- Task completion, errors, and scheduled runs are not wired yet; collection and rendering are separate, so another event only needs to feed the same state entry.
