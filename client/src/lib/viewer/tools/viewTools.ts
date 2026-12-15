import type { Matrix } from "$lib/matrix";
import type { Position2D } from "$lib/types";
import type { ToolId } from "$lib/workspace/tools/registry";
import { sameSelected, type Selected } from "$lib/layers/layerSelection.svelte";
import type { Overlay, ViewerEvent } from "../viewer-utils";
import { CursorPriority, type ViewerContext } from "../viewerContext.svelte";
import { paintHandles, pickObject, type CanvasObject } from "./canvasObjects";

/** Zoom factor per pixel of vertical drag. */
const ZOOM_PER_PX = 1.01;
/** Viewer pixels a press may move and still count as a click. */
const CLICK_PX = 4;

/** Shift+drag pans with any tool, so a tool leaves Shift presses and other buttons alone. */
const isToolPress = (e: ViewerEvent<PointerEvent>) =>
    e.event.button === 0 && !e.modifiers.shift;

/** What the Cursor selects among in one viewport. */
export interface CursorTarget {
    readonly selected: Selected | null;
    objects(): CanvasObject[];
    select(selected: Selected | null): void;
    /** Selects the mask at an image position; false over none. */
    selectMask(position: Position2D): boolean;
}

/** The Cursor: a drag pans this viewport and a click selects what is under it. Without a target it only pans. */
class CursorTool implements Overlay {
    private last: Position2D | null = null;
    private dragging = false;
    /** Where the pointer last was, in viewer pixels. */
    private pointer: Position2D | null = null;

    constructor(private readonly target?: CursorTarget) {}

    pointerdown(e: ViewerEvent<PointerEvent>) {
        if (!isToolPress(e)) return;
        this.last = e.cursor;
        this.dragging = false;
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        this.pointer = e.cursor;
        if (!this.last) return;
        const { shift } = e.modifiers;
        const moved = Math.hypot(
            e.cursor.x - this.last.x,
            e.cursor.y - this.last.y,
        );
        if (!this.dragging && !shift && moved < CLICK_PX) return;
        this.dragging = true;
        // With Shift down the viewport's own Shift+drag pans.
        if (!shift) e.viewerContext.pan(this.last, e.cursor);
        this.last = e.cursor;
    }

    pointerup(e: ViewerEvent<PointerEvent>) {
        if (this.last && !this.dragging) this.click(e);
        this.last = null;
    }

    private click(e: ViewerEvent<PointerEvent>) {
        const { target } = this;
        // What can't be seen can't be picked, and the selection stays.
        if (!target || e.viewerContext.hideOverlays) return;
        const picked = pickObject(target.objects(), e.cursor, target.selected);
        if (picked) target.select(picked.object.selected);
        else if (!target.selectMask(e.position)) target.select(null);
    }

    pointercancel() {
        this.last = null;
    }

    repaint(viewerContext: ViewerContext) {
        const dragging = this.last !== null && this.dragging;
        if (dragging)
            viewerContext.claimCursor("grabbing", CursorPriority.Drag);
        else viewerContext.claimCursor("grab", CursorPriority.Tool);
        if (!this.target) return;
        const { selected } = this.target;
        const objects = this.target.objects();
        const hovered =
            viewerContext.active && !dragging && this.pointer
                ? (pickObject(objects, this.pointer, selected)?.object ?? null)
                : null;
        if (hovered) viewerContext.claimCursor("pointer", CursorPriority.Hover);
        for (const object of objects)
            if (object === hovered || sameSelected(object.selected, selected))
                paintHandles(viewerContext.context2D, object);
    }
}

/** BIR zoom: drag down zooms in, drag up zooms out, about the press point. A click centres the clicked point. */
export class ZoomTool implements Overlay {
    private start: { at: Position2D; transform: Matrix } | null = null;
    private dragging = false;

    pointerdown(e: ViewerEvent<PointerEvent>) {
        if (!isToolPress(e)) return;
        this.start = { at: e.cursor, transform: e.viewerContext.transform };
        this.dragging = false;
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        if (!this.start) return;
        const { at, transform } = this.start;
        const moved = Math.hypot(e.cursor.x - at.x, e.cursor.y - at.y);
        if (!this.dragging && moved < CLICK_PX) return;
        this.dragging = true;
        const factor = Math.pow(ZOOM_PER_PX, e.cursor.y - at.y);
        e.viewerContext.transform = transform.zoom(at.x, at.y, factor);
    }

    pointerup(e: ViewerEvent<PointerEvent>) {
        if (this.start && !this.dragging) {
            const { width, height } = e.viewerContext.viewerSize;
            e.viewerContext.pan(this.start.at, {
                x: width / 2,
                y: height / 2,
            });
        }
        this.start = null;
    }

    pointercancel() {
        this.start = null;
    }

    repaint(viewerContext: ViewerContext) {
        viewerContext.claimCursor("zoom-in", CursorPriority.Tool);
    }
}

/** BIR Cross-hair: a click or drag sets the shared crosshair; hover does not while it is armed. */
export class CrosshairTool implements Overlay {
    private pressed = false;

    pointerdown(e: ViewerEvent<PointerEvent>) {
        if (!isToolPress(e)) return;
        this.pressed = true;
        this.set(e);
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        if (this.pressed) this.set(e);
    }

    pointerup() {
        this.pressed = false;
    }

    private set(e: ViewerEvent<PointerEvent>) {
        const viewer = e.viewerContext;
        if (viewer.isStripTile) return;
        viewer.registration.setPosition(viewer.image.image_id, {
            ...e.position,
            index: viewer.index,
        });
    }

    repaint(viewerContext: ViewerContext) {
        viewerContext.claimCursor("crosshair", CursorPriority.Tool);
    }
}

/** The overlay for the Cursor or an armed view tool; null for tools built elsewhere. */
export function createViewTool(
    id: ToolId | null,
    target?: CursorTarget,
): Overlay | null {
    switch (id) {
        case "cursor":
            return new CursorTool(target);
        case "zoom":
            return new ZoomTool();
        case "crosshair":
            return new CrosshairTool();
        default:
            return null;
    }
}
