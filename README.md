# refracted-strata-ui

Six UI changes to the chat screen of [Strata](https://github.com/Niko1221/Strata), kept as a patch set
rather than a fork. Strata is an MIT-licensed local AI app; this repository holds only what is added or
edited, plus the scripts to build it onto a released version and put it in place.

This is **not** an official Strata project and has no affiliation with the upstream repository. Everything
here is derived from Strata's own code and follows Strata's MIT licence — see [LICENSE](LICENSE).

---

## What it changes

Strata's chat screen is a transcript and a composer. The parts that tell you *what the model is doing* —
whether it is reading your prompt, thinking, or writing; how fast; how full the context is — live on a
separate Monitor page, and the model's chain of thought is only reachable by opening a collapsed line
inside the answer. These six parts move that information onto the chat screen itself. Nothing here changes
how models run, what is sent to them, or any setting: it is presentation, on top of the same data the app
already has.

### 1 · State strip above the toolbar
A narrow band over the chat toolbar with two boxes: **Model state** (phase badge — Reading / Generating /
Queued / Loading / Error / Idle — a one-line reading, a detail line like `1.2k / 340k tokens · 78%` or
`128 tokens · 24.8 tok/s`, and a progress bar) and **Speed** (decode and prefill figures, where they came
from, and the last-60-second sparkline). It is the Monitor's Model state and Speed cards laid out sideways:
same derivation, same numbers, roughly half the height, no navigation away from the conversation. It reads
the monitor frames the host already pushes, so it adds no network calls.

### 2 · Thinking band
The model's chain of thought gets its own slice between the strip and the toolbar: a header row
(*Thinking…* with a ticking counter, or *Thought for 38s*, or *Idle* with why) over a scrolling body that
follows the newest line, with **Jump to latest** when you scroll up. Text runs at your own reading size and
across the full width, because a think is followed rather than read as a paragraph.

### 3 · Vertical density
The bar above the chat (title · model badge · subagents) drops from 64 px to **46 px** and its icon buttons
from 42 px to 32 px. The three session readouts (tok/s · total tokens · % of context), which upstream puts
in a row under the composer box, move beside that box when there is room for them — a chat column of
1400 px or more, measured with a container query, so opening a preview panel puts them back automatically.
On a 1920×1040 window that is about **57 layout px** given back to the transcript.

### 4 · The band keeps following while a turn calls tools
Upstream's "is it thinking now" test goes false the moment the reply has any text, so a turn that calls
tools — or an API model that thinks between its tool calls — left the band parked at the top while reasoning
kept arriving below the visible area, with no way back. The band now follows the text itself and offers
*Jump to latest* whenever there is text and you are not at the bottom.

### 5 · Collapse the band
A button in the band's header hides the body and leaves only the header row — which still says *Thinking…*
and keeps counting — so the height goes back to the conversation when the think is not what you are reading.
Measured on the built bundle: band **217 → 32 px**, transcript scroller **+186 px**. It appears only when
there is text to expand, expanding re-pins to the newest line, it works from the keyboard, and the choice is
per window rather than a saved setting.

### 6 · Work log starts collapsed in a chat that is still working
Upstream draws each reply's activity rows as `<details … open={m.streaming}>`: closed for finished replies,
forced open while one is streaming — up to 80 rows above the answer. Clicking into a busy chat therefore
showed the log instead of the reply. Dropping that `open` prop makes a working chat behave like an inactive
one: collapsed until you ask, and the summary still counts the steps as they arrive.

---

## Screenshots

Add your own to `screenshots/` (they are not committed here). To take them safely, run the UI against a
simulated engine in a throwaway data folder — no model, no GPU, nothing real:

```powershell
.\scripts\preview.ps1 -HostDir <path to app\host of a built checkout> -Port 9100
# open http://localhost:9100
```

The preview host shows an idle simulated engine, so the strip reads *Idle / Speed Unavailable* there; the
band needs `STRATA_DEMO_REASONING=1`, which `preview.ps1` sets.

---

## Putting it on your install

Requires Node 20+ and Git. Nothing outside the app's two UI folders is touched — models, chats, settings,
tuning and the host's server code stay as they are.

```powershell
git clone https://github.com/Niko1221/Strata
.\scripts\build-and-swap.ps1 -Repo .\Strata -Tag v0.2.23 -Install "<your Strata install folder>"
```

Quit Strata first (its webview can hold files while they are replaced), and start it again afterwards — a
running app does not pick up a swapped `host\dist`. The script keeps the shipped UI once at
`host\dist-orig`, mirrors our build with `/MIR`, refuses if the install's version and the build's tag
differ, and finishes by re-reading `index.html` and comparing every file hash.

To undo:

```powershell
.\scripts\build-and-swap.ps1 -Install "<your Strata install folder>" -Restore
```

**An app update undoes the swap.** The updater merges its files into `host\dist` instead of replacing the
folder, so your build stays there unreferenced while `index.html` points at upstream's entry. Read
`index.html` before judging what is installed, then rebuild against the new tag and swap again.
[docs/reapply.md](docs/reapply.md) is the full procedure, including the hand-fix anchors if a patch ever
fails to apply.

---

## Repository layout

| Path | What it is |
| --- | --- |
| `files/app/host/src/` | The seven files we add: two components, two libraries, three stylesheets. |
| `patches/delta-v0.2.23.patch` | The current delta against tag `v0.2.23` — added files plus the edits to upstream's `Chat.tsx`, `main.tsx`, `app.css` and the dev-only demo server. Apply with `git apply --3way`. |
| `patches/0001-…`, `part2…part4` | The original per-part patches, cut against v0.2.15. They are the record of what each part is, not the way to apply them on a modern tag. |
| `scripts/build-and-swap.ps1` | Build onto a tag, mirror into an install, keep the shipped UI, verify. `-Restore` undoes it. |
| `scripts/preview.ps1` | Serve the built UI with a simulated engine and a throwaway data folder. |
| `docs/reapply.md` | Re-applying after any Strata update: recipe, anchors, the encoding trap, verification. |

---

## How this was checked

Built against **v0.2.23** (tag commit `4560d0379`). `npm run typecheck` clean; `npm run build` clean; the
repo's own `npm run audit` reports only violations that exist in upstream's CSS at the same tag (verified by
diffing against a pristine build of the same tag). Our additions add about **+19 kB of entry JS and +6 kB of
CSS** over a pristine build — consistent across every version this has been re-applied to.

Parts 3–5 were also measured in a browser against a simulated preview host (the numbers quoted above come
from those runs). The layout of parts 1, 2 and 6 on a current build has **not** been re-rendered; that part
is verified by typecheck, build, byte comparison and marker counts only. Live streaming with a real engine
has not been checked on any build. Say so plainly in any issue you open about it.

## Limits worth knowing

- The strip needs monitor telemetry to exist. With no engine running it shows *Idle / Waiting for a request /
  Speed Unavailable*; if `/api/monitor` has never answered it renders nothing rather than a row of dashes.
- Both bands take vertical room from the transcript by design. Two custom properties retune them:
  `--st-thinking-h` (band height) and `--st-chatbar-h` (the chat bar). Part 5's toggle is the one-click
  version of dragging the band to its minimum; a drag handle is still the open idea.
- New strings (*Collapse*, *Expand*, and the strip's labels) are English patterns passed through `tr()`, so
  other languages show English until the catalogues gain entries. Nothing breaks — it is only untranslated.
- The work-log change is one line in upstream's `Chat.tsx`. It conflicts at the same `ChatToolbar` line on
  several tags; docs/reapply.md says how that resolution goes every time.

## If you want to send any of this upstream

Strata's [CONTRIBUTING.md](https://github.com/Niko1221/Strata/blob/main/.github/CONTRIBUTING.md) asks for a
`[GUI]` prefix in the title, one problem per pull request, a new feature **opt-in** with the default path
byte-identical, and scope agreed in an issue before a layout change. Parts 1 and 2 are standalone enough to
be proposed separately; parts 3, 5 and 6 change defaults and would need that conversation first.

## Licence

MIT — see [LICENSE](LICENSE). Upstream code is copyright Niko1221 and the Strata contributors; the
modifications here carry the same licence.
