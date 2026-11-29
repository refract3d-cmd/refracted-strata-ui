# Re-applying these UI changes after a Strata update

An app update replaces `host\dist` with upstream's build and **merges** it into the folder that is already
there, so our files stay on disk unreferenced while `index.html` points at upstream's entry. That means an
update undoes the swap rather than deleting it: read `index.html` before judging what is installed.

The whole job after an update: build against the tag the install came from, mirror the result back in, and
restart Strata (a running app does not pick up a swapped `host\dist`).

## What exists here

| Path | What it is |
| --- | --- |
| `files/app/host/src/...` | The seven files we **add** — drop-in copies. From v0.2.16 the tree is `app/host`; before that it is `apps/host`. |
| `patches/delta-v0.2.23.patch` | The current delta against tag `v0.2.23`: our added files plus the edits to upstream files, in one patch. Apply with `git apply --3way`. |
| `patches/0001-…patch`, `part2…part4` | The original per-part patches, cut against v0.2.15 (`apps/host/` paths). Kept as the record of what each part is; they are not the way to apply anything on a modern tag. |
| `scripts/build-and-swap.ps1` | Builds onto a tag and mirrors it into an install, keeping the shipped UI once at `host\dist-orig`. `-Restore` puts it back. |
| `scripts/preview.ps1` | Serves the built UI with a simulated engine in a throwaway data folder. |

## Step 0 — find out what the install runs

```
(Get-Content <install>\host\package.json | ConvertFrom-Json).version   # the app version
[regex]::Matches((Get-Content '<install>\host\dist\index.html' -Raw), 'assets/(index-[A-Za-z0-9_-]+\.(?:js|css))') |
  ForEach-Object { $_.Groups[1].Value }                              # which entry is being served
```

If `index.html` names the shipped pair and the version has **not** changed, nothing needs rebuilding: go
straight to the swap.

## Step 1 — a clean tree of that tag

```
git clone https://github.com/Niko1221/Strata
cd Strata ; git fetch --tags
git worktree add ..\worktrees\wt-<tag> <tag>
```

## Step 2 — put our work on it

```
cd ..\worktrees\wt-<tag>
git apply --3way <this repo>\patches\delta-<tag>.patch
```

If there is no delta patch for your tag, copy the seven files from `files/` into `app/host/src/` (or
`apps/host/src/`) and make these four edits by hand:

```
main.tsx   import './styles/annotation-fixes.css';      → add chat-statebar.css, chat-thinking.css, chat-density.css
           (keep them AFTER app.css so the tokens exist, BEFORE liquid.css so the materials layer stays last)
Chat.tsx   import { ChatToolbar } from '../components/ChatToolbar';  → add ChatStateStrip, ChatThinkingFlow, thinkingTurn
Chat.tsx   const session = useMemo( … )                 → add: const thinkingMessage = useMemo(() => thinkingTurn(session), [session])
Chat.tsx   the two chat renders (no-session screen and a normal conversation)
           → put <ChatStateStrip /> then <ChatThinkingFlow message={thinkingMessage} streaming={streaming}/>
             immediately before <ChatToolbar …> in both
Chat.tsx   {tr(m.activity?.length ? <details className="activity-history" open={m.streaming}>
           → drop the `open` prop so a chat that is still working opens with its work log collapsed (part 6)
app.css    .rz__body { … }                              → font-size and line-height follow --st-content-fs
```

Upstream has conflicted at the `ChatToolbar` line on 0.2.16, 0.2.19, 0.2.20, 0.2.21 and 0.2.23 — each time it
added a prop to that same line (`closePreviewPanel()`, then `onPauseForUpdate`, then `onResumeAfterUpdate`).
The resolution is always the same: keep upstream's line byte-for-byte, put our two components before it.

**Encoding trap.** If you resolve conflicts with PowerShell, do not use `Get-Content` / `Set-Content` on a
file that contains typographic characters (`·`, `…`, curly quotes): without a BOM, PowerShell 5.1 reads it as
Windows-1252 and writes double-encoded text back — the visible symptom is `Â·` and `â€¦` in the UI. Read and
write bytes with an explicit UTF-8 encoder, and verify afterwards that no `Â` sequences remain.

## Step 3 — verify and build

```
cd app\host          # apps\host on older tags
npm ci               # or junction node_modules from a previous checkout: host dependencies rarely change between tags
npm run typecheck    # must be clean
npm run audit        # reports our own violations; upstream also has some of its own, so compare against a pristine build of the same tag
npm run build        # ~8 s → dist\
```

Compare sizes against your own **pristine** build of the same tag (a second worktree with nothing applied).
Across seven passes our additions have consistently been about **+19 kB of JS and +6 kB of CSS**; a much
bigger jump means something else got carried in.

Markers to count from the built bytes, excluding `.map` files: `chat-statebar`, `chat-thinking__toggle`,
`data-collapsed`, `st-chatbar-h`, `st-thinking-h`. All should be absent from the pristine build and present
in ours. Count them by reading file bytes — line-oriented search tools skip very long minified lines and
report false zeros.

## Step 4 — look at it before touching the install

```
.\scripts\preview.ps1 -HostDir <the built app\host>
```

Check: strip and band present; badge/bar/speed change during a reply; *Open the full Monitor* jumps to
`#/monitor`; the band follows the newest thinking line and *Jump to latest* appears when you scroll up; the
*Collapse* button exists only when there is text, and closing the band gives exactly its height back to the
transcript; the chat bar measures 46 px and the three session readouts sit beside the composer box on a chat
column of 1400 px or more and fall back underneath it below that; light and dark themes; 640 px and 900 px
widths.

## Step 5 — swap it in

```
.\scripts\build-and-swap.ps1 -Repo <Strata checkout> -Tag <tag> -Install <install folder>
```

It refuses when the install's version and the build's tag differ, keeps the shipped UI once at
`host\dist-orig`, mirrors with `/MIR` (which also clears leftovers from an earlier swap), then re-reads
`index.html` and compares every file hash against the source build. Do not copy `server/inference.mjs` into
the install: the demo-reasoning change is dev-only.

**Undo:** `.\scripts\build-and-swap.ps1 -Install <install folder> -Restore`.
