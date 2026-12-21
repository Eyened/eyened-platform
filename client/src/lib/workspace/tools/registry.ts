/** Every palette tool once: the palette, tooltips, keys, the options bar and Help read it. */

import AreaCustom from "carbon-icons-svelte/lib/AreaCustom.svelte";
import CenterSquare from "carbon-icons-svelte/lib/CenterSquare.svelte";
import Cursor from "carbon-icons-svelte/lib/Cursor_1.svelte";
import ImageCopy from "carbon-icons-svelte/lib/ImageCopy.svelte";
import MagicWand from "carbon-icons-svelte/lib/MagicWand.svelte";
import PaintBrush from "carbon-icons-svelte/lib/PaintBrush.svelte";
import Ruler from "carbon-icons-svelte/lib/Ruler.svelte";
import ShapeJoin from "carbon-icons-svelte/lib/ShapeJoin.svelte";
import Target from "carbon-icons-svelte/lib/Target.svelte";
import WatsonHealthCircleMeasurement from "carbon-icons-svelte/lib/WatsonHealthCircleMeasurement.svelte";
import WatsonHealthContourDraw from "carbon-icons-svelte/lib/WatsonHealthContourDraw.svelte";
import ZoomIn from "carbon-icons-svelte/lib/ZoomIn.svelte";
import ZoomReset from "carbon-icons-svelte/lib/ZoomReset.svelte";
import type { Component } from "svelte";
import { cantPlaceGridReason } from "$lib/layers/cantPlaceGrid";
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
    | "segment"
    | "registration"
    | "blend"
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
    /** The options bar's second row while the tool can act: what it can do at any time. An action has none, Segment's comes from its method, and the ETDRS grid always has an instruction there. */
    tip?: string;
    /** Why the tool can't act in a viewport while it is armed, or null when it can; a tool without this always can. The options bar, the pointer and the viewport's note all show it. Read it through `Workspace.cantActReason`. */
    cantAct?: (layers: LayersTarget) => string | null;
    /** The registration view has no use for this tool, so it can't be armed there. Read it through `Workspace.cantArmReason`. */
    offInRegistrationView?: true;
    /** The Keys popover's rows for keys and gestures that have no button; empty when there are none. */
    keys: readonly KeyRow[];
}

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
        cantAct: (layers) =>
            layers.scale ? null : "This image has no scale. Pick one in Scale.",
        offInRegistrationView: true,
        keys: [],
    },
    {
        id: "segment",
        name: "Segment",
        key: "S",
        group: "Make",
        kind: "modal",
        icon: WatsonHealthContourDraw,
        does: "Paints into or erases from a segmentation",
        cantAct: (layers) => layers.drawTarget.reason,
        offInRegistrationView: true,
        keys: [
            { keys: "B", action: "Brush: paint or erase as you drag" },
            {
                keys: "L",
                action: "Polygon: paint or erase the area you drag round",
            },
            {
                keys: "E",
                action: "Enhance: raise or lower a probability segmentation",
            },
            { keys: "Hold Space", action: "Draw at the pointer" },
            {
                keys: "X",
                action: "Paint / Erase, or Increase / Decrease",
            },
            { keys: "I", action: "Pick the feature under the pointer" },
        ],
    },
    // ASSUMPTION: one key text for every platform, as the ⌘Z / Ctrl+Z shortcuts do.
    // In the grid R only opens its list; it places points in the registration view.
    {
        id: "registration",
        name: "Registration",
        key: "R",
        group: "Make",
        kind: "modal",
        icon: ShapeJoin,
        does: "Opens the registration view",
        tip: "Click to place a point · drag a point to move it",
        cantAct: (layers) => layers.pointTarget.reason,
        keys: [
            { keys: "Click", action: "Place a point" },
            { keys: "Drag a point", action: "Move it" },
            { keys: "Click a point", action: "Go to its pair" },
            { keys: "⌘ / Ctrl-click", action: "Place on top of a point" },
            {
                keys: "Enter, arrows, Space, Tab",
                action: "Place a pair with the keyboard cursor: Space in one image, Tab to the other, Space at the same spot",
            },
            {
                keys: "⌘ / Ctrl+Space",
                action: "Place on top of a point with the keyboard cursor",
            },
            { keys: "‹ / ›, [ / ]", action: "Previous / next pair" },
            { keys: "Del", action: "Delete pair" },
            { keys: "Esc", action: "Take back the half pair's point" },
        ],
    },
    // ASSUMPTION: no key.
    // Armed only while its list is open; a pick makes the blend and arms the Cursor.
    {
        id: "blend",
        name: "Blend",
        key: null,
        group: "Make",
        kind: "modal",
        icon: ImageCopy,
        does: "Draws another image of this eye into the viewport",
        offInRegistrationView: true,
        keys: [],
    },
    {
        id: "etdrs",
        name: "ETDRS grid",
        key: "G",
        group: "Make",
        kind: "modal",
        icon: Target,
        does: "Makes a new grid; click the fovea, then the disc edge",
        cantAct: ({ viewerContext, gridDraft }) =>
            cantPlaceGridReason({
                is3D: viewerContext.image.is3D,
                saving: gridDraft.saving,
            }),
        offInRegistrationView: true,
        keys: [
            { keys: "Click, then click", action: "Fovea, then disc edge" },
            {
                keys: "Drag the fovea",
                action: "Move it, before the disc edge is placed",
            },
            { keys: "Hold Space", action: "Press at the pointer" },
            {
                keys: "Enter, arrows, Space",
                action: "Place with the keyboard cursor",
            },
        ],
    },
];

export const GROUPS: readonly ToolGroup[] = [
    "Cursor",
    "View",
    "Measure",
    "Make",
];

/** How Segment draws. */
export type SegmentMethod = "brush" | "polygon" | "enhance";

export interface MethodDef {
    id: SegmentMethod;
    name: string;
    /** Arms Segment with this method. */
    key: string;
    icon: Component;
    /** What a drag does now, per option of Paint / Erase or Increase / Decrease: the start of the options bar's second row while Segment can act. */
    drag: { add: string; remove: string };
    /** The keys that follow it there. */
    tip: string;
}

/** Segment's methods, in the order of the options bar's switch. */
export const METHODS: readonly MethodDef[] = [
    {
        id: "brush",
        name: "Brush",
        key: "B",
        icon: PaintBrush,
        drag: { add: "Drag to paint", remove: "Drag to erase" },
        tip: "X switches Paint and Erase · [ ] or Alt + wheel sizes the brush",
    },
    {
        id: "polygon",
        name: "Polygon",
        key: "L",
        icon: AreaCustom,
        drag: {
            add: "Drag round an area to fill it",
            remove: "Drag round an area to erase it",
        },
        tip: "X switches Paint and Erase · Esc drops the outline",
    },
    {
        id: "enhance",
        name: "Enhance",
        key: "E",
        icon: MagicWand,
        drag: {
            add: "Drag to increase the values",
            remove: "Drag to decrease the values",
        },
        tip: "X switches Increase and Decrease · [ ] or Alt + wheel sizes the brush",
    },
];

/** Keys that work with every tool. */
export const ANY_TOOL_KEYS: readonly KeyRow[] = [
    { keys: "Shift+drag", action: "Pan" },
    { keys: "Wheel", action: "Step slices" },
    { keys: "Shift+wheel", action: "Zoom" },
    { keys: "Enter", action: "Keyboard cursor" },
    { keys: "Hold H", action: "Hide overlays" },
    { keys: "O", action: "Localizer lines" },
    {
        keys: "Del",
        action: "Delete or Remove on the options bar, when it shows one",
    },
    {
        keys: "[ / ]",
        action: "‹ / › on the options bar, when it shows them: the previous / next size, point or pair",
    },
    {
        keys: "Esc",
        action: "Take back one step: cancel, back to the Cursor, deselect, leave the registration view",
    },
];

/** Listed in place of the tool's keys while the keyboard cursor is on. */
export const KEYBOARD_CURSOR_KEYS: readonly KeyRow[] = [
    { keys: "Arrows", action: "Move" },
    { keys: "Shift+arrows", action: "Move 10 px" },
    { keys: "Space", action: "Click" },
    { keys: "Hold Space + arrows", action: "Drag" },
    { keys: "⌘ / Ctrl+Space", action: "⌘ / Ctrl-click" },
    { keys: "Esc", action: "Leave" },
];

/** An armed form point field's keys. It is no rail tool, so the options bar lists these in place of a tool's. */
export const FORM_POINT_KEYS: readonly KeyRow[] = [
    { keys: "Click", action: "Place a point" },
    { keys: "Drag a point", action: "Move it" },
    { keys: "Click a point", action: "Cycle its grade" },
    { keys: "⌘ / Ctrl-click", action: "Place on top of a point" },
];

export function toolById(id: ToolId): ToolDef {
    return TOOLS.find((t) => t.id === id)!;
}

/** The modal tool a letter arms, whatever its case. */
export function toolForKey(key: string): ToolDef | undefined {
    const k = key.toUpperCase();
    return TOOLS.find((t) => t.kind === "modal" && t.key === k);
}

/** The method a letter arms Segment with, whatever its case. */
export function methodForKey(key: string): SegmentMethod | undefined {
    const k = key.toUpperCase();
    return METHODS.find((m) => m.key === k)?.id;
}

/** The `layout.hide` name of the Layers section a tool works in; hiding the section hides the tool. */
const HIDDEN_BY: Partial<Record<ToolId, string>> = {
    distance: "Measure",
    // ASSUMPTION: the circle is a Measure tool, so a task hiding Measure hides it too.
    circle: "Measure",
    segment: "Segmentation",
    etdrs: "ETDRS",
    registration: "Registration",
    // A blend needs a registration.
    blend: "Registration",
};

/** The tools a task's `layout.hide` takes away: off the rail, and their keys do nothing. */
export function hiddenTools(hide: readonly string[]): ToolId[] {
    return TOOLS.filter((t) => {
        const name = HIDDEN_BY[t.id];
        return name !== undefined && hide.includes(name);
    }).map((t) => t.id);
}
