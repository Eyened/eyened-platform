import type { Position2D } from "$lib/types";
import type { ViewerEvent, ViewerEventListener } from "../viewer-utils";

/**
 * Configuration options for ZoomPan behavior
 */
interface ZoomPanOptions {
    scaleSensitivity?: number;
    lineHeightPx?: number;
}

/**
 * Controls zoom and pan functionality in the viewer
 */
export class ZoomPan implements ViewerEventListener {
    // Default values
    private readonly scaleSensitivity: number;
    private readonly LINE_HEIGHT_PX = 16;
    private lastPosition: Position2D | null = null;

    constructor(options?: ZoomPanOptions) {
        this.scaleSensitivity = options?.scaleSensitivity ?? 1.05;
    }

    /**
     * Handles pointer down events to start tracking for potential pan operations
     */
    pointerdown(e: ViewerEvent<PointerEvent>): void {
        this.lastPosition = e.cursor;
    }

    /**
     * Handles pointer up events to end pan tracking
     */
    pointerup(): void {
        this.lastPosition = null;
    }

    /**
     * Handles pointer move events for panning when shift is pressed
     */
    pointermove(e: ViewerEvent<PointerEvent>): void {
        const { cursor, modifiers } = e;
        if (!this.lastPosition) return;
        if (modifiers.shift) e.viewerContext.pan(this.lastPosition, cursor);
        // Kept up to date without Shift too, so pressing it mid-drag doesn't jump.
        this.lastPosition = cursor;
    }

    /**
     * Handles wheel events for zooming when shift is pressed
     */
    wheel(e: ViewerEvent<WheelEvent>): void {
        const { viewerContext, event, cursor, wheel } = e;

        if (!wheel?.zoomIntent) return;

        const zoomFactor = this.calculateZoomFactor(
            event,
            wheel.primaryDeltaPx,
        );
        viewerContext.zoom(cursor.x, cursor.y, zoomFactor);
    }

    /**
     * Calculates the zoom factor based on wheel event details
     */
    private calculateZoomFactor(
        event: WheelEvent,
        pixelDeltaY?: number,
    ): number {
        pixelDeltaY = pixelDeltaY ?? this.normalizeWheelDelta(event);
        const direction = -Math.sign(pixelDeltaY);
        const magnitude = 1 + Math.abs(pixelDeltaY) / 100;
        const f = direction * magnitude;

        return Math.pow(this.scaleSensitivity, f);
    }

    /**
     * Normalizes wheel delta values across different delta modes
     */
    private normalizeWheelDelta(event: WheelEvent): number {
        switch (event.deltaMode) {
            case WheelEvent.DOM_DELTA_LINE:
                return event.deltaY * this.LINE_HEIGHT_PX;
            case WheelEvent.DOM_DELTA_PAGE:
                return event.deltaY * window.innerHeight;
            default: // WheelEvent.DOM_DELTA_PIXEL or unknown
                return event.deltaY;
        }
    }
}
