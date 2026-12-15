import type { PointMarkerStyle } from "$lib/config/clientDefaults";
import {
    cycleEnumExtra,
    deletePointAt,
    movePointAt,
    placePoint,
    placePointAt,
} from "$lib/forms/pointMutations";
import type {
    ImagePoint,
    PointCardinality,
    PointCoordinateSpace,
    PointEnumExtra,
    PointList,
} from "$lib/forms/pointSchema";
import { canPlaceOnViewer } from "$lib/forms/pointSchema";
import type { Position2D } from "$lib/types";
import type { RenderTarget } from "$lib/webgl/types";
import type { Overlay, ToolName, ViewerEvent } from "../viewer-utils";
import { CursorPriority, type ViewerContext } from "../viewerContext.svelte";
import { cased, casedText } from "../overlays/casing";
import { MIN_HIT_PX, type Handle } from "./canvasObjects";

const defaultStroke = "rgba(0, 255, 0, 1)";
const fillStyle = "rgba(255, 255, 255, 0.6)";
/** Viewer-pixel movement before a press on a point becomes a drag. */
export const CLICK_DRAG_THRESHOLD_PX = 4;

export type PointToolOptions = {
    canEdit?: boolean;
    label?: string;
    pointStyle?: PointMarkerStyle;
    radius?: number;
    color?: string;
    /** Default `list`. `single` → empty click replaces the sole point. */
    cardinality?: PointCardinality;
    /**
     * Registration lists: empty click fills first null; mid-list delete → null.
     * Ignored when `placementIndex` is set (fixed-slot / ETDRS mode).
     */
    sparse?: boolean;
    /**
     * When set, gates placement and index injection from schema shape.
     * Omit for legacy callers (allow all viewers; inject index on 3D / `_proj`).
     * - enface2d: reject volumes; never write index
     * - volume: reject non-volumes; always write numeric index
     * - oct: allow all; index number / null / omit by viewer kind
     */
    coordinateSpace?: PointCoordinateSpace;
    slotLabels?: readonly string[];
    enumExtras?: readonly PointEnumExtra[];
    /**
     * Viewer-pixel movement before a press on an existing point becomes a drag.
     * A shorter move stays a click and can cycle a grade. Default 4.
     * Registration passes 0 so a short move still drags.
     */
    dragThresholdPx?: number;
    /**
     * Fired after every local mutation of `points` (including drag moves).
     * Use for in-memory / UI sync. Prefer `onPersist` for server writes.
     */
    onChange?: (points: PointList) => void;
    /**
     * Fired when an edit is finished (pointerup after place/drag, delete, enum).
     * Use for server persistence — not called on every pointermove.
     */
    onPersist?: (points: PointList) => void;
};

/** Sets the point's B-scan and centres it at 100 %. */
export function goToPoint(
    point: ImagePoint,
    viewerContext: ViewerContext,
): void {
    if (typeof point.index === "number") viewerContext.setIndex(point.index);
    const w = viewerContext.viewerSize.width;
    viewerContext.focusPoint(point.x, point.y, viewerContext.image.width / w);
}

/**
 * Viewer overlay that edits an in-memory point list.
 * FormAnnotation / schema storage stay outside — sync via `onChange` + assigning `points`.
 */
export class PointTool implements Overlay {
    /** Observable point list. Assign to load; mutations go through tool methods. */
    points: PointList = $state([]);

    /**
     * When set (Place ETDRS), an empty click writes this index. Only the caller changes it, never a click.
     * When `undefined` (Registration / free lists), an empty click appends or fills the first null.
     */
    placementIndex: number | undefined = $state(undefined);

    /** The point Delete and the stepper act on: the last placed, pressed or stepped one. */
    // ASSUMPTION: placing or pressing a point makes it current too, so a wrong point can be deleted at once.
    current: number | undefined = $state(undefined);

    private activePointIndex: number | undefined;
    private hoverPointIndex: number | undefined;
    /** Press started on an existing point (not a placement). Click cycles its grade. */
    private pressedExisting = false;
    /**
     * Image position of the point and the cursor when the drag started.
     * Later moves add the cursor delta to that point, so a grab away from
     * the marker centre does not jump.
     */
    private dragAnchor:
        | { cursorX: number; cursorY: number; x: number; y: number }
        | undefined;
    /** Viewer position where the press on an existing point started. */
    private pressOrigin: Position2D | undefined;
    private dragged = false;

    toolName: ToolName = "point";
    name: string = "Point";

    private readonly canEdit: boolean;
    private readonly pointStyle: PointMarkerStyle;
    private readonly radius: number;
    private readonly color: string;
    private readonly cardinality: PointCardinality;
    private readonly sparse: boolean;
    private readonly coordinateSpace: PointCoordinateSpace | undefined;
    private readonly slotLabels: readonly string[] | undefined;
    private readonly enumExtras: readonly PointEnumExtra[];
    private readonly onChange: ((points: PointList) => void) | undefined;
    private readonly onPersist: ((points: PointList) => void) | undefined;
    private readonly dragThresholdPx: number;
    /** True while a place/drag gesture may need a persist on pointerup. */
    private persistOnRelease = false;
    /** The points before this press; undefined between presses. */
    private before: PointList | undefined;

    constructor(options: PointToolOptions = {}) {
        this.canEdit = options.canEdit ?? true;
        this.pointStyle = options.pointStyle ?? "circle";
        this.radius = options.radius ?? 12;
        this.color = options.color ?? defaultStroke;
        this.name = options.label || "Point";
        this.cardinality = options.cardinality ?? "list";
        this.sparse = options.sparse ?? false;
        this.coordinateSpace = options.coordinateSpace;
        this.slotLabels = options.slotLabels;
        this.enumExtras = options.enumExtras ?? [];
        this.onChange = options.onChange;
        this.onPersist = options.onPersist;
        this.dragThresholdPx =
            options.dragThresholdPx ?? CLICK_DRAG_THRESHOLD_PX;
    }

    /** The tool goes away: a point in mid-drag stays where it is, saved. */
    destroy() {
        if (!this.persistOnRelease) return;
        this.persistOnRelease = false;
        this.onPersist?.(this.points);
    }

    /** Replaces the list and reports it; only with `persist` does it reach the server. The Cursor moves points through it, also while `canEdit` is false. */
    setPoints(next: PointList, opts?: { persist?: boolean }) {
        this.points = next;
        this.onChange?.(next);
        if (opts?.persist) {
            this.onPersist?.(next);
            this.persistOnRelease = false;
        }
    }

    placeAtCursor(
        viewerContext: ViewerContext,
        cursor: Position2D,
        slot?: number,
        /** When false, the new point stays put (Ctrl-click stack). */
        drag = true,
    ) {
        if (!this.canEdit) return;
        if (this.coordinateSpace) {
            const gate = canPlaceOnViewer(
                this.coordinateSpace,
                viewerContext.image,
            );
            // The tool bar says why; a click here does nothing.
            if (!gate.ok) return;
        }
        const position = viewerContext.viewerToImageCoordinates(cursor);
        const before = this.points;
        const targetSlot = slot ?? this.placementIndex;
        const indexOpts = this.placeIndexOptions(viewerContext);
        const placeOptions =
            indexOpts || this.enumExtras.length > 0
                ? { ...indexOpts, enumExtras: this.enumExtras }
                : undefined;

        const after =
            targetSlot !== undefined
                ? placePointAt(before, targetSlot, position, placeOptions)
                : placePoint(
                      before,
                      position,
                      this.cardinality,
                      this.sparse,
                      placeOptions,
                  );

        let newIndex = targetSlot;
        if (newIndex === undefined) {
            newIndex = after.findIndex(
                (p, i) => p && (!before[i] || before[i] !== p),
            );
            if (newIndex < 0) newIndex = Math.max(0, after.length - 1);
        }

        this.before = before;
        this.setPoints(after);
        this.current = newIndex;
        this.pressedExisting = false;
        const placed = after[newIndex];
        this.dragAnchor = placed
            ? {
                  cursorX: position.x,
                  cursorY: position.y,
                  x: placed.x,
                  y: placed.y,
              }
            : undefined;
        this.persistOnRelease = true;
        if (drag) {
            this.beginDrag(viewerContext, newIndex);
        } else {
            this.activePointIndex = undefined;
            this.dragged = false;
        }
    }

    private placeIndexOptions(
        viewerContext: ViewerContext,
    ): { index: number | null } | undefined {
        // enface2d: never store index. volume: always a B-scan index (gated).
        if (this.coordinateSpace === "enface2d") return undefined;
        const { image } = viewerContext;
        if (image.is3D) return { index: viewerContext.index };
        if (this.coordinateSpace === "volume") return undefined;
        // oct (both): null on enface *_proj; omit on plain 2D.
        if (image.image_id.endsWith("_proj")) return { index: null };
        return undefined;
    }

    private visibleOnSlice(
        pt: ImagePoint,
        viewerContext: ViewerContext,
    ): boolean {
        const { image } = viewerContext;
        if (image.is3D) {
            return (
                typeof pt.index === "number" && pt.index === viewerContext.index
            );
        }
        if (image.image_id.endsWith("_proj")) {
            return pt.index == null;
        }
        return typeof pt.index !== "number";
    }

    private beginDrag(viewerContext: ViewerContext, index: number) {
        this.activePointIndex = index;
        this.hoverPointIndex = index;
        viewerContext.claimCursor("grabbing", CursorPriority.Drag);
    }

    private endDrag(viewerContext: ViewerContext, cursor: Position2D) {
        const wasDragging = this.activePointIndex !== undefined;
        this.before = undefined;
        this.activePointIndex = undefined;
        this.dragAnchor = undefined;
        this.pressOrigin = undefined;
        this.hoverPointIndex = this.findHit(cursor, viewerContext);
        if (wasDragging) viewerContext.resetCursor();
        if (this.persistOnRelease) {
            this.onPersist?.(this.points);
            this.persistOnRelease = false;
        }
    }

    /** Takes back a point placed or dragged by this press. */
    cancel(viewerContext: ViewerContext): boolean {
        const { before } = this;
        if (!before) return false;
        this.setPoints(before);
        this.before = undefined;
        this.activePointIndex = undefined;
        this.hoverPointIndex = undefined;
        this.dragAnchor = undefined;
        this.pressOrigin = undefined;
        this.pressedExisting = false;
        this.persistOnRelease = false;
        viewerContext.resetCursor();
        return true;
    }

    keyup(e: ViewerEvent<KeyboardEvent>) {
        if (e.event.code === "Space" && this.activePointIndex !== undefined)
            this.endDrag(e.viewerContext, e.cursor);
    }

    /** Losing focus mid-drag saves the point where it is. */
    blur(e: ViewerEvent<FocusEvent>) {
        if (this.activePointIndex !== undefined)
            this.endDrag(e.viewerContext, e.cursor);
    }

    keydown(e: ViewerEvent<KeyboardEvent>) {
        if (!this.canEdit) return;
        const { event, viewerContext, cursor } = e;
        // Space and Del act at the pointer, so only in the viewport the pointer is over.
        if (event.code === "Space" && this.placementIndex !== undefined) {
            event.preventDefault();
            if (
                !event.repeat &&
                viewerContext.active &&
                this.activePointIndex === undefined
            )
                this.placeAtCursor(viewerContext, cursor);
            return;
        }
        if (
            (event.key === "Delete" || event.key === "Backspace") &&
            viewerContext.active
        )
            this.deleteAt(viewerContext, cursor);
    }

    /** True when the bar's Delete has a point to remove. */
    get hasCurrent(): boolean {
        const index = this.placementIndex ?? this.current;
        return index !== undefined && !!this.points[index];
    }

    /** Removes the point under the cursor, if any. */
    private deleteAt(viewerContext: ViewerContext, cursor: Position2D): void {
        const hit = this.findHit(cursor, viewerContext);
        if (hit !== undefined) this.deleteIndex(hit);
    }

    /** Removes the current point; in a fixed slot, the slot's point. */
    deleteCurrent(): void {
        if (this.hasCurrent)
            this.deleteIndex(this.placementIndex ?? this.current!);
    }

    private deleteIndex(index: number) {
        if (!this.canEdit) return;
        const useNullDelete = this.sparse || this.placementIndex !== undefined;
        this.setPoints(deletePointAt(this.points, index, useNullDelete), {
            persist: true,
        });
        this.current = undefined;
        this.hoverPointIndex = undefined;
    }

    /** Goes to the previous or next placed point and stops at the ends: sets its B-scan, centres it at 100 % and makes it current. */
    step(delta: 1 | -1, viewerContext: ViewerContext): void {
        const from = this.current ?? (delta > 0 ? -1 : this.points.length);
        for (
            let i = from + delta;
            i >= 0 && i < this.points.length;
            i += delta
        ) {
            const point = this.points[i];
            if (!point) continue;
            this.current = i;
            goToPoint(point, viewerContext);
            return;
        }
    }

    /** Advance the first enum extra. An unset grade becomes the first value. */
    private cycleGradeAt(index: number | undefined) {
        if (index === undefined) return;
        const point = this.points[index];
        if (!point) return;
        const extra = this.enumExtras[0];
        if (!extra) return;
        const points = [...this.points];
        points[index] = cycleEnumExtra(point, extra.key, extra.values);
        this.setPoints(points, { persist: true });
    }

    private pointerMoved(cursor: Position2D): boolean {
        if (!this.pressOrigin) return false;
        const dx = cursor.x - this.pressOrigin.x;
        const dy = cursor.y - this.pressOrigin.y;
        return dx * dx + dy * dy > this.dragThresholdPx ** 2;
    }

    private applyDrag(viewerContext: ViewerContext, cursor: Position2D) {
        const anchor = this.dragAnchor;
        if (this.activePointIndex === undefined || !anchor) return;
        const image = viewerContext.viewerToImageCoordinates(cursor);
        const dx = image.x - anchor.cursorX;
        const dy = image.y - anchor.cursorY;
        if (dx === 0 && dy === 0) return;
        this.setPoints(
            movePointAt(this.points, this.activePointIndex, {
                x: anchor.x + dx,
                y: anchor.y + dy,
            }),
        );
        this.persistOnRelease = true;
        this.dragged = true;
        viewerContext.claimCursor("grabbing", CursorPriority.Drag);
    }

    pointerdown(pointerEvent: ViewerEvent<PointerEvent>) {
        const { event, viewerContext, cursor } = pointerEvent;
        if (event.shiftKey) return;
        if (!this.canEdit) return;

        if (event.button === 0) {
            // Ctrl-click (⌘-click on a Mac) places even when the cursor is on a marker,
            // so list points can share a spot closer than the hit radius. No cycle, no drag.
            if (
                (event.ctrlKey || event.metaKey) &&
                this.cardinality === "list" &&
                this.placementIndex === undefined
            ) {
                this.placeAtCursor(viewerContext, cursor, undefined, false);
                return;
            }
            const hit = this.findHit(cursor, viewerContext);
            if (hit !== undefined) {
                this.current = hit;
                this.before = this.points;
                this.pressOrigin = { x: cursor.x, y: cursor.y };
                const point = this.points[hit];
                const image = viewerContext.viewerToImageCoordinates(cursor);
                this.dragAnchor = point
                    ? {
                          cursorX: image.x,
                          cursorY: image.y,
                          x: point.x,
                          y: point.y,
                      }
                    : undefined;
                this.pressedExisting = true;
                this.dragged = false;
                this.persistOnRelease = true;
                this.beginDrag(viewerContext, hit);
                return;
            }
            this.placeAtCursor(viewerContext, cursor);
        }
    }

    pointerup(pointerEvent: ViewerEvent<PointerEvent>) {
        const { event, viewerContext, cursor } = pointerEvent;
        if (event.shiftKey) return;

        if (!this.canEdit) {
            this.endDrag(viewerContext, cursor);
            return;
        }

        if (
            event.button === 0 &&
            this.pressedExisting &&
            !this.dragged &&
            this.activePointIndex !== undefined
        ) {
            if (this.pointerMoved(cursor)) {
                this.applyDrag(viewerContext, cursor);
            }
            if (!this.dragged) this.cycleGradeAt(this.activePointIndex);
        }

        this.pressedExisting = false;
        this.endDrag(viewerContext, cursor);
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        const { cursor, viewerContext } = e;

        if (this.activePointIndex !== undefined && this.canEdit) {
            // Hold still on a graded point: pointerup cycles instead of moving.
            if (this.pressedExisting && !this.pointerMoved(cursor)) return;
            this.applyDrag(viewerContext, cursor);
        } else {
            this.hoverPointIndex = this.findHit(cursor, viewerContext);
        }
    }

    repaint(viewerContext: ViewerContext, _renderTarget: RenderTarget) {
        const points = this.points;
        const highlightIndex = this.activePointIndex ?? this.hoverPointIndex;
        const { context2D } = viewerContext;

        context2D.strokeStyle = this.color;
        context2D.fillStyle = this.color;
        context2D.font = "16px sans-serif";

        const r = this.radius;
        const showIndex = this.cardinality === "list" || this.sparse;

        for (const [index, pt] of points.entries()) {
            if (!pt) continue;
            if (!this.visibleOnSlice(pt, viewerContext)) continue;
            context2D.lineWidth =
                index === (this.placementIndex ?? this.current) ? 2 : 1.25;
            const p = viewerContext.imageToViewerCoordinates(pt);
            this.strokeMarker(context2D, p, r);

            let label = this.slotLabels?.[index];
            if (!label) {
                const extraLabel = this.extraLabel(pt);
                if (showIndex) {
                    label = extraLabel
                        ? `${index + 1}:${extraLabel}`
                        : `${index + 1}`;
                } else {
                    // Single: extra if set, else field title (this.name).
                    label = extraLabel ?? this.name;
                }
            }
            if (label) {
                casedText(context2D, label, p.x + r, p.y + r + 12);
            }
        }

        context2D.fillStyle = fillStyle;
        if (highlightIndex !== undefined) {
            const highlightPoint = points[highlightIndex];
            if (
                highlightPoint &&
                this.visibleOnSlice(highlightPoint, viewerContext)
            ) {
                const p =
                    viewerContext.imageToViewerCoordinates(highlightPoint);
                this.fillMarker(context2D, p, r);
            }
        }
        if (this.activePointIndex !== undefined) {
            viewerContext.claimCursor("grabbing", CursorPriority.Drag);
        }
    }

    private extraLabel(pt: ImagePoint): string | undefined {
        for (const extra of this.enumExtras) {
            const v = pt[extra.key];
            if (typeof v === "string" && v.length > 0) return v;
        }
        for (const [key, v] of Object.entries(pt)) {
            if (key === "x" || key === "y" || key === "index") continue;
            if (this.enumExtras.some((e) => e.key === key)) continue;
            if (typeof v === "string" && v.length > 0) return v;
        }
    }

    private strokeMarker(
        ctx: CanvasRenderingContext2D,
        p: Position2D,
        r: number,
    ) {
        if (this.pointStyle === "rect") {
            cased(ctx, () => ctx.strokeRect(p.x - r, p.y - r, 2 * r, 2 * r));
            return;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
        if (this.pointStyle === "cross") {
            ctx.moveTo(p.x - r, p.y);
            ctx.lineTo(p.x + r, p.y);
            ctx.moveTo(p.x, p.y - r);
            ctx.lineTo(p.x, p.y + r);
        }
        cased(ctx, () => ctx.stroke());
    }

    private fillMarker(
        ctx: CanvasRenderingContext2D,
        p: Position2D,
        r: number,
    ) {
        if (this.pointStyle === "rect") {
            ctx.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
            return;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
        ctx.fill();
    }

    /** The nearest point under the cursor. */
    private findHit(
        cursor: Position2D,
        viewerContext: ViewerContext,
    ): number | undefined {
        let nearest: number | undefined;
        let least = Infinity;
        for (const { index, at, reach } of this.handles(viewerContext)) {
            const d = Math.hypot(at.x - cursor.x, at.y - cursor.y);
            if (d >= reach || d >= least) continue;
            least = d;
            nearest = index;
        }
        return nearest;
    }

    /** A square marker is hit up to its corners. */
    private get markerReach(): number {
        return this.pointStyle === "rect"
            ? this.radius * Math.SQRT2
            : this.radius;
    }

    /** The points drawn in this viewport, for the Cursor to pick. */
    handles(viewerContext: ViewerContext): Handle[] {
        return this.points.flatMap((point, index) =>
            point && this.visibleOnSlice(point, viewerContext)
                ? [
                      {
                          index,
                          at: viewerContext.imageToViewerCoordinates(point),
                          reach: Math.max(MIN_HIT_PX, this.markerReach),
                      },
                  ]
                : [],
        );
    }
}
