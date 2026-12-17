import type { SegmentationContext } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import type { ImageBox } from "$lib/viewer-window/panelSegmentation/segmentationRegion";
import { imageBoxFromCorners } from "$lib/viewer-window/panelSegmentation/segmentationRegion";
import type { Position2D } from "$lib/types";
import type { RenderTarget } from "$lib/webgl/types";
import type { Overlay, ViewerEvent } from "../viewer-utils";
import { CursorPriority, type ViewerContext } from "../viewerContext.svelte";
import { cased } from "../overlays/casing";
import { CLICK_PX } from "./viewTools";

/** The waiting region box: a drag draws it, or a click on one corner and then on the opposite one. Drawn, it opens the New segmentation dialog. */
export class SegmentationRegionTool implements Overlay {
    /** The first corner, in image pixels. */
    private corner: Position2D | undefined;
    /** Where the press is, in viewer pixels, and whether it set the first corner. */
    private press: { at: Position2D; first: boolean } | undefined;
    draftBox: ImageBox | undefined = undefined;

    constructor(
        private readonly viewerContext: ViewerContext,
        private readonly segmentationContext: SegmentationContext,
    ) {}

    private clear() {
        this.corner = undefined;
        this.press = undefined;
        this.draftBox = undefined;
    }

    private deactivate() {
        this.clear();
        this.segmentationContext.regionToolActive = false;
    }

    cancel() {
        if (!this.segmentationContext.regionToolActive) return false;
        this.deactivate();
        return true;
    }

    pointerdown(e: ViewerEvent<PointerEvent>) {
        const { event, cursor, position, modifiers } = e;
        if (event.button !== 0 || modifiers.alt || modifiers.shift) return;
        this.press = { at: cursor, first: !this.corner };
        this.corner ??= position;
        this.draftBox = imageBoxFromCorners(this.corner, position);
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        if (this.corner)
            this.draftBox = imageBoxFromCorners(this.corner, e.position);
    }

    pointerup(e: ViewerEvent<PointerEvent>) {
        if (!this.corner || !this.press) return;
        const { at, first } = this.press;
        this.press = undefined;
        // The first click only sets its corner; the next one ends the box.
        if (
            first &&
            Math.hypot(e.cursor.x - at.x, e.cursor.y - at.y) < CLICK_PX
        )
            return;
        const box = imageBoxFromCorners(this.corner, e.position);
        this.clear();

        const w = box.x1 - box.x0;
        const h = box.y1 - box.y0;
        if (w < 2 || h < 2) {
            return;
        }

        this.segmentationContext.createDialog = { box };
        this.deactivate();
    }

    repaint(viewerContext: ViewerContext, _renderTarget: RenderTarget) {
        viewerContext.claimCursor("crosshair", CursorPriority.Tool);
        if (!this.draftBox) return;
        const ctx = viewerContext.context2D;
        const p0 = viewerContext.imageToViewerCoordinates({
            x: this.draftBox.x0,
            y: this.draftBox.y0,
        });
        const p1 = viewerContext.imageToViewerCoordinates({
            x: this.draftBox.x1,
            y: this.draftBox.y1,
        });
        const left = Math.min(p0.x, p1.x);
        const top = Math.min(p0.y, p1.y);
        const w = Math.abs(p1.x - p0.x);
        const h = Math.abs(p1.y - p0.y);

        ctx.save();
        ctx.strokeStyle = "rgba(100, 200, 255, 0.95)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        cased(ctx, () => ctx.strokeRect(left, top, w, h));
        ctx.setLineDash([]);
        ctx.restore();
    }
}
