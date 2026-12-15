/** Every palette tool once: the palette, tooltips, keys, the options bar and Help read it. */

import AreaCustom from "carbon-icons-svelte/lib/AreaCustom.svelte";
import CenterSquare from "carbon-icons-svelte/lib/CenterSquare.svelte";
import Cursor from "carbon-icons-svelte/lib/Cursor_1.svelte";
import Location from "carbon-icons-svelte/lib/Location.svelte";
import MagicWand from "carbon-icons-svelte/lib/MagicWand.svelte";
import PaintBrush from "carbon-icons-svelte/lib/PaintBrush.svelte";
import Ruler from "carbon-icons-svelte/lib/Ruler.svelte";
import Target from "carbon-icons-svelte/lib/Target.svelte";
import WatsonHealthCircleMeasurement from "carbon-icons-svelte/lib/WatsonHealthCircleMeasurement.svelte";
import ZoomIn from "carbon-icons-svelte/lib/ZoomIn.svelte";
import ZoomReset from "carbon-icons-svelte/lib/ZoomReset.svelte";
import type { Component } from "svelte";
import type { LayersTarget } from "../workspace.svelte";

/** One row of the Keys popover: a key or gesture, then what it does. */
export interface KeyRow {
    keys: string;
    action: string;
}

export type ToolId =
    | "cursor"
    | "zoom"
    | "crosshair"
    | "reset"
    | "distance"
    | "circle"
    | "brush"
    | "polygon"
    | "enhance"
    | "point"
    | "etdrs";

/** The rail's bands, top to bottom. */
export type ToolGroup = "Cursor" | "View" | "Measure" | "Make";

export interface ToolDef {
    id: ToolId;
    name: string;
    /** Shown in tooltips and menu rows; null for a tool without a key. */
    key: string | null;
    group: ToolGroup;
    /** A modal tool stays armed; an action runs once. */
    kind: "modal" | "action";
    icon: Component;
    /** The tooltip's second line: what the tool does. */
    does: string;
    /** The options bar's second row while the tool can act: what it can do at any time. An action has none. */
    tip?: string;
    /** Why the tool can't act in a viewport while it is armed, or null when it can; a tool without this always can. The options bar, the pointer and the viewport's note all show it. Read it through `Workspace.cantActReason`. */
    cantAct?: (layers: LayersTarget) => string | null;
    /** Set on a tool that places or paints: what it does, after "Show them to". The viewport's Hide overlays refuses it. */
    needsOverlaysTo?: string;
    /** The registration view has no use for this tool, so it can't be armed there. Read it through `Workspace.cantArmReason`. */
    offInRegistrationView?: true;
    /** The Keys popover's rows for keys and gestures that have no button; empty when there are none. */
    keys: readonly KeyRow[];
}

const cantDraw = (layers: LayersTarget) => layers.drawTarget.reason;

export const TOOLS: readonly ToolDef[] = [
    {
        id: "cursor",
        name: "Cursor",
        key: "V",
        group: "Cursor",
        kind: "modal",
        icon: Cursor,
        does: "Drag to pan, click an object to select it",
        tip: "Drag to pan · click a line, grid, point or mask to select it",
        keys: [
            { keys: "Drag", action: "Pan" },
            { keys: "Click", action: "Select a line, grid, point or mask" },
            { keys: "Drag a line, grid or point", action: "Move it" },
            {
                keys: "Drag a line's end, the fovea or the disc edge",
                action: "Move that point only",
            },
        ],
    },
    {
        id: "zoom",
        name: "Zoom",
        key: "Z",
        group: "View",
        kind: "modal",
        icon: ZoomIn,
        does: "Drag to zoom in or out, click to centre",
        tip: "Drag down to zoom in, up to zoom out · click a point to centre it",
        keys: [
            { keys: "Drag down / up", action: "Zoom in / out" },
            { keys: "Click", action: "Centre there" },
        ],
    },
    {
        id: "crosshair",
        name: "Cross-hair",
        key: "J",
        group: "View",
        kind: "modal",
        icon: CenterSquare,
        does: "Click or drag sets the cross-hair in linked viewports",
        tip: "Click or drag to set the cross-hair in every registered viewport",
        keys: [{ keys: "Click or drag", action: "Set the cross-hair" }],
    },
    {
        id: "reset",
        name: "Reset view",
        key: null,
        group: "View",
        kind: "action",
        icon: ZoomReset,
        does: "Fits the image in the viewport again",
        keys: [],
    },
    {
        id: "distance",
        name: "Distance",
        key: "D",
        group: "Measure",
        kind: "modal",
        icon: Ruler,
        does: "Measures a straight line",
        tip: "Click the start of a line, then its end · drag an end to move it",
        needsOverlaysTo: "measure",
        offInRegistrationView: true,
        keys: [
            { keys: "Click, then click", action: "Start, then end of a line" },
            { keys: "Drag an end", action: "Move it" },
            { keys: "Del", action: "Remove the line under the pointer" },
        ],
    },
    {
        id: "circle",
        name: "ETDRS circle",
        key: "C",
        group: "Measure",
        kind: "modal",
        icon: WatsonHealthCircleMeasurement,
        does: "Shows an ETDRS circle at the pointer in every viewport of this eye",
        tip: "Move the pointer over an image to see the circle in every viewport of this eye",
        needsOverlaysTo: "measure",
        cantAct: (layers) =>
            layers.scale ? null : "This image has no scale. Pick one in Scale.",
        offInRegistrationView: true,
        keys: [{ keys: "[ / ]", action: "Previous / next size" }],
    },
    {
        id: "brush",
        name: "Brush",
        key: "B",
        group: "Make",
        kind: "modal",
        icon: PaintBrush,
        does: "Paints into or erases from the selected segmentation",
        tip: "Drag to paint or erase · hold Space to do it at the pointer · Alt+wheel changes the size",
        needsOverlaysTo: "paint",
        cantAct: cantDraw,
        offInRegistrationView: true,
        keys: [
            { keys: "Hold Space", action: "Paint or erase" },
            { keys: "X", action: "Paint / Erase" },
            { keys: "I", action: "Pick the feature under the pointer" },
        ],
    },
    {
        id: "polygon",
        name: "Polygon",
        key: "L",
        group: "Make",
        kind: "modal",
        icon: AreaCustom,
        does: "Paints or erases an outlined area",
        tip: "Drag round an area to paint or erase it",
        needsOverlaysTo: "paint",
        cantAct: cantDraw,
        offInRegistrationView: true,
        keys: [
            { keys: "Drag round an area", action: "Paint or erase it" },
            { keys: "X", action: "Paint / Erase" },
        ],
    },
    {
        id: "enhance",
        name: "Enhance",
        key: "E",
        group: "Make",
        kind: "modal",
        icon: MagicWand,
        does: "Raises or lowers values in the selected probability segmentation",
        tip: "Drag to raise or lower the values · Alt+wheel changes the size",
        needsOverlaysTo: "paint",
        cantAct: cantDraw,
        offInRegistrationView: true,
        keys: [
            { keys: "Hold Space", action: "Enhance" },
            { keys: "X", action: "Switch increase / decrease" },
        ],
    },
    // ASSUMPTION: one key text for every platform, as the ⌘Z / Ctrl+Z shortcuts do.
    {
        id: "point",
        name: "Point",
        key: "P",
        group: "Make",
        kind: "modal",
        icon: Location,
        does: "Places matching points of the selected registration",
        tip: "Click to place a point · drag a point to move it",
        needsOverlaysTo: "place points",
        cantAct: (layers) => layers.pointTarget.reason,
        keys: [
            { keys: "Click", action: "Place a point" },
            { keys: "Drag a point", action: "Move it" },
            { keys: "Click a point", action: "Cycle its grade" },
            { keys: "⌘ / Ctrl-click", action: "Place on top of a point" },
            { keys: "[ / ]", action: "Previous / next point" },
        ],
    },
    {
        id: "etdrs",
        name: "Place ETDRS grid",
        key: "G",
        group: "Make",
        kind: "modal",
        icon: Target,
        does: "Places the selected grid's fovea and disc edge",
        tip: "Click to place the fovea or the disc edge · drag a point to move it",
        needsOverlaysTo: "place a grid",
        cantAct: (layers) => layers.etdrsTarget.reason,
        offInRegistrationView: true,
        keys: [
            { keys: "Click", action: "Place the selected point" },
            {
                keys: "Hold Space",
                action: "Place the selected point and follow the pointer",
            },
            { keys: "[ / ]", action: "Fovea / Disc edge" },
            { keys: "Del", action: "Remove the point under the pointer" },
        ],
    },
];

export const GROUPS: readonly ToolGroup[] = [
    "Cursor",
    "View",
    "Measure",
    "Make",
];

/** The tools that write into the selected segmentation. */
export function isDrawTool(id: ToolId): boolean {
    return id === "brush" || id === "polygon" || id === "enhance";
}

/** Keys that work with every tool. */
export const ANY_TOOL_KEYS: readonly KeyRow[] = [
    { keys: "Shift+drag", action: "Pan" },
    { keys: "Wheel", action: "Step slices" },
    { keys: "Shift+wheel", action: "Zoom" },
    { keys: "Enter", action: "Keyboard cursor" },
    { keys: "Hold H", action: "Hide overlays" },
    { keys: "O", action: "Localizer lines" },
    {
        keys: "Esc",
        action: "Take back one step: cancel, deselect, back to the Cursor, leave the registration view",
    },
];

/** Listed in place of the tool's keys while the keyboard cursor is on. */
export const KEYBOARD_CURSOR_KEYS: readonly KeyRow[] = [
    { keys: "Arrows", action: "Move" },
    { keys: "Shift+arrows", action: "Move 10 px" },
    { keys: "Space", action: "Click" },
    { keys: "Hold Space + arrows", action: "Drag" },
    { keys: "Esc", action: "Leave" },
];

export function toolById(id: ToolId): ToolDef {
    return TOOLS.find((t) => t.id === id)!;
}

/** The modal tool a letter arms, whatever its case. */
export function toolForKey(key: string): ToolDef | undefined {
    const k = key.toUpperCase();
    return TOOLS.find((t) => t.kind === "modal" && t.key === k);
}

/** The `layout.hide` name of the Layers section a tool works in; hiding the section hides the tool. */
const HIDDEN_BY: Partial<Record<ToolId, string>> = {
    distance: "Measure",
    // ASSUMPTION: the circle is a Measure tool, so a task hiding Measure hides it too.
    circle: "Measure",
    brush: "Segmentation",
    polygon: "Segmentation",
    enhance: "Segmentation",
    etdrs: "ETDRS",
    point: "Registration",
};

/** The tools a task's `layout.hide` takes away: off the rail, and their keys do nothing. */
export function hiddenTools(hide: readonly string[]): ToolId[] {
    return TOOLS.filter((t) => {
        const name = HIDDEN_BY[t.id];
        return name !== undefined && hide.includes(name);
    }).map((t) => t.id);
}
