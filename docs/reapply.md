# Re-applying these UI changes after a Strata update

An app update replaces `host\dist` with upstream's build and **merges** it into the folder that is already
there, so our files stay on disk unreferenced while `index.html` points at upstream's entry. It also
replaces the host's `server\index.mjs`, so the folder rail's six server lines are undone with it. That means
an update undoes the swap rather than deleting it: read `index.html` before judging what is installed.

The whole job after an update: build against the tag the install came from, mirror the result back in,
and copy the server file. The swapped UI shows when Strata next restarts (a running app does not pick up
a swapped `host\dist`) — that restart is not part of the procedure and may come later; every check is
file-level.

## What exists here

| Path | What it is |
| --- | --- |
| `files/app/host/src/...` | The nine files we **add** — drop-in copies: three components, two libraries, four stylesheets. From v0.2.16 the tree is `app/host`; before that it is `apps/host`. |
| `patches/delta-v0.2.40.patch` | The current delta against tag `v0.2.40`: our added files plus the edits to upstream's `Chat.tsx`, `main.tsx`, `app.css` and the six server lines for the folder rail — in one patch. Apply with `git apply --3way`. Same net changes as `delta-v0.2.38.patch` (v0.2.40 is the DeepSeek-V4.1-Flash hotfix; upstream touched only `server\index.mjs` of our files, away from our hunk) yet not byte-identical — it is cut against the v0.2.38 base, so the context line numbers shifted. |
| `patches/delta-v0.2.23.patch` | The six-part-era delta (v0.2.23), kept as the record of the two parts the build does not carry and of the dev-only demo-server change. Do not mix it with the current `files/` set. |
| `patches/0001-…patch`, `part2…part4` | The original per-part patches, cut against v0.2.15 (`apps/host/` paths). Kept as the record of what each part is; they are not the way to apply anything on a modern tag. |
| `scripts/build-and-swap.ps1` | Builds onto a tag, mirrors it into an install, keeps the shipped UI once at `host\dist-orig` and the shipped server file once at `host\server\index-orig.mjs`. `-Restore` puts both back. |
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
git apply --3way <this repo>\patches\delta-v0.2.40.patch
```

The delta is cut against **v0.2.40** and applies to a clean tree of that tag with no conflicts. On a
different tag it may not — then copy the nine files from `files/` into `app/host/src/` (or
`apps/host/src/`) and make these edits by hand:

```
main.tsx   import './styles/annotation-fixes.css';      → add chat-statebar.css, chat-thinking.css,
           chat-header.css, project-file-list.css — after app.css (the tokens exist) and after
           upstream's files.css where the tag has it, before liquid.css (the materials layer stays last)
Chat.tsx   import { ChatToolbar } from '../components/ChatToolbar';  → add ChatStateStrip,
           ChatThinkingFlow, thinkingTurn, ProjectFileList
Chat.tsx   const session = useMemo( … )                 → add: const thinkingMessage = useMemo(() => thinkingTurn(session), [session])
Chat.tsx   the two chat renders (no-session screen and a normal conversation)
           → put <ChatStateStrip /> then <ChatThinkingFlow message={thinkingMessage} streaming={streaming}/>
             immediately before <ChatToolbar …> in both
Chat.tsx   function editPrompt(text: string) { … }      → add pickFile() after it: puts @path in front
           of the existing draft, then focuses the textarea
Chat.tsx   <div className="chatsplit" …>                → <ProjectFileList session={session} streaming={streaming} onPick={pickFile}/>
             as the first child in both renders
Chat.tsx   const splitStyle = inlinePreview && …        → the preview grid template must lead with
             var(--pfl-track, 220px): .chatsplit is a grid, not a flex row — without our leading track
             the rail lands inside the transcript's track
app.css    .rz__body { … }                              → font-size and line-height follow --st-content-fs
server/index.mjs  if (path === '/api/workspace') {      → six lines: read ?session=<id> and serve
             workspaceListing(chatRoot(session)) before the root= branch — without them the folder
             rail shows the default workspace instead of the chat's own folder
```

Upstream has conflicted at the `ChatToolbar` line on 0.2.16, 0.2.19, 0.2.20, 0.2.21 and 0.2.23 — each time it
added a prop to that same line (`closePreviewPanel()`, then `onPauseForUpdate`, then `onResumeAfterUpdate`).
The resolution is always the same: keep upstream's line byte-for-byte, put our two components before it.
At 0.2.28 the conflict was elsewhere: `main.tsx`' import block, where upstream added `files.css` — keep their
line and put ours after it. The 0.2.29 and 0.2.30 tags conflicted nowhere; their `app.css` and
`server/index.mjs` changes sit far from our hunks.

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
Through v0.2.27 our additions were about +19 kB of JS and +6 kB of CSS; on v0.2.28 and later, +23 kB and
+9.8 kB — our own CSS did not change there, the base grew under it. A much bigger jump than that means
something else got carried in.

Markers to count from the built bytes, excluding `.map` files: `chat-statebar`, `chat-thinking__toggle`,
`data-collapsed`, `project-filelist`, `st-thinking-h`. All should be absent from the pristine build.
`st-header-h` and `Jump to latest` are also used by upstream itself (on 0.2.30: 14 and 2 there, 17 and 3 in
ours), so count the difference rather than looking for zero. Count markers by reading file bytes —
line-oriented search tools skip very long minified lines and report false zeros.

Known-red check: `npm run audit` on v0.2.28 through v0.2.40 reports one failure that is upstream's, not
ours — `UseModelFiles.tsx` uses the class `files-list__role`, which upstream's `files.css` never defines.
Don't "fix" it in our stylesheet; it disappears if upstream fixes it.

## Step 4 — look at it before touching the install

```
.\scripts\preview.ps1 -HostDir <the built app\host>
```

Check: strip and band present; badge/bar/speed change during a reply; *Open the full Monitor* jumps to
`#/monitor`; the band follows the newest thinking line and *Jump to latest* appears when you scroll up; the
*Collapse* button exists only when there is text, and closing the band gives exactly its height back to the
transcript; the chat bar measures about 31 px with nothing taller than 30 px crowding it; the folder rail
sits under the toolbar and left of the transcript, its header names the chat's own folder, collapsing leaves
a 36 px strip and the transcript takes the room back; light and dark themes; 1280×800, 820×1080 and
390×844 widths (below 820 px the rail starts collapsed).

## Step 5 — swap it in

```
.\scripts\build-and-swap.ps1 -Repo <Strata checkout> -Tag <tag> -Install <install folder>
```

It refuses when the install's version and the build's tag differ, keeps the shipped UI once at
`host\dist-orig`, mirrors with `/MIR` (which also clears leftovers from an earlier swap), then re-reads
`index.html` and compares every file hash against the source build. The build flow also copies the tree's
`server\index.mjs` over the install's (the folder rail's six lines), keeping the shipped file once at
`host\server\index-orig.mjs`. Do not copy `server/inference.mjs` into the install: the demo-reasoning
change is dev-only and lives in the build tree.

With `-Source` (an already built dist) the script mirrors the dist only — copy the built tree's
`server\index.mjs` over the install's yourself if you want the folder rail on the chat's own folder.

**Undo:** `.\scripts\build-and-swap.ps1 -Install <install folder> -Restore`.

## Step 6 — update, commit and push this repo

The pass is not done until this repo shows it (it is the copy that syncs to GitHub):

1. **The delta.** Copy the patch the pass cut into `patches/delta-v<tag>.patch`. When the release touched none of our files it is byte-identical to the previous delta — verify with a hash on both and say so in the commit; still add it under the new name, because the tag names it. When it did touch our files, refresh `files/app/host/src/...` (the nine added files) from the resolved tree too — compare content **ignoring CRLF**: the working tree and a build worktree can differ in line endings alone (`.gitattributes` keeps blobs LF), so raw hashes report false mismatches.
2. **The version references.** `README.md`: the usage example's `-Tag`, the delta table (the old "current" row becomes "the previous tag's delta — kept because the tag names it; identical content") and the "How this was checked" paragraph, which names the new tag and commit. `docs/reapply.md`: the table row, the `git apply` example, the "cut against" line and the known-red audit range. `scripts/build-and-swap.ps1`: the header examples and the `$Tag` default.
3. **The commit.** `[GUI] add the v<tag> delta; bump tag references`, plus a why-paragraph: what the release was, whether the sources changed, and how it was verified (clean `--3way` apply, typecheck, the known upstream audit failure, marker counts).
4. **The push.** `git push origin main`, then `git status -sb` must show `## main...origin/main` with no ahead/behind.