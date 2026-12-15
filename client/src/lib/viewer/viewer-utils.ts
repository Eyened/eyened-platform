import type { Position2D } from "$lib/types";
import type { RenderTarget } from "$lib/webgl/types";
import type { ViewerContext } from "./viewerContext.svelte";

export type RenderMode =
    | "Original"
    | "Luminance"
    | "Contrast enhanced"
    | "Color balanced"
    | "CLAHE"
    | "Sharpened"
    | "Histogram matched"
    | "Red"
    | "Green"
    | "Blue";

/** Volumes / single-channel images: Original + CLAHE only. */
export const GRAYSCALE_RENDER_MODES: readonly RenderMode[] = [
    "Original",
    "CLAHE",
] as const;

/** Color fundus-style images: full preprocessing / channel menu. */
export const COLOR_RENDER_MODES: readonly RenderMode[] = [
    "Original",
    "Contrast enhanced",
    "Color balanced",
    "CLAHE",
    "Sharpened",
    "Histogram matched",
    "Luminance",
    "Red",
    "Green",
    "Blue",
] as const;

export function getAvailableRenderModes(supportsColor: boolean): RenderMode[] {
    return supportsColor
        ? [...COLOR_RENDER_MODES]
        : [...GRAYSCALE_RENDER_MODES];
}

export function isRenderModeAvailable(
    supportsColor: boolean,
    mode: RenderMode,
): boolean {
    return getAvailableRenderModes(supportsColor).includes(mode);
}

export type EnfaceProjectionMode = "off" | "binary" | "heatmap";

/** Normalized window. 0 is black, 1 is the full sample of that image. */
export type WindowLevel = { min: number; max: number };

export type BuiltinPanelName =
    | "Info"
    | "Rendering"
    | "ETDRS"
    | "Registration"
    | "Measure"
    | "Form"
    | "Segmentation"
    | "LayerSegmentation";

/** Builtin names or task-configured custom panel titles (e.g. "Grading"). */
export type PanelName = BuiltinPanelName | (string & {});

export type ToolName = "brush" | "polygon" | "AV nicking tool" | "point";

export type Dimension2D = { width: number; height: number };

export type EventName =
    | "pointerdown"
    | "pointerup"
    | "pointermove"
    | "pointerenter"
    | "pointerleave"
    | "wheel"
    | "keydown"
    | "keyup"
    | "dblclick"
    | "pointercancel"
    | "blur";

export type ViewerModifiers = {
    shift: boolean;
    ctrl: boolean;
    alt: boolean;
    meta: boolean;
};

export type ViewerWheelData = {
    deltaXPx: number;
    deltaYPx: number;
    primaryDeltaPx: number;
    zoomIntent: boolean;
};

export interface ViewerEvent<
    T extends
        | PointerEvent
        | KeyboardEvent
        | WheelEvent
        | MouseEvent
        | FocusEvent,
> {
    event: T;
    viewerContext: ViewerContext;
    cursor: Position2D;
    position: Position2D;
    modifiers: ViewerModifiers;
    wheel?: ViewerWheelData;
}

export interface ViewerEventListener {
    pointerdown?: (arg0: ViewerEvent<PointerEvent>) => any;
    pointerup?: (arg0: ViewerEvent<PointerEvent>) => any;
    pointermove?: (arg0: ViewerEvent<PointerEvent>) => any;
    pointerenter?: (arg0: ViewerEvent<PointerEvent>) => any;
    pointerleave?: (arg0: ViewerEvent<PointerEvent>) => any;
    wheel?: (arg0: ViewerEvent<WheelEvent>) => any;
    keydown?: (arg0: ViewerEvent<KeyboardEvent>) => any;
    keyup?: (arg0: ViewerEvent<KeyboardEvent>) => any;
    dblclick?: (arg0: ViewerEvent<MouseEvent>) => any;
    pointercancel?: (arg0: ViewerEvent<PointerEvent>) => void;
    blur?: (arg0: ViewerEvent<FocusEvent>) => void;
    /** Esc: puts back what is half done here and saves nothing, so the rest of the press does nothing; false when nothing is half done. */
    cancel?: (viewerContext: ViewerContext) => boolean;
}

export interface Overlay extends ViewerEventListener {
    repaint: (viewerContext: ViewerContext, renderTarget: RenderTarget) => void;
}

/** An open tooltip; Esc closes it before it does anything else. */
export const OPEN_TOOLTIP =
    '[data-slot="tooltip-content"]:not([data-state="closed"])';

/** An open popover, dropdown list or ⋯ list; a press while one is open only closes it. */
export const OPEN_FLOATING =
    '[data-slot="popover-content"], [data-slot="tag-popover"], [data-slot="select-content"], [data-slot="overflow-menu"]:not([hidden])';
