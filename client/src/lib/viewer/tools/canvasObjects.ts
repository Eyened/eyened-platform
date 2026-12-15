import { AI_GRID } from "$lib/layers/gridLayers.svelte";
import { sameSelected, type Selected } from "$lib/layers/layerSelection.svelte";
import type { Position2D } from "$lib/types";
import type { LayersTarget } from "$lib/workspace/workspace.svelte";
import { cased } from "../overlays/casing";
import {
    distanceToGrid,
    isInsideGrid,
} from "../overlays/ETDRSGridItemOverlay.svelte";

/** The least radius a point or handle is hit at, so its hit area is at least 24 px. */
export const MIN_HIT_PX = 12;
/** How far from a line or ring a click still picks it. */
const STROKE_HIT_PX = 6;

/** A point of an object that can be moved on its own. */
export interface Handle {
    /** A line's start 0 and end 1, a grid's fovea 0 and disc edge 1, or a registration point's place in its list. */
    index: number;
    /** Where it is drawn, in viewer pixels. */
    at: Position2D;
    /** The radius it is hit at, in viewer pixels. */
    reach: number;
}

/** A line, grid or registration as this viewport draws it. Masks are picked by pixel instead, after these. */
export interface CanvasObject {
    selected: Selected;
    handles: Handle[];
    /** How far a point is from the object's stroke, in viewer pixels; Infinity for one without a stroke. */
    strokeDistance(p: Position2D): number;
    /** Whether a point is inside the object, for one that is moved by its inside. */
    contains(p: Position2D): boolean;
}

/** What is under the pointer: an object, and the handle when it is on one. */
export interface Picked {
    object: CanvasObject;
    handle: Handle | null;
}

const distance = (a: Position2D, b: Position2D) =>
    Math.hypot(a.x - b.x, a.y - b.y);

export function segmentDistance(
    p: Position2D,
    a: Position2D,
    b: Position2D,
): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2
        ? Math.min(
              1,
              Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2),
          )
        : 0;
    return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
}

/** The lines, grids and registration a viewport shows now, whoever made them. */
export function canvasObjects(layers: LayersTarget): CanvasObject[] {
    const { viewerContext: viewer, distance: lines, grids } = layers;
    const handles = (...points: Position2D[]): Handle[] =>
        points.map((at, index) => ({ index, at, reach: MIN_HIT_PX }));
    const { hidden } = layers.mainViewerContext;
    const objects: CanvasObject[] = [];
    for (const line of lines.lines) {
        if (line.index !== viewer.index || hidden.has(line)) continue;
        const a = viewer.imageToViewerCoordinates(line.start);
        const b = viewer.imageToViewerCoordinates(line.end);
        objects.push({
            selected: { kind: "line", line, lines },
            handles: handles(a, b),
            strokeDistance: (p) => segmentDistance(p, a, b),
            contains: () => false,
        });
    }
    for (const { key, fovea, discEdge } of grids.shownGrids()) {
        // A grid without both points draws nothing.
        if (!fovea || !discEdge) continue;
        const a = viewer.imageToViewerCoordinates(fovea);
        const b = viewer.imageToViewerCoordinates(discEdge);
        objects.push({
            selected:
                key === AI_GRID
                    ? { kind: "aiGrid" }
                    : { kind: "grid", id: key },
            handles: handles(a, b),
            strokeDistance: (p) =>
                distanceToGrid(p, a, b, grids.radiusFraction),
            contains: (p) => isInsideGrid(p, a, b, grids.radiusFraction),
        });
    }
    const { pointTool, pointTarget } = layers;
    if (pointTool && pointTarget.id !== null)
        objects.push({
            selected: { kind: "pointset", id: pointTarget.id },
            handles: pointTool.handles(viewer),
            strokeDistance: () => Infinity,
            contains: () => false,
        });
    return objects;
}

/** The object at `p`: a handle's, the selected one's first; then the selected object; then the one with the nearest stroke. Null over none. */
export function pickObject(
    objects: readonly CanvasObject[],
    p: Position2D,
    selected: Selected | null,
): Picked | null {
    const current = objects.find((o) => sameSelected(o.selected, selected));
    const handle =
        (current && nearestHandle([current], p)) ?? nearestHandle(objects, p);
    if (handle) return handle;
    const onStroke = (o: CanvasObject) => o.strokeDistance(p) <= STROKE_HIT_PX;
    if (current && (onStroke(current) || current.contains(p)))
        return { object: current, handle: null };
    const [object] = objects
        .filter(onStroke)
        .sort((a, b) => a.strokeDistance(p) - b.strokeDistance(p));
    return object ? { object, handle: null } : null;
}

// Carbon blue 50, the selection colour on the viewer's dark background.
const HANDLE_COLOUR = "#4589ff";
const HANDLE_PX = 8;

/** Draws an object's handles as squares; a registration's points are drawn already. */
export function paintHandles(
    ctx: CanvasRenderingContext2D,
    object: CanvasObject,
): void {
    if (object.selected.kind === "pointset") return;
    ctx.strokeStyle = HANDLE_COLOUR;
    ctx.fillStyle = HANDLE_COLOUR;
    ctx.lineWidth = 1;
    const half = HANDLE_PX / 2;
    for (const { at } of object.handles) {
        const x = at.x - half;
        const y = at.y - half;
        cased(ctx, () => ctx.strokeRect(x, y, HANDLE_PX, HANDLE_PX));
        ctx.fillRect(x, y, HANDLE_PX, HANDLE_PX);
    }
}

function nearestHandle(
    objects: readonly CanvasObject[],
    p: Position2D,
): Picked | null {
    let nearest: Picked | null = null;
    let least = Infinity;
    for (const object of objects)
        for (const handle of object.handles) {
            const d = distance(p, handle.at);
            if (d > handle.reach || d >= least) continue;
            least = d;
            nearest = { object, handle };
        }
    return nearest;
}
