import { ProbabilityMask } from "$lib/webgl/mask.svelte";
import type { SegmentationItem } from "$lib/webgl/segmentationItem.svelte";
import type { ViewerContext } from "../viewerContext.svelte";
import { BrushTool } from "./Brush";

/** Raises a probability segmentation under the brush while held, or lowers it with X. */
export class EnhanceTool extends BrushTool {
    private drawInterval: ReturnType<typeof setInterval> | undefined;

    startDraw(viewerContext: ViewerContext) {
        const state =
            this.segmentationContext.segmentationItem?.getSegmentationState(
                viewerContext.index,
                true,
            );
        const mask = state?.mask;
        // The options bar already says why when the target is not a probability segmentation.
        if (!(mask instanceof ProbabilityMask)) return;
        // Esc and undo go back to the loaded slice, so nothing is written before it is there; a failed load just skips it.
        let loaded = false;
        void state?.loaded.then(
            () => {
                state.ensureInitialCheckpoint();
                loaded = true;
            },
            () => {},
        );
        this.stroke = { mode: this.nextMode(), size: this.size };
        this.setDrawing(true);
        this.drawInterval = setInterval(() => {
            if (!loaded || !this.lastPosition || !this.stroke) return;
            const { rx, ry } = this.imageBrushRadiiToSegmentation(
                this.lastPosition,
            );
            mask.drawEnhance({
                radiusX: rx,
                radiusY: ry,
                hardness: this.view.paint.hardness,
                pressure: this.view.paint.pressure,
                erase: this.stroke.mode === "erase",
                point: this.lastPosition,
            });
        }, 1000 / 30); // 30 times per second
    }

    endDraw(viewerContext: ViewerContext) {
        this.finish((item) =>
            item.draw(viewerContext.index, null as never, {}),
        );
    }

    /** Enhance writes while held, so Esc puts the pixels back. */
    protected dropStroke(viewerContext: ViewerContext) {
        this.finish((item) => item.dropStroke(viewerContext.index));
    }

    private finish(write: (item: SegmentationItem) => Promise<void>) {
        this.setDrawing(false);
        this.stroke = undefined;
        if (!this.drawInterval) return;
        clearInterval(this.drawInterval);
        this.drawInterval = undefined;
        const item = this.segmentationContext.segmentationItem;
        if (!item) return;
        write(item)
            .then(() => this.report(null))
            .catch((error) => {
                console.error(error);
                // The item drawn on, not whatever is selected when the draw fails.
                this.report(
                    `Couldn't draw on ${item.segmentation.feature.name}`,
                );
            });
    }
}
