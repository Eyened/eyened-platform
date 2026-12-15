import type { Matrix } from "$lib/matrix";
import type { Position2D } from "$lib/types";
import type { ToolId } from "$lib/workspace/tools/registry";
import type { Overlay, ViewerEvent } from "../viewer-utils";
import { CursorPriority, type ViewerContext } from "../viewerContext.svelte";

/** Zoom factor per pixel of vertical drag. */
const ZOOM_PER_PX = 1.01;
/** Viewer pixels a press may move and still count as a click. */
const CLICK_PX = 4;

/** Shift+drag pans with any tool, so a tool leaves Shift presses and other buttons alone. */
const isToolPress = (e: ViewerEvent<PointerEvent>) =>
    e.event.button === 0 && !e.modifiers.shift;

/** The Cursor: a drag pans this viewport. */
class CursorTool implements Overlay {
    private last: Position2D | null = null;

    pointerdown(e: ViewerEvent<PointerEvent>) {
        if (isToolPress(e)) this.last = e.cursor;
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        if (!this.last) return;
        // With Shift down the viewport's own Shift+drag pans.
        if (!e.modifiers.shift) e.viewerContext.pan(this.last, e.cursor);
        this.last = e.cursor;
    }

    pointerup() {
        this.last = null;
    }

    pointercancel() {
        this.last = null;
    }

    repaint(viewerContext: ViewerContext) {
        if (this.last)
            viewerContext.claimCursor("grabbing", CursorPriority.Drag);
        else viewerContext.claimCursor("grab", CursorPriority.Tool);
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

/** The "can't edit" cursor, for a viewer that cannot take the armed tool. */
export class NoEditCursor implements Overlay {
    repaint(viewerContext: ViewerContext) {
        viewerContext.claimCursor("not-allowed", CursorPriority.Tool);
    }
}

/** The overlay for the Cursor or an armed view tool; null for tools built elsewhere. */
export function createViewTool(id: ToolId | null): Overlay | null {
    switch (id) {
        case "cursor":
            return new CursorTool();
        case "zoom":
            return new ZoomTool();
        case "crosshair":
            return new CrosshairTool();
        default:
            return null;
    }
}
