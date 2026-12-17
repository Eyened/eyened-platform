import {
    COLOR_RENDER_MODES,
    isRenderModeAvailable,
    type RenderMode,
    type ViewerEvent,
    type ViewerEventListener,
} from "$lib/viewer/viewer-utils";
import type { WorkspaceView } from "$lib/viewer-window/viewerWindowContext.svelte";
import { stepHistory } from "$lib/layers/objectHistory";
import type { Way } from "$lib/webgl/imageHistory.svelte";
import { pointArming } from "$lib/forms/pointArming.svelte";
import { SIZE_STEP, sizeKey } from "../paint";
import { methodForKey, toolForKey } from "./registry";

/** Digits by physical key, so AZERTY works: 1 Original … 0 Blue. */
export const RENDER_MODE_DIGITS: Record<string, RenderMode> =
    Object.fromEntries(
        COLOR_RENDER_MODES.map((mode, i) => [`Digit${(i + 1) % 10}`, mode]),
    );

const HIDE_OVERLAYS = "h";
const LOCALIZER = "o";
const MAGNIFIER = "m";
const SWAP = "x";

/** The letters that act on the window, not on one viewport: M, X, the tools' own and those of Segment's methods. `viewport` is the one the key was pressed in; from a strip tile it is the selected one. */
export function windowKey(
    view: WorkspaceView,
    key: string,
    viewport = view.selectedViewport,
): void {
    if (key === MAGNIFIER) view.setMagnifier({ on: !view.magnifier.on });
    else if (key === SWAP) {
        // X: Segment switches between adding and removing, and stays armed.
        if (view.armedTool === "segment") view.remove = !view.remove;
    } else {
        // A letter does what a click on its button does: the armed tool's key returns to the Cursor.
        const method = methodForKey(key);
        const id = method ? "segment" : toolForKey(key)?.id;
        if (!id || view.hiddenTools.includes(id)) return;
        const reason = () =>
            view.cantArmReason(id) ??
            (method === "enhance" ? view.cantEnhanceReason : null);
        if (reason() !== null) view.refuse(viewport, reason);
        else if (method) view.toggleMethod(method);
        else view.toggleTool(id);
    }
}

/** Undo for Ctrl+Z or ⌘Z, Redo for Ctrl+Y or Shift with Z; null for any other key. */
export function historyKey(event: KeyboardEvent): Way | null {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
    const key = event.key.toLowerCase();
    if ((key === "y" && event.ctrlKey) || (key === "z" && event.shiftKey))
        return "redo";
    return key === "z" ? "undo" : null;
}

/** A viewport's keys. The viewer forwards only keys pressed while it has focus. */
export class Keymap implements ViewerEventListener {
    keydown(e: ViewerEvent<KeyboardEvent>) {
        const { event, viewerContext } = e;
        const view = viewerContext.viewerWindowContext.viewState;
        // Keys reach the focused viewport, and focus selects it.
        const layers = view?.selectedViewport?.layers;
        // Esc acts on the window, also from a strip tile. Held down, it still takes back one thing.
        if (
            event.key === "Escape" &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey
        ) {
            // Handled, so the window doesn't take a second step.
            event.preventDefault();
            if (!event.repeat) view?.escape();
            return;
        }
        // No other key acts while a stroke is drawn.
        if (layers?.mainViewerContext.segmentationContext.isDrawing) return;
        const way = historyKey(event);
        if (way) {
            event.preventDefault();
            // Never from a strip tile or during a drag.
            if (
                layers &&
                !event.repeat &&
                !viewerContext.isStripTile &&
                !viewerContext.pressed
            )
                stepHistory(layers, way);
            return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) return;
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
            if (armed === "segment") {
                if (view.method === "polygon") return;
                const size = view.paint[sizeKey(viewerContext.image)];
                view.setSize(
                    viewerContext.image,
                    delta > 0 ? size * SIZE_STEP : size / SIZE_STEP,
                );
            } else if (armed === "circle") view.stepCircle(delta);
            else if (armed === "point") {
                const layers = view.selectedViewport?.layers;
                layers?.pointTool?.step(delta, layers.viewerContext);
            }
            return;
        }
        if (view)
            windowKey(view, key, view.viewportOf(viewerContext) ?? undefined);
        // The list has taken the focus, and the letter would be typed into it.
        if (view?.paintInto) event.preventDefault();
    }

    keyup(e: ViewerEvent<KeyboardEvent>) {
        if (e.event.key.toLowerCase() === HIDE_OVERLAYS)
            e.viewerContext.hideHeld = false;
    }
}
