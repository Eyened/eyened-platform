import type { Matrix } from "$lib/matrix";
import type { Registration } from "$lib/registration/registration.svelte";
import type { Position2D } from "$lib/types";
import type { ToolId } from "$lib/workspace/tools/registry";
import { sameSelected, type Selected } from "$lib/layers/layerSelection.svelte";
import type { Overlay, ViewerEvent } from "../viewer-utils";
import { CursorPriority, type ViewerContext } from "../viewerContext.svelte";
import {
    paintHandles,
    pickObject,
    type CanvasObject,
    type Handle,
    type Picked,
} from "./canvasObjects";
import type { ObjectMove } from "./moveObject";

/** Zoom factor per pixel of vertical drag. */
const ZOOM_PER_PX = 1.01;
/** Viewer pixels a press may move and still count as a click. */
export const CLICK_PX = 4;

/** Shift+drag pans with any tool, so a tool leaves Shift presses and other buttons alone. */
const isToolPress = (e: ViewerEvent<PointerEvent>) =>
    e.event.button === 0 && !e.modifiers.shift;

/** What the Cursor selects among in one viewport. */
export interface CursorTarget {
    readonly selected: Selected | null;
    objects(): CanvasObject[];
    /** Selects an object; `handle` is the point of it that was clicked, if any. */
    select(selected: Selected | null, handle?: Handle | null): void;
    /** Selects the mask at an image position; false over none. */
    selectMask(position: Position2D): boolean;
    /** Selects what was pressed and starts moving it; null when it can't be moved. */
    startMove(picked: Picked): ObjectMove | null;
}

/** The Cursor: a drag moves the object under it or else pans this viewport, and a click selects. Without a target it only pans. */
class CursorTool implements Overlay {
    private last: Position2D | null = null;
    private dragging = false;
    /** The object under the press, and where the press was in image pixels. */
    private pressed: { picked: Picked; from: Position2D } | null = null;
    private move: ObjectMove | null = null;
    /** The view when the press started. */
    private view: Matrix | null = null;
    /** Where the pointer last was, in viewer pixels. */
    private pointer: Position2D | null = null;

    constructor(private readonly target?: CursorTarget) {}

    pointerdown(e: ViewerEvent<PointerEvent>) {
        if (!isToolPress(e)) return;
        this.last = e.cursor;
        this.dragging = false;
        this.view = e.viewerContext.transform;
        const { target } = this;
        // What can't be seen can't be moved, so a drag on it pans.
        const picked =
            target && !e.viewerContext.hideOverlays
                ? pickObject(target.objects(), e.cursor, target.selected)
                : null;
        this.pressed = picked ? { picked, from: e.position } : null;
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        this.pointer = e.cursor;
        if (!this.last) return;
        const { shift } = e.modifiers;
        const moved = Math.hypot(
            e.cursor.x - this.last.x,
            e.cursor.y - this.last.y,
        );
        // The keyboard cursor never wobbles, so its first step already drags.
        const still = e.viewerContext.keyboardCursor.pressed
            ? moved === 0
            : moved < CLICK_PX;
        if (!this.dragging && !shift && still) return;
        // Only the start of a drag decides whether it moves an object or pans.
        if (!this.dragging && !shift && this.pressed)
            this.move = this.target!.startMove(this.pressed.picked);
        this.dragging = true;
        // With Shift down the viewport's own Shift+drag pans.
        if (!shift) {
            if (this.move) {
                const { from } = this.pressed!;
                this.move.by({
                    x: e.position.x - from.x,
                    y: e.position.y - from.y,
                });
            } else e.viewerContext.pan(this.last, e.cursor);
        }
        this.last = e.cursor;
    }

    pointerup(e: ViewerEvent<PointerEvent>) {
        if (this.last && !this.dragging) this.click(e);
        this.drop();
    }

    /** Ends the press, and a move where it is. */
    private drop() {
        this.move?.commit();
        this.move = null;
        this.last = null;
    }

    cancel(viewerContext: ViewerContext) {
        if (!this.last) return false;
        if (this.move) this.move.cancel();
        else if (this.dragging) viewerContext.transform = this.view!;
        this.move = null;
        this.last = null;
        return true;
    }

    private click(e: ViewerEvent<PointerEvent>) {
        if (e.viewerContext.refuseClick()) return;
        const { target } = this;
        // What can't be seen can't be picked, and the selection stays.
        if (!target || e.viewerContext.hideOverlays) return;
        const picked = pickObject(target.objects(), e.cursor, target.selected);
        if (picked) target.select(picked.object.selected, picked.handle);
        else if (!target.selectMask(e.position)) target.select(null);
    }

    pointercancel() {
        this.drop();
    }

    /** The release may never come, so the object is dropped where it is. */
    blur() {
        if (this.move) this.drop();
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

    cancel(viewerContext: ViewerContext) {
        if (!this.start) return false;
        if (this.dragging) viewerContext.transform = this.start.transform;
        this.start = null;
        return true;
    }

    repaint(viewerContext: ViewerContext) {
        viewerContext.claimCursor("zoom-in", CursorPriority.Tool);
    }
}

/** BIR Cross-hair: a click or drag sets the shared crosshair; hover does not while it is armed. */
export class CrosshairTool implements Overlay {
    private pressed = false;
    /** Where the cross-hair was before the press, if anywhere. */
    private before: ReturnType<Registration["getPosition"]>;

    pointerdown(e: ViewerEvent<PointerEvent>) {
        if (!isToolPress(e)) return;
        this.pressed = true;
        const { registration, image } = e.viewerContext;
        this.before = registration.getPosition(image.image_id);
        this.set(e);
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        if (this.pressed) this.set(e);
    }

    pointerup() {
        this.pressed = false;
    }

    cancel({ registration, image }: ViewerContext) {
        if (!this.pressed) return false;
        this.pressed = false;
        if (this.before) registration.setPosition(image.image_id, this.before);
        return true;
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
