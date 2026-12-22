import { Matrix } from "$lib/matrix";
import type { Position2D } from "$lib/types";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import {
    BaseImageRenderer,
    type ImageRenderer,
} from "$lib/webgl/imageRenderer";
import type { Shaders } from "$lib/webgl/shaders";
import type { RenderBounds } from "$lib/webgl/types";
import type { ImageGET } from "../../types/openapi_types";
import type { Registration } from "../registration/registration.svelte";
import type { ViewerWindowContext } from "../viewer-window/viewerWindowContext.svelte";
import { pointArming } from "$lib/forms/pointArming.svelte";
import { Keymap } from "$lib/workspace/tools/keymap";
import { ScrollOCT } from "./controls/scrollOCT";
import { UpdatePosition } from "./controls/updatePosition";
import { ZoomPan } from "./controls/zoomPan";
import { CursorOverlay } from "./overlays/CursorOverlay";
import { KeyboardCursor } from "./keyboardCursor.svelte";
import { boxToPaint, clipBox, sameBox } from "./viewportGeometry";
import { lastInputWasKeyboard } from "./lastInput";
import type { MeasureTool } from "./tools/Measure.svelte.js";
import type { AngioDisplayMode } from "./angioDisplayMode";
import type {
    EventName,
    EnfaceProjectionMode,
    Overlay,
    RenderMode,
    ViewerEvent,
    ViewerEventListener,
    WindowLevel,
} from "./viewer-utils";

export type cursorStyle =
    | "default"
    | "none"
    | "help"
    | "pointer"
    | "progress"
    | "wait"
    | "crosshair"
    | "text"
    | "vertical-text"
    | "alias"
    | "copy"
    | "move"
    | "no-drop"
    | "not-allowed"
    | "grab"
    | "grabbing"
    | "all-scroll"
    | "col-resize"
    | "row-resize"
    | "n-resize"
    | "e-resize"
    | "s-resize"
    | "w-resize"
    | "ne-resize"
    | "nw-resize"
    | "se-resize"
    | "sw-resize"
    | "ew-resize"
    | "ns-resize"
    | "nesw-resize"
    | "nwse-resize"
    | "zoom-in"
    | "zoom-out";

/** Higher wins for the current frame. Equal priority: last claim wins. */
export const CursorPriority = {
    Default: 0,
    Tool: 1,
    Hover: 2,
    Drag: 3,
    Hide: 4,
    Busy: 5,
} as const;
export type CursorPriorityLevel =
    (typeof CursorPriority)[keyof typeof CursorPriority];

/** An en-face projection's eye, and its mode, which stays while the eye is closed. */
export interface ProjectionState {
    shown: boolean;
    mode: Exclude<EnfaceProjectionMode, "off">;
}

export class ViewerContext {
    // perhaps the typing should be improved here
    // using the same interface for repaint (Overlay) and controls (ViewerEventListener)
    private overlays = new Map<symbol, ViewerEventListener | Overlay>();

    private readonly zoomPan = new ZoomPan();

    /** The view bar's Hide overlays toggle; a viewport passes its own, which outlasts this viewer. */
    hideToggle: { on: boolean } = $state({ on: false });
    /** True while H is held. */
    hideHeld = $state(false);
    renderMode: RenderMode = $state("Original");
    /** The en-face projections the user changed here, by OCT. */
    private projections: Record<string, ProjectionState> = $state.raw({});
    /** The angio flow's eye; closed shows the structural OCT. */
    angioShown: boolean = $state(false);
    /** How the angio flow shows while its eye is open. */
    angioMode: Exclude<AngioDisplayMode, "structural"> = $state("flow");
    lockScroll: boolean = $state(false);
    windowLevel: WindowLevel = $state({ min: 0, max: 1 });
    /** The image's starting W/L and stretch; the folded view bar names only what differs from them. */
    readonly defaultWindowLevel: WindowLevel;
    readonly defaultStretch: number;
    /** False under `layout.hide: ["Rendering"]`: the view bar keeps only its states, and there are no render-mode keys. */
    renderControls = true;
    /** True in the registration view's Blend: where the armed tool can't act, a drag still pans and only a click is refused. */
    pansWhenRefused = false;
    cursorStyle: cursorStyle = $state("default");
    private cursorClaimPriority = 0;
    active: boolean = $state(false);
    /** The viewport's keyboard cursor; the viewer drives it. */
    readonly keyboardCursor = new KeyboardCursor();
    /** True from a press to its release, by the pointer or the keyboard cursor. */
    pressed = false;
    updatePosition: boolean = $state(true);
    axis: 0 | 1 | 2 = $state(0);

    index = $state(0);

    viewerSize: { width: number; height: number } = $state({
        width: 100,
        height: 100,
    });
    viewingRect: DOMRect = $state(new DOMRect(0, 0, 0, 0));
    /** Set by Viewer.svelte: the viewer's box and the box its drawing is clipped to, read on every repaint. */
    measure: (() => { box: DOMRect; clip: DOMRect | null }) | null = null;

    /** The device pixel ratio the 2D canvas was sized for; overlays draw in CSS pixels under it. */
    dpr = 1;

    imageTransform: Matrix = $state(Matrix.identity);
    transform: Matrix = $state(Matrix.identity);

    stretch: number = $state(1);
    stretchMatrix = $derived(new Matrix(1, 0, 0, 0, this.stretch));

    // image coordinates (pixels) => viewer coordinates (viewer pixels)
    // takes both local image transform and viewer transform into account
    imageViewerTransform: Matrix = $derived(
        this.transform.multiply(
            this.imageTransform.multiply(this.stretchMatrix),
        ),
    );
    // viewer space to webgl clip space [-1, 1] x [-1, 1]
    scaleViewerMatrix = $derived(
        new Matrix(
            2 / this.viewerSize.width,
            0,
            -1,
            0,
            -2 / this.viewerSize.height,
            1,
        ),
    );
    // image coordinates to clip space
    webglTransform = $derived(
        this.scaleViewerMatrix.multiply(this.imageViewerTransform),
    );

    measureTool: MeasureTool | undefined;

    shaders: Shaders;

    canvas2D: HTMLCanvasElement;
    context2D: CanvasRenderingContext2D;

    imageRenderer: ImageRenderer;

    registration: Registration;

    public instance: ImageGET;

    constructor(
        public readonly image: AbstractImage,
        // public readonly registration: Registration,
        public readonly viewerWindowContext: ViewerWindowContext,
    ) {
        this.registration = viewerWindowContext.registration;
        this.instance = image.instance;

        if (image.image_id.endsWith("proj")) {
            // TODO: cleaner implementation of this
            this.axis = 1;
        }

        this.shaders = image.webgl.shaders;
        this.imageRenderer = new BaseImageRenderer(image);

        this.canvas2D = document.createElement("canvas");
        this.context2D = this.canvas2D.getContext("2d")!;

        this.windowLevel = image.displayWindow ?? { min: 0, max: 1 };
        if (image.is3D) {
            this.index = Math.round(image.depth / 2);
            if (
                image.instance.device.model == "3D OCT-1000" ||
                image.instance.device.model == "3D OCT-1000 MARK II" ||
                image.instance.device.model == "3D OCT-2000 FA Plus"
            ) {
                this.windowLevel = { min: 30 / 255, max: 225 / 255 };
            }
            // B-scan exaggeration only for axial OCT volumes (not enface stacks)
            if (
                image.orientation === "axial" &&
                image.resolution.z &&
                image.resolution.x > 0
            ) {
                this.stretch = (8 * image.resolution.y) / image.resolution.x;
            }
        }
        this.defaultWindowLevel = { ...this.windowLevel };
        this.defaultStretch = this.stretch;
        this.transform = this.getInitTransform();
        this.imageTransform = image.transform;

        if (image.is3D && image.depth > 1) {
            this.addOverlay(new ScrollOCT());
        }
        this.addOverlay(new UpdatePosition());
        this.addOverlay(this.zoomPan);
        this.addOverlay(new CursorOverlay());
        this.addOverlay(new Keymap());

        if (image.is3D && image.depth > 1) {
            const pending = this.viewerWindowContext.viewState?.peekIndex(
                this.image.image_id,
                image.depth,
            );
            // Apply pending on viewer.index only. setIndex() writes the global
            // registration pointer, which cannot hold per-viewer frames
            // (known limitation for multiple open volumes).
            this.index = pending ?? Math.round(image.depth / 2);
        } else if (image.is3D) {
            this.index = 0;
        }
    }

    setIndex(i: number) {
        const p = this.viewerWindowContext.registration.getPosition(
            this.image.image_id,
        );
        let x = 0;
        let y = 0;
        if (p) {
            x = p.x;
            y = p.y;
        }
        this.viewerWindowContext.registration.setPosition(this.image.image_id, {
            x,
            y,
            index: i,
        });
        this.index = i;
        if (this.image.is3D && this.image.depth > 1) {
            this.viewerWindowContext.viewState?.recordIndex(
                this.image.image_id,
                i,
                this.image.depth,
            );
        }
    }

    /** True for a volume of more than one slice. */
    get hasSlices(): boolean {
        return this.image.is3D && this.image.depth > 1;
    }

    /** True for a thumbnail strip tile. */
    get isStripTile(): boolean {
        return this.viewerWindowContext.topViewers.get(this.image) === this;
    }

    /** True while the grader's Lock holds this image's B-scan. */
    get sliceLocked(): boolean {
        return (
            this.viewerWindowContext.viewState?.isLocked(this.image.image_id) ??
            false
        );
    }

    /** Strip tiles follow the crosshair while tracking is on; other viewers unless locked. */
    followsCrosshair(): boolean {
        if (this.isStripTile)
            return this.viewerWindowContext.viewState?.stripTracking ?? true;
        return !this.sliceLocked;
    }

    /** Takes the crosshair's slice unless this viewer keeps its own. */
    syncIndex(): void {
        if (!this.followsCrosshair()) return;
        const p = this.viewerWindowContext.registration.getPosition(
            this.image.image_id,
        );
        if (p) this.index = p.index;
    }

    /** An OCT's en-face projection on this image: an OCT's own starts shown, one onto a linked image hidden. */
    projectionOf(octPublicId: string): ProjectionState {
        return (
            this.projections[octPublicId] ?? {
                shown: this.image.image_id.endsWith("proj"),
                mode: "binary",
            }
        );
    }

    setProjection(octPublicId: string, change: Partial<ProjectionState>): void {
        this.projections = {
            ...this.projections,
            [octPublicId]: { ...this.projectionOf(octPublicId), ...change },
        };
    }

    /** What this viewport paints of an OCT's projection. */
    projectionMode(octPublicId: string): EnfaceProjectionMode {
        const { shown, mode } = this.projectionOf(octPublicId);
        return shown ? mode : "off";
    }

    /** What an OCT with an angio flow shows; structural while the flow's eye is closed or overlays are hidden. */
    get angioDisplayMode(): AngioDisplayMode {
        return this.angioShown && !this.hideOverlays
            ? this.angioMode
            : "structural";
    }

    initTransform() {
        this.transform = this.getInitTransform();
    }

    /**
     * Takes into account image local transform and ROI to fit the image into the viewer
    
     * @returns transform that fits the image into the viewer
     */
    getInitTransform() {
        let x_min = 0;
        let x_max = this.image.width;
        let y_min = 0;
        let y_max = this.image.height;
        const instance = this.image.instance;
        if (instance.cf_roi) {
            let center;
            let cx: number;
            let cy: number;
            let min_x: number;
            let max_x: number;
            let min_y: number;
            let max_y: number;
            let radius: number;
            try {
                ({ center, radius, min_x, max_x, min_y, max_y } =
                    instance.cf_roi as any);
                [cx, cy] = center as [number, number];
                x_min = Math.max(x_min, cx - radius, min_x);
                x_max = Math.min(x_max, cx + radius, max_x);
                y_min = Math.max(y_min, cy - radius, min_y);
                y_max = Math.min(y_max, cy + radius, max_y);
            } catch (e) {
                console.warn("Error in cfROI", e);
            }
        }
        const { x: x0, y: y0 } = this.image.transform.apply({
            x: x_min,
            y: y_min,
        });
        const { x: x1, y: y1 } = this.image.transform.apply({
            x: x_max,
            y: y_max,
        });
        x_max = Math.max(x0, x1);
        x_min = Math.min(x0, x1);
        y_max = Math.max(y0, y1);
        y_min = Math.min(y0, y1);

        const w = this.viewerSize.width;
        const h = this.viewerSize.height;

        const roiWidth = x_max - x_min;
        const roiHeight = y_max - y_min;

        const scale = Math.min(w / roiWidth, h / (this.stretch * roiHeight));

        const tx = (w - scale * roiWidth) / 2 - x_min * scale;
        const ty = (h - this.stretch * scale * roiHeight) / 2 - y_min * scale;

        return Matrix.from_translate_scale(tx, ty, scale, scale);
    }

    /**
     * pan the image by the difference between old and new position in viewer coordinates
     */
    pan(oldPosition: Position2D, newPosition: Position2D) {
        this.transform = this.transform.pan(oldPosition, newPosition);
    }
    /**
     * zoom around point in viewer coordinates
     */
    zoom(x: number, y: number, factor: number) {
        this.transform = this.transform.zoom(x, y, factor);
    }
    /**
     * zoom around point in image coordinates	 *
     */
    focusPoint(x: number, y: number, scale: number) {
        const w = this.viewerSize.width;
        const h = this.viewerSize.height;
        const w_image = this.image.width;
        const h_image = this.image.height;
        const factor =
            (Math.max(w / w_image, h / h_image) * scale) / this.transform.scale;
        const p = this.imageToViewerCoordinates({ x, y });

        let transform = this.transform.pan(p, { x: w / 2, y: h / 2 });
        transform = transform.zoom(w / 2, h / 2, factor);

        this.transform = transform;
    }

    /** Centre an image point at a multiple of another viewer's scale; both show this image with the same stretch. */
    focusFrom(source: ViewerContext, x: number, y: number, factor: number) {
        const { width: w, height: h } = this.viewerSize;
        const centre = { x: w / 2, y: h / 2 };
        this.transform = source.transform
            .pan(source.imageToViewerCoordinates({ x, y }), centre)
            .zoom(centre.x, centre.y, factor);
    }

    /** No overlay draws here: the toggle is on or H is held. */
    get hideOverlays(): boolean {
        return this.hideToggle.on || this.hideHeld;
    }

    get aspectRatio() {
        return this.imageViewerTransform.aspectRatio;
    }

    imageToViewerCoordinates(pixel: Position2D): Position2D {
        return this.imageViewerTransform.apply(pixel);
    }

    /**
     * Claim the canvas cursor for this paint/event frame.
     * Highest priority wins; equal priority keeps the latest claim.
     * Applies immediately so event handlers (pointer/key) don't wait for repaint.
     *
     * Cursor is set on both the canvas and its parent (the viewer div). Pointer
     * capture is on the div, and browsers use the capture target's cursor while
     * a button is held — canvas-only updates are ignored during pointer drags.
     */
    claimCursor(style: cursorStyle, priority: CursorPriorityLevel) {
        if (priority < this.cursorClaimPriority) return;
        this.cursorClaimPriority = priority;
        this.cursorStyle = style;
        this.applyCursor(style);
    }

    /** Clear claims (e.g. when a drag ends between repaints). */
    resetCursor() {
        this.cursorClaimPriority = CursorPriority.Default;
        this.cursorStyle = "default";
        this.applyCursor("default");
    }

    /** After a mouse drag or pick, keys go back to the image. Keyboard users and open popovers keep their focus. */
    returnFocus() {
        if (
            lastInputWasKeyboard() ||
            document.activeElement?.closest("[role=dialog]")
        )
            return;
        this.focus();
    }

    /** Moves focus to this viewport's image. */
    focus() {
        this.canvas2D.parentElement?.focus();
    }

    private applyCursor(style: cursorStyle) {
        this.canvas2D.style.cursor = style;
        const parent = this.canvas2D.parentElement;
        if (parent) parent.style.cursor = style;
    }

    viewerToImageCoordinates(cursor: Position2D): Position2D {
        return this.imageViewerTransform.inverse.apply(cursor);
    }

    /** Why the armed tool can't act in this viewport; null when it can, and always for a strip tile. */
    private get cantActReason(): string | null {
        const view = this.viewerWindowContext.viewState;
        const viewport = view?.viewportOf(this);
        return viewport ? view!.cantActReason(viewport) : null;
    }

    /** True for a press or a Space the armed tool can't take here; tells the grader why when the tool would have acted on it. */
    private refuses(
        eventName: EventName,
        { event, modifiers }: ViewerEvent<PointerEvent | KeyboardEvent>,
    ): boolean {
        const { button } = event as PointerEvent;
        const { code, repeat } = event as KeyboardEvent;
        // Shift+drag pans.
        const press =
            eventName === "pointerdown" && button === 0 && !modifiers.shift;
        const space = eventName === "keydown" && code === "Space";
        if ((!press && !space) || this.cantActReason === null) return false;
        // The Cursor takes the press, and refuses it once it turns out a click.
        if (press && this.pansWhenRefused) return false;
        const view = this.viewerWindowContext.viewState!;
        // An armed form point field takes the tool's place, and has no use for Space or Alt.
        const tool = pointArming.session ? null : view.armedTool;
        const draws = tool === "segment";
        const acts = press
            ? // Alt sizes the brush.
              !(draws && modifiers.alt)
            : // A held Space works at the pointer.
              (draws || tool === "etdrs") &&
              this.active &&
              !repeat &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.altKey;
        if (acts) view.refuse(view.viewportOf(this), () => this.cantActReason);
        return true;
    }

    /** Refuses a click the armed tool can't take here, as a refused press is; false when it can. */
    refuseClick(): boolean {
        if (this.cantActReason === null) return false;
        const view = this.viewerWindowContext.viewState!;
        view.refuse(view.viewportOf(this), () => this.cantActReason);
        return true;
    }

    forwardEvent(eventName: EventName, event: ViewerEvent<any>) {
        if (eventName === "pointerdown") this.pressed = true;
        else if (eventName === "pointerup" || eventName === "pointercancel")
            this.pressed = false;
        const refused = this.refuses(eventName, event);
        for (const overlay of this.overlays.values()) {
            // Shift pressed during a refused drag still pans.
            if (refused && overlay !== this.zoomPan) continue;
            if (eventName in overlay) {
                overlay[eventName]!.bind(overlay)(event);
            }
        }
    }

    /** Esc: every tool and the keyboard cursor's held Space drop what is half done here; false when nothing was. */
    cancel(): boolean {
        let cancelled = this.keyboardCursor.cancel();
        // No pointerup follows a Space that Esc dropped.
        if (cancelled) this.pressed = false;
        for (const overlay of this.overlays.values())
            if (overlay.cancel?.(this)) cancelled = true;
        return cancelled;
    }

    /**
     * Add overlay to viewer. An overlay receives pointer events and can draw on top of the image	 *
     * @param overlay
     * @returns function that removes overlay when called
     */
    addOverlay(overlay: ViewerEventListener | Overlay) {
        for (const existing of this.overlays.values()) {
            if (existing === overlay) {
                console.warn("Overlay already added");
            }
        }
        const id = Symbol();
        this.overlays.set(id, overlay);
        return () => this.overlays.delete(id);
    }

    repaint() {
        let scissor: RenderBounds | undefined;
        if (this.measure) {
            // A swap, a preset change or strip scrolling moves the box without resizing it.
            // A new size waits for the ResizeObserver update, which runs after this frame.
            const { box, clip } = this.measure();
            if (box.width === 0 || box.height === 0) return;
            const paintBox = boxToPaint(box, this.viewingRect, this.viewerSize);
            if (!sameBox(paintBox, this.viewingRect))
                this.viewingRect = paintBox;
            if (clip) {
                const visible = clipBox(paintBox, clip);
                if (!visible) return;
                scissor =
                    this.image.getRenderBounds(
                        new DOMRect(
                            visible.left,
                            visible.top,
                            visible.width,
                            visible.height,
                        ),
                    ) ?? undefined;
                if (!scissor) return;
            }
        }
        if (!this.viewingRect) {
            return;
        }
        const renderBounds = this.image.getRenderBounds(this.viewingRect);
        if (!renderBounds) {
            return;
        }
        // Without a crosshair, keep this.index (mid-slice, restored, or the last setIndex).
        this.syncIndex();

        const renderTarget = { ...renderBounds, framebuffer: null, scissor };

        // The image pass leaves pixels outside the image untouched, so a viewer drawn over another (the Magnifier) would show it there.
        this.image.webgl.clear(scissor ?? renderBounds);
        this.imageRenderer.renderImage(this, renderTarget);

        // Clear the whole canvas in device pixels, then let overlays draw in CSS pixels.
        this.context2D.setTransform(1, 0, 0, 1, 0, 0);
        this.context2D.clearRect(
            0,
            0,
            this.canvas2D.width,
            this.canvas2D.height,
        );
        this.context2D.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

        this.cursorClaimPriority = CursorPriority.Default;
        this.cursorStyle = "default";
        if (!this.hideOverlays) {
            for (const overlay of this.overlays.values()) {
                overlay.repaint?.(this, renderTarget);
            }
        }
        // Last, so it also wins from a brush outline that hides the pointer; a pan where only clicks are refused keeps its own.
        if (
            this.cantActReason !== null &&
            !(this.pansWhenRefused && this.pressed)
        )
            this.claimCursor("not-allowed", CursorPriority.Hide);
        this.applyCursor(this.cursorStyle);
    }
}
