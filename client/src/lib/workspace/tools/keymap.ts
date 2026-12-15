import {
    COLOR_RENDER_MODES,
    isRenderModeAvailable,
    type RenderMode,
    type ViewerEvent,
    type ViewerEventListener,
} from "$lib/viewer/viewer-utils";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type { WorkspaceView } from "$lib/viewer-window/viewerWindowContext.svelte";
import { pointArming } from "$lib/forms/pointArming.svelte";
import { SIZE_STEP, sizeKey } from "../paint";
import { isDrawTool, toolForKey } from "./registry";

/** Digits by physical key, so AZERTY works: 1 Original … 0 Blue. */
export const RENDER_MODE_DIGITS: Record<string, RenderMode> =
    Object.fromEntries(
        COLOR_RENDER_MODES.map((mode, i) => [`Digit${(i + 1) % 10}`, mode]),
    );

const HIDE_OVERLAYS = "h";
const LOCALIZER = "o";
const MAGNIFIER = "m";
const SWAP = "x";
const SIZED = ["brush", "enhance"];

/** The letters that act on the window, not on one viewport: M, X and the tools' own. `viewport` is the one the key was pressed in; from a strip tile it is the selected one. */
export function windowKey(
    view: WorkspaceView,
    key: string,
    viewport = view.selectedViewport,
): void {
    if (key === MAGNIFIER) view.setMagnifier({ on: !view.magnifier.on });
    else if (key === SWAP) {
        // X: the Draw tools switch between adding and removing; the tool stays armed.
        if (isDrawTool(view.armedTool)) view.remove = !view.remove;
    } else {
        // A letter does what a click on its button does: the armed tool's key returns to the Cursor.
        const tool = toolForKey(key);
        if (!tool || view.hiddenTools.includes(tool.id)) return;
        if (view.cantArmReason(tool.id) === null) view.toggleTool(tool.id);
        else view.refuse(viewport, () => view.cantArmReason(tool.id));
    }
}

/** The selected viewport's segmentation state and slice, and its selected line's or grid's history; keys reach the focused viewport, and focus selects it. */
function selectedSegmentation(viewerContext: ViewerContext) {
    const layers =
        viewerContext.viewerWindowContext.viewState?.selectedViewport?.layers;
    return layers
        ? {
              segmentationContext: layers.mainViewerContext.segmentationContext,
              index: layers.viewerContext.index,
              history: layers.history,
          }
        : null;
}

/** A viewport's keys. The viewer forwards only keys pressed while it has focus. */
export class Keymap implements ViewerEventListener {
    keydown(e: ViewerEvent<KeyboardEvent>) {
        const { event, viewerContext } = e;
        const view = viewerContext.viewerWindowContext.viewState;
        const selected = selectedSegmentation(viewerContext);
        // No key acts while a stroke is drawn; Esc is the tool's, which drops the stroke.
        if (selected?.segmentationContext.isDrawing) return;
        if ((event.ctrlKey || event.metaKey) && !event.altKey) {
            const key = event.key.toLowerCase();
            const redo =
                (key === "y" && event.ctrlKey) ||
                (key === "z" && event.shiftKey);
            if (redo || key === "z") {
                event.preventDefault();
                // Undo acts on the selected viewport's selected object, never from a strip tile or during a drag.
                if (
                    event.repeat ||
                    viewerContext.isStripTile ||
                    viewerContext.pressed ||
                    !selected
                )
                    return;
                const { history } = selected;
                if (history) {
                    if (redo) history.redo();
                    else history.undo();
                } else if (redo)
                    selected.segmentationContext.redo(selected.index);
                else selected.segmentationContext.undo(selected.index);
                return;
            }
        }
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === "Escape") {
            // An open tooltip takes Esc first (bits-ui closes it on the document); only the next Esc acts here.
            // The viewport title is exempt: keyboard focus opens it, so Esc should still act.
            if (
                document.querySelector(
                    '[data-slot="tooltip-content"]:not([data-state="closed"]):not([data-viewport-title])',
                )
            )
                return;
            // A strip tile only fits its view; a viewport's Esc also acts on its image's distance lines.
            const lines = viewerContext.isStripTile
                ? undefined
                : view?.distanceLinesFor(viewerContext.image.image_id);
            // Esc first drops a half-drawn line; only the next Esc is Display Reset.
            if (lines?.drawing) {
                lines.remove(lines.drawing);
                return;
            }
            // A waiting New › Region box is cancelled before anything resets.
            if (
                !viewerContext.isStripTile &&
                selected?.segmentationContext.regionToolActive
            ) {
                selected.segmentationContext.regionToolActive = false;
                return;
            }
            // Then Esc leaves the keyboard cursor; only the next Esc resets the view.
            if (viewerContext.keyboardCursor.on) {
                viewerContext.keyboardCursor.leave();
                return;
            }
            viewerContext.initTransform();
            lines?.clear();
            return;
        }
        if (event.repeat) return;
        const mode = RENDER_MODE_DIGITS[event.code];
        if (mode) {
            if (
                viewerContext.renderControls &&
                isRenderModeAvailable(
                    viewerContext.image.supportsColorRenderModes,
                    mode,
                )
            )
                viewerContext.renderMode = mode;
            return;
        }
        const key = event.key.toLowerCase();
        if (key === HIDE_OVERLAYS) {
            viewerContext.hideHeld = true;
            return;
        }
        // Focus in a viewport selects it, so this is the viewport the key was pressed in. A tile selects none.
        if (key === LOCALIZER) {
            if (!viewerContext.isStripTile)
                view?.selectedViewport?.layers?.localizer.toggle();
            return;
        }
        if (key === "[" || key === "]") {
            const delta = key === "]" ? 1 : -1;
            // An armed form point field steps its own points.
            if (pointArming.session) {
                const layers = view?.selectedViewport?.layers;
                layers?.formPointTool?.step(delta, layers.viewerContext);
                return;
            }
            if (!view) return;
            const armed = view.armedTool;
            if (SIZED.includes(armed)) {
                const size = view.paint[sizeKey(viewerContext.image)];
                view.setSize(
                    viewerContext.image,
                    delta > 0 ? size * SIZE_STEP : size / SIZE_STEP,
                );
            } else if (armed === "circle") view.stepCircle(delta);
            else if (armed === "etdrs") view.etdrsSlot = delta > 0 ? 1 : 0;
            else if (armed === "point") {
                const layers = view.selectedViewport?.layers;
                layers?.pointTool?.step(delta, layers.viewerContext);
            }
            return;
        }
        if (view)
            windowKey(view, key, view.viewportOf(viewerContext) ?? undefined);
    }

    keyup(e: ViewerEvent<KeyboardEvent>) {
        if (e.event.key.toLowerCase() === HIDE_OVERLAYS)
            e.viewerContext.hideHeld = false;
    }
}
