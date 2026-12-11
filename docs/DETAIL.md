# Notification center

When a session stops and waits for you, or when the agent finishes an answer round, a reminder card appears in the frame-wide floating layer at the top of the DSH window, and a chime plays according to your settings. Reminders fall into two families:

| Family | When it fires | Card title |
|---|---|---|
| Interruption · approval | A tool or sandbox operation needs your confirmation, for example an escalated command | Approval needed |
| Interruption · question | The agent asks you something with `ask_user_question` | Your answer is needed |
| Interruption · plan review | Plan mode waits for your confirmation | Plan awaiting review |
| Response finished | The agent goes from running to idle, ending an answer round | Response finished |

## Usage

- Cards appear top-center, above every column, and span sessions: requests and finished answers from background sessions reach you even while you are reading another one.
- The session you are looking at does not raise a card, because its approval UI or its answer is already in front of you. Entering a session from elsewhere (through a card's button or the sidebar) removes that session's cards, whether or not you handled the request.
- "Response finished" only raises a card for a session that is not the one on screen. A finished answer in the current session only chimes; switching to another session afterwards does not surface a stale card.
- Several reminders stack: the newest card is full size on top, older cards shrink, move down, and sit behind it with only their edge showing. Hovering the stack, or focusing it from the keyboard, expands every card downward.
- A card never expires on a timer. An interruption card disappears when its request is answered or cancelled; a "response finished" card disappears when its session starts running again or when you enter that session. Dismissing only hides the card, the request keeps waiting in its session.
- "Open session" switches to the reminding session and removes that card. An approval decision itself stays in the session's own approval UI; the notification never answers for you.
- Each new interruption chimes once; each finished answer round also chimes once (including the session on screen). Interruptions use a rising three-note chime, while a finished answer plays the same notes falling, so the two are distinguishable by ear.
- While the window is in the background (covered or minimized) each interruption raises one operating-system notification. An interruption that arrived while you were present is announced when you leave the window with it still waiting. A finished answer raises one operating-system notification only if the window was already in the background at the moment it finished; a foreground answer is not announced when you later look away. One notification per reminder: minimizing or restoring the window does not repeat it. Clicking the system notification tries to bring the window forward and opens the session.
- If an answer round ends while a question is still pending, it is announced once as an interruption, not twice.

## Switches

The switches live in **Settings → Plugins → Installed → Notification center → Configure on its row**. The plugin draws that page itself, because the Plugins page does not generate a form from a configuration schema. The page has three groups:

| Group | Field | Default | Meaning |
|---|---|---|---|
| Global | `globalPopup` | on | Top-layer cards shared by every family |
| Global | `globalSound` | on | Chime shared by every family |
| Global | `globalSystem` | on | System notifications shared by every family |
| Response finished | `completionPopup` | on | Card when an answer round ends (never for the session on screen) |
| Response finished | `completionSound` | on | Chime at the end of each answer round |
| Response finished | `completionSystem` | on | System notification when an answer ends in the background |
| Interruptions | `popup` | on | Card while a request waits for you (never for the session on screen) |
| Interruptions | `sound` | on | Chime for each new waiting request |
| Interruptions | `system` | on | System notification for waiting requests in the background |

- A channel works only when its global switch and its family switch are both on.
- Turning a global switch off disables the matching family switches, but never rewrites their saved values. Turning the global switch back on restores the previous family settings.
- Existing profiles: the old `popup` / `sound` / `system` values stay in place as the three interruption switches. The new global and "response finished" switches all default to on.

The chime is synthesized at runtime with Web Audio: no audio file ships with the plugin.

## Configuration and cleanup

The plugin persists only those nine booleans and keeps no per-session or per-event state, so the stored configuration does not grow with use.

- After the first switch edit, the profile's `cordis.patch.yml` holds one override row with the edited boolean fields. Setting them back to the defaults does not delete that row (known behavior for volatile fields); it never grows.
- On activation the plugin drops any leftover field that is not part of the current schema, so adding or removing options later cannot accumulate stale fields.
- Uninstalling cannot run plugin code, so that override row stays in `cordis.patch.yml`. Delete the lines from `- id: notification-center` by hand; the loader skips a patch that targets no row.

## Known limitations

- The system notification is a Windows notification and obeys the system's notification settings and Focus Assist; when it is suppressed only the chime remains.
- The system notification is silent: the plugin's sound switches own the audio so the two never overlap.
- One system notification per interruption. Turning the system switch on after a request arrived does not announce that older request.
- Clicking the system notification only asks the window to come forward; whether it takes focus is the operating system's decision.
- At most 5 cards render; older reminders are still available in their sessions but no longer take a card.
- A session keeps only its highest-precedence pending interaction, so it maps to at most one interruption card; a session also keeps only its latest finished answer.
- "Response finished" is derived from the agent going running → idle, so an answer round that ends with an error is still announced as finished.
- Scheduled runs and errors are not wired as notification families yet; collection and rendering are separate, so another event only needs to feed the same state entry.
