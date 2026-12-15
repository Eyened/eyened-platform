import type { Overlay } from "../viewer-utils";
import type { ViewerContext } from "../viewerContext.svelte";
import type { RenderTarget } from "$lib/webgl/types";
import { casedStroke } from "../tools/segmentation";
import { cased } from "./casing";

export class CursorOverlay implements Overlay {
    lineWidth = 1;
    strokeStyle = "rgba(255,255,255,0.5)";
    opening = 10;

    name: string = "Cursor";
    annotationID: number = 0;
    crosshairLen = 10000;

    constructor() {}

    repaint(viewerContext: ViewerContext, _renderTarget: RenderTarget) {
        // The keyboard cursor's cross shows with every tool, so it never vanishes when a tool can't draw its outline.
        if (viewerContext.keyboardCursor.on)
            keyboardCross(
                viewerContext.context2D,
                viewerContext.keyboardCursor.position,
            );
        // Under the pointer the pointer is the crosshair, unless Cross-hair is armed and a click set it.
        if (
            viewerContext.active &&
            viewerContext.viewerWindowContext.viewState?.armedTool !==
                "crosshair"
        ) {
            return;
        }

        const { image, context2D, registration } = viewerContext;
        // const position = registration.pointer[image.image_id];
        const position = registration.getPosition(image.image_id);
        if (!position) return;
        // A still tile shows no crosshair; a locked B-scan shows none while the crosshair is on another slice.
        if (
            !viewerContext.followsCrosshair() &&
            (viewerContext.isStripTile ||
                position.index !== viewerContext.index)
        )
            return;

        context2D.lineWidth = this.lineWidth;
        context2D.strokeStyle = this.strokeStyle;

        if (image.is3D) {
            const p_top = viewerContext.imageToViewerCoordinates({
                x: position.x,
                y: 0,
            });
            const p_bottom = viewerContext.imageToViewerCoordinates({
                x: position.x,
                y: image.height,
            });
            const p_left = viewerContext.imageToViewerCoordinates({
                x: 0,
                y: position.y,
            });
            const p_right = viewerContext.imageToViewerCoordinates({
                x: this.crosshairLen,
                y: position.y,
            });

            context2D.beginPath();
            context2D.moveTo(p_top.x, p_top.y);
            context2D.lineTo(p_bottom.x, p_bottom.y);

            context2D.moveTo(p_left.x, p_left.y);
            context2D.lineTo(p_right.x, p_right.y);
            cased(context2D, () => context2D.stroke());
        } else {
            const p = viewerContext.imageToViewerCoordinates(position);

            const r0 = this.crosshairLen;
            const r1 = this.opening;

            context2D.beginPath();
            context2D.moveTo(p.x - r0, p.y);
            context2D.lineTo(p.x - r1, p.y);

            context2D.moveTo(p.x + r0, p.y);
            context2D.lineTo(p.x + r1, p.y);

            context2D.moveTo(p.x, p.y - r0);
            context2D.lineTo(p.x, p.y - r1);

            context2D.moveTo(p.x, p.y + r0);
            context2D.lineTo(p.x, p.y + r1);

            cased(context2D, () => context2D.stroke());
        }
    }
}

/** A cross with an open centre, cased like the brush cursor, so it shows on bright and dark images. */
function keyboardCross(
    ctx: CanvasRenderingContext2D,
    p: { x: number; y: number },
) {
    const cross = new Path2D();
    for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ]) {
        cross.moveTo(p.x + dx * 3, p.y + dy * 3);
        cross.lineTo(p.x + dx * 10, p.y + dy * 10);
    }
    casedStroke(ctx, cross, "white");
}
