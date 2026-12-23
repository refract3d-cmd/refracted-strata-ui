# refracted-strata-ui

UI changes to the chat screen of [Strata](https://github.com/Niko1221/Strata), kept as a patch set
rather than a fork. Strata is an MIT-licensed local AI app; this repository holds only what is added or
edited, plus the scripts to build it onto a released version and put it in place.

This is **not** an official Strata project and has no affiliation with the upstream repository. Everything
here is derived from Strata's own code and follows Strata's MIT licence — see [LICENSE](LICENSE).

---

## What it changes

Strata's chat screen is a transcript and a composer. The parts that tell you *what the model is doing* —
whether it is reading your prompt, thinking, or writing; how fast; how full the context is — live on a
separate Monitor page, the model's chain of thought is only reachable by opening a collapsed line inside
the answer, and the files of the folder a chat works in are only visible by leaving the screen. These
parts move that information onto the chat screen itself. Nothing here changes how models run, what is sent
to them, or any setting: it is presentation, on top of the same data the app already has.

The build carries four parts. Two more exist in the patch record but are not part of the build — see
*Not carried* below.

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

It keeps following the text itself even when a turn calls tools: upstream's "is it thinking now" test goes
false the moment the reply has any text, which used to park the band at the top while reasoning kept
arriving below the visible area, with no way back. And its header carries a **Collapse** button — the body
hides, only the header row stays (still saying *Thinking…*, still counting), and the height goes back to
the conversation. Measured on the built bundle: band **217 → 32 px**, transcript scroller **+186 px**. The
toggle appears only when there is text to expand, expanding re-pins to the newest line, it works from the
keyboard, and the choice is per window rather than a saved setting.

### 3 · The chat bar at half its height
The row above the chat (title · model badge · subagents · context meter) is sized with upstream's screen
header token, `--st-header-h` (64 px) — and most of that row was air. Our override sets the token to 34 px
on the chat's main area only (every other screen keeps 64 px), drops the row's top/bottom padding and caps
its controls to 30 px, so the centred controls sit inside it: measured **58 → 31 px** at the default
interface size, with no font size touched. Below 768 px upstream's own 44 px row returns.

### 4 · Folder rail beside the transcript
The column between the navigation sidebar and the transcript now lists the files of the folder the chat
works in (name + size, directories expandable), and a click puts `@path` into the composer in front of
whatever is already typed. It follows the chat's own folder (not the default workspace), re-reads while a
turn streams, and draws at most 400 rows rather than filling the panel. Collapsed, it leaves a 36 px strip;
below 820 px it starts collapsed. This is the only part that needs a server change — six lines in
`server/index.mjs` let `/api/workspace` answer for a specific session. Without them it degrades safely: the
rail shows the default workspace instead of the chat's.

### Not carried (kept in the patch record)
- The session readouts (tok/s · total tokens · % of context) moving beside the composer box on wide chats
  — `patches/part3-vertical-density.patch` (`chat-density.css`).
- The work log starting collapsed in a chat that is still working — one line in upstream's `Chat.tsx`,
  kept in `patches/delta-v0.2.23.patch`.

---

## Screenshots

<img src="screenshots/Screenshot 2026-11-29 014845.png" alt="expanded Screenshot" width="1024">

Screenshots in `screenshots/` showing the thinking band collapsed and expanded.

---

## Putting it on your install

Requires Node 20+ and Git. Nothing outside the app's UI folders is touched — models, chats, settings and
tuning stay as they are. The folder rail needs six lines in the host's `server\index.mjs`; the script
copies that one file and keeps the shipped copy once.

```powershell
git clone https://github.com/Niko1221/Strata
.\scripts\build-and-swap.ps1 -Repo .\Strata -Tag v0.2.40 -Install "<your Strata install folder>"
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
folder, so your build stays there unreferenced while `index.html` points at upstream's entry — and it
replaces `server\index.mjs`, so the rail's server lines go too. Read `index.html` before judging what is
installed, then rebuild against the new tag and swap again. [docs/reapply.md](docs/reapply.md) is the full
procedure, including the hand-fix anchors if a patch ever fails to apply.

---

## Repository layout

| Path | What it is |
| --- | --- |
| `files/app/host/src/` | The nine files we add: three components, two libraries, four stylesheets. |
| `patches/delta-v0.2.40.patch` | The current delta against tag `v0.2.40` — added files plus the edits to upstream's `Chat.tsx`, `main.tsx`, `app.css` and the folder rail's six server lines. Apply with `git apply --3way`. (Same net changes as `delta-v0.2.38.patch` — v0.2.40 is the DeepSeek-V4.1-Flash hotfix; upstream touched only `server\index.mjs` of our files, 20+/11− away from our hunk, and `--3way` applied everything cleanly — yet not byte-identical: it is cut against the v0.2.38 base, so the context line numbers shifted.) |
| `patches/delta-v0.2.38.patch` | The previous tag's delta — kept because the tag names it; same net changes as the v0.2.40 one. |
| `patches/delta-v0.2.23.patch` | The six-part-era delta — the record of the two parts the build does not carry and of the dev-only demo server change. |
| `patches/0001-…`, `part2…part4` | The original per-part patches, cut against v0.2.15. They are the record of what each part is, not the way to apply them on a modern tag. |
| `scripts/build-and-swap.ps1` | Build onto a tag, mirror into an install, keep the shipped UI and server file, verify. `-Restore` undoes it. |
| `scripts/preview.ps1` | Serve the built UI with a simulated engine and a throwaway data folder. |
| `docs/reapply.md` | Re-applying after any Strata update: recipe, anchors, the encoding trap, verification, and the repo-sync step. |

---

## How this was checked

Built against **v0.2.40** (tag commit `715c2c3b1`); the same sources also built cleanly against v0.2.30–v0.2.38. `npm run typecheck` clean; `npm run build` clean; the
repo's own `npm run audit` reports one violation that exists in upstream's own code at the same tag
(`UseModelFiles.tsx`'s `files-list__role`), none of ours. Our additions add about **+23 kB of entry JS and
+9.8 kB of CSS** over a pristine build of the tag — through v0.2.27 it was +19 kB / +6 kB; the base grew
under us at v0.2.28, not our additions. Marker counts from the built bytes, `.map` excluded:
`chat-statebar` 56, `chat-thinking__toggle` 6, `data-collapsed` 3, `project-filelist` 52, `st-thinking-h`
4 — all 0 in the pristine build; `st-header-h` 17 against the pristine's 14 and `Jump to latest` 3 against
2, because upstream uses both itself now and ours add the rest.

The strip and the band were measured in a browser on earlier builds (November 2026); the chat bar and the
folder rail were rendered and measured at 1280×800, 820×1080 and 390×844. The v0.2.40 build itself is
verified by typecheck, build, byte comparison and marker counts. Live streaming with a real engine has not
been checked on any build. Say so plainly in any issue you open about it.

## Limits worth knowing

- The strip needs monitor telemetry to exist. With no engine running it shows *Idle / Waiting for a request /
  Speed Unavailable*; if `/api/monitor` has never answered it renders nothing rather than a row of dashes.
- Both bands take vertical room from the transcript by design. Two custom properties retune them:
  `--st-thinking-h` (band height) and the chat bar's `--st-header-h` reserve (34 px on the chat, 64 px
  everywhere else). The band's Collapse toggle is the one-click version of dragging it to its minimum; a
  drag handle is still the open idea.
- The folder rail reads `/api/workspace?session=<id>`; on an install whose `server\index.mjs` was not
  patched it shows the default workspace instead of the chat's own. It draws at most 400 rows and prints
  "N more not shown" rather than filling the panel.
- New strings (*Collapse*, *Expand*, and the strip's labels) are English patterns passed through `tr()`, so
  other languages show English until the catalogues gain entries. Nothing breaks — it is only untranslated.

## If you want to send any of this upstream

Strata's [CONTRIBUTING.md](https://github.com/Niko1221/Strata/blob/main/.github/CONTRIBUTING.md) asks for a
`[GUI]` prefix in the title, one problem per pull request, a new feature **opt-in** with the default path
byte-identical, and scope agreed in an issue before a layout change. The state strip and the thinking band
are standalone enough to be proposed separately; the bar height and the folder rail change defaults and
would need that conversation first.

## Licence

MIT — see [LICENSE](LICENSE). Upstream code is copyright Niko1221 and the Strata contributors; the
modifications here carry the same licence.