import { tr } from '../lib/i18n';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon, IconBtn } from './ui';
import { useChatFolder } from '../lib/chat-folder';
import type { WorkspaceFile } from '../lib/types';

/** The rail's open/hidden choice, remembered across sessions like the reader's other layout preferences. */
const COLLAPSE_KEY = 'strata.filelist.collapsed';

/** The most rows the rail draws: a folder with thousands of entries would otherwise flood the panel. */
const MAX_ROWS = 400;

interface Node {
    path: string;
    name: string;
    kind: 'file' | 'dir';
    sizeKb?: number;
    children: Node[];
}

/**
 * The flat `path`-relative listing the host returns, turned into a tree.
 *
 * The host walks depth ≤2 and pushes every directory before any file (its sort puts
 * `kind: 'dir'` first), so a parent is always seen before the entries under it and
 * this can be built in one pass with no lookup of missing parents.
 */
function buildTree(entries: WorkspaceFile[]): Node[] {
    const roots: Node[] = [];
    const byPath = new Map<string, Node>();
    for (const e of entries) {
        const node: Node = {
            path: e.path,
            name: e.path.slice(e.path.lastIndexOf('/') + 1),
            kind: e.kind,
            sizeKb: e.sizeKb,
            children: [],
        };
        byPath.set(node.path, node);
        const parentPath = node.path.slice(0, node.path.length - node.name.length - 1);
        const parent = parentPath ? byPath.get(parentPath) : undefined;
        if (parent)
            parent.children.push(node);
        else
            roots.push(node);
    }
    return roots;
}

function sizeLabel(sizeKb: number | undefined): string {
    if (sizeKb === undefined)
        return '';
    if (sizeKb >= 1024)
        return `${(sizeKb / 1024).toFixed(1)} MB`;
    return `${sizeKb < 10 ? sizeKb.toFixed(1) : Math.round(sizeKb)} KB`;
}

/** True when the window is narrow enough that a permanent rail would crowd the transcript. */
function isNarrow(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 820px)').matches;
}

function readCollapsed(): boolean {
    try {
        const saved = localStorage.getItem(COLLAPSE_KEY);
        if (saved !== null)
            return saved === '1';
    } catch { /* a private/disabled storage falls back to the width rule */ }
    return isNarrow();
}

function writeCollapsed(value: boolean) {
    try { localStorage.setItem(COLLAPSE_KEY, value ? '1' : '0'); } catch { /* best effort */ }
}

/**
 * The current folder's files, in a narrow rail on the left of the chat transcript.
 *
 * The point is that you can see what is in the folder you are working in and type
 * `@name` to point the assistant at it, without opening another screen. It mirrors
 * the preview panel on the right in structure: a header row, a collapse toggle, and
 * a scrollable body.
 *
 * The listing is the **chat's** folder, not the default workspace: `/api/workspace
 * ?session=<id>` answers with the same resolution every file route uses (the folder
 * chosen for this chat, else the one its agent worked in, else the default). A chat
 * that moves folders - picking one, or an agent working elsewhere - therefore shows
 * what it actually works in. `useChatFolder` re-renders us when the reader changes
 * it, and a turn that touches files gets a refresh when it ends.
 */
export function ProjectFileList({ session, streaming, onPick }: {
    session: { id: string } | null;
    streaming: boolean;
    onPick?: (path: string) => void;
}) {
    const sessionId = session?.id ?? null;
    const chatFolder = useChatFolder(sessionId);
    const [entries, setEntries] = useState<WorkspaceFile[]>([]);
    const [rootPath, setRootPath] = useState('');
    const [collapsed, setCollapsed] = useState(readCollapsed);
    const [openDirs, setOpenDirs] = useState<Set<string>>(() => new Set());

    // Read the chat's folder. Aborted when the chat or its folder changes, so a slow
    // answer about a chat you have left cannot land afterwards and overwrite the list.
    const reload = useCallback(() => {
        const abort = new AbortController();
        const url = sessionId ? `/api/workspace?session=${encodeURIComponent(sessionId)}` : '/api/workspace';
        fetch(url, { signal: abort.signal, credentials: 'same-origin' })
            .then(r => (r.ok ? r.json() as Promise<{ path?: string; entries?: WorkspaceFile[] }> : null))
            .then(data => {
                if (!data || abort.signal.aborted)
                    return;
                setEntries(Array.isArray(data.entries) ? data.entries : []);
                setRootPath(typeof data.path === 'string' ? data.path : '');
            })
            .catch(() => { /* a failed read leaves the last listing on screen */ });
        return () => abort.abort();
    }, [sessionId]);

    useEffect(() => reload(), [reload, chatFolder?.path]);

    // A turn that writes files changes the folder without the reader touching anything:
    // refresh while one runs, and once more as it ends so the new file is visible.
    useEffect(() => {
        if (!sessionId)
            return;
        if (!streaming)
            return reload();
        const timer = setInterval(reload, 20_000);
        return () => clearInterval(timer);
    }, [sessionId, streaming, reload]);

    const rootName = useMemo(() => {
        if (!rootPath)
            return '';
        const clean = rootPath.replace(/[\\/]+$/, '');
        const i = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
        return i >= 0 ? clean.slice(i + 1) : clean;
    }, [rootPath]);

    const tree = useMemo(() => buildTree(entries), [entries]);

    const toggleCollapse = useCallback(() => {
        setCollapsed(v => { writeCollapsed(!v); return !v; });
    }, []);

    const toggleDir = useCallback((path: string) => {
        setOpenDirs(prev => {
            const next = new Set(prev);
            if (next.has(path))
                next.delete(path);
            else
                next.add(path);
            return next;
        });
    }, []);

    const head = <div className="project-filelist__head">
        <span className="project-filelist__title" title={rootPath || undefined}>
            {tr(rootName || 'Folder')}
        </span>
        <IconBtn name={collapsed ? 'chevron' : 'contract'} size={14}
            aria-label={collapsed ? tr('Expand file list') : tr('Collapse file list')}
            aria-expanded={!collapsed} aria-controls="project-filelist-body"
            title={collapsed ? tr('Expand file list') : tr('Collapse file list')}
            onClick={toggleCollapse}/>
    </div>;

    if (collapsed) {
        return <aside className="project-filelist project-filelist--collapsed" aria-label={tr("Project files")}>{head}</aside>;
    }

    // The host's listing can be very large (a folder with many subfolders reaches
    // thousands of entries), so the rail renders a bounded list and says what it left
    // out rather than filling the panel with rows nobody can read.
    const listed: ReactNode[] = [];
    const walk = (nodes: Node[], depth: number) => {
        for (const node of nodes) {
            if (listed.length >= MAX_ROWS)
                return;
            const isDir = node.kind === 'dir';
            const open = openDirs.has(node.path);
            const row = <div className={`project-filelist__row${isDir ? ' project-filelist__row--dir' : ''}`} data-depth={depth || undefined} key={node.path}>
                {tr(isDir ? (
                    <button type="button" className="project-filelist__toggle" aria-expanded={open} onClick={() => toggleDir(node.path)}
                        title={open ? tr('Hide contents') : tr('Show contents')}>
                        <Icon name="chevron" size={12}/></button>
                ) : (
                    <span className="project-filelist__bullet" aria-hidden="true"><Icon name="file" size={12}/></span>
                ))}
                <button type="button" className="project-filelist__name" title={node.path} disabled={!onPick}
                    onClick={() => onPick?.(isDir ? `${node.path}/` : node.path)}>
                    {node.name}
                </button>
                {tr(!isDir && node.sizeKb !== undefined ? <span className="project-filelist__size">{sizeLabel(node.sizeKb)}</span> : null)}
            </div>;
            listed.push(row);
            if (isDir && open)
                walk(node.children, depth + 1);
        }
    };
    walk(tree, 0);
    const left = entries.length - listed.length;

    const body = tree.length === 0
        ? <p className="project-filelist__empty">{tr("No files yet")}</p>
        : <div className="project-filelist__tree">
            {listed}
            {tr(left > 0 ? <p className="project-filelist__more">{tr("{0} more not shown", [left])}</p> : null)}
        </div>;

    return <aside className="project-filelist" aria-label={tr("Project files")}>
        {head}
        <div className="project-filelist__bar" role="toolbar" aria-label={tr("File list actions")}>
            <span className="project-filelist__count">{tree.length}</span>
            <IconBtn name="refresh" size={13} title={tr("Reload listing")} onClick={reload}/>
        </div>
        <div id="project-filelist-body" className="project-filelist__body">{body}</div>
    </aside>;
}
