import {
    ANY_TOOL_KEYS,
    FORM_POINT_KEYS,
    GROUPS,
    KEYBOARD_CURSOR_KEYS,
    toolById,
    TOOLS,
    type KeyRow,
    type ToolGroup,
    type ToolId,
} from "./tools/registry";

export interface HelpTool {
    name: string;
    /** null: "no key". */
    key: string | null;
    does: string;
    rows: readonly KeyRow[];
}

export interface HelpSection {
    title: string;
    tools: readonly HelpTool[];
    rows: readonly KeyRow[];
}

/** The Magnifier's key, the keys that work with any tool, and the viewport's other keys and gestures. */
const VIEWPORT_KEYS: readonly KeyRow[] = [
    { keys: "M", action: "Magnifier on / off" },
    ...ANY_TOOL_KEYS,
    {
        keys: "Hide overlays",
        action: "Keeps a blend; its eye hides the other image",
    },
    { keys: "1 … 0", action: "Render mode: Original … Blue" },
    {
        keys: "Page Up / Down",
        action: "Previous / next image of the visit · not in the registration view",
    },
    {
        keys: "Page Up / Down",
        action: "While a blend is in Series: previous / next image of the series",
    },
    {
        keys: "Drag a title bar",
        action: "Onto another viewport: swap the two",
    },
    { keys: "⌘ / Ctrl+Z", action: "Undo" },
    { keys: "⌘ / Ctrl+Shift+Z, Ctrl+Y", action: "Redo" },
];

/** The strip's and the Images list's keys, F1 and Esc. */
const PANEL_KEYS: readonly KeyRow[] = [
    { keys: "Shift+Page Up / Down", action: "Previous / next page" },
    { keys: "← / →", action: "Move between thumbnails in the strip" },
    { keys: "↑ / ↓", action: "Move in the Images list" },
    { keys: "Double-click or Enter", action: "Open in the selected viewport" },
    { keys: "F1", action: "Help" },
    { keys: "Esc", action: "Close Images, Info or Help" },
];

/** In the rail's order, then the keys that aren't a tool's; without the tools the task hides. */
export function helpSections(hidden: readonly ToolId[] = []): HelpSection[] {
    return [
        ...GROUPS.map((group) => ({
            title: group,
            tools: TOOLS.filter(
                (t) => t.group === group && !hidden.includes(t.id),
            ).map((t) => ({
                name: t.name,
                key: t.key,
                does: t.does,
                rows: t.keys,
            })),
            rows: [],
        })),
        { title: "Magnifier and viewport", tools: [], rows: VIEWPORT_KEYS },
        { title: "Images, layout and panels", tools: [], rows: PANEL_KEYS },
        { title: "Keyboard cursor", tools: [], rows: KEYBOARD_CURSOR_KEYS },
        { title: "Form points", tools: [], rows: FORM_POINT_KEYS },
    ];
}

export const HELP_SECTIONS: readonly HelpSection[] = helpSections();

/** The sections with a match, keeping only matching rows, and how many key rows match. A tool's own key is a row; a tool's name and `does` match each of its rows. */
export function searchHelp(
    query: string,
    hidden: readonly ToolId[] = [],
): {
    sections: HelpSection[];
    count: number;
} {
    const q = query.trim().toLowerCase();
    const has = (...texts: string[]) =>
        texts.join(" ").toLowerCase().includes(q);
    let count = 0;
    const sections: HelpSection[] = [];
    for (const section of helpSections(hidden)) {
        const tools: HelpTool[] = [];
        for (const tool of section.tools) {
            const own = has(tool.name, tool.does, tool.key ?? "no key");
            const rows = tool.rows.filter((r) =>
                has(tool.name, tool.does, r.keys, r.action),
            );
            if (!own && rows.length === 0) continue;
            count += (own ? 1 : 0) + rows.length;
            tools.push({ ...tool, rows });
        }
        const rows = section.rows.filter((r) => has(r.keys, r.action));
        count += rows.length;
        if (tools.length > 0 || rows.length > 0)
            sections.push({ title: section.title, tools, rows });
    }
    return { sections, count };
}

/** The section Help opens on: the armed tool's band; an armed form point field counts as Make. */
export function armedSection(
    armed: ToolId,
    pointFieldArmed: boolean,
): ToolGroup {
    return pointFieldArmed ? "Make" : toolById(armed).group;
}
