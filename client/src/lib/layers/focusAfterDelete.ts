import { lastInputWasKeyboard } from "$lib/viewer/lastInput";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import { tick } from "svelte";

/** Where focus goes once a row is deleted: the next row's first control, else the previous row's, else its section header. Read before the delete, while the row is still there; `section` is the fallback when the row is not on screen. */
export function focusAfterDelete(
    row: Element | null,
    section: Element | null,
): () => void {
    const li = row?.closest("li");
    const first = (el: Element | null | undefined) =>
        el?.querySelector<HTMLElement>("[data-layer-row] button") ?? null;
    const header = (
        row?.closest("[data-layer-section]") ?? section
    )?.querySelector<HTMLElement>("button");
    const target =
        first(li?.nextElementSibling) ??
        first(li?.previousElementSibling) ??
        header ??
        null;
    return () => target?.focus();
}

/** After a press in the list or the pane: with the mouse the keys go back to the image, so Ctrl+Z works at once; with the keyboard focus goes to the first of these that is there. */
async function focusList(
    viewerContext: ViewerContext,
    ...selectors: string[]
): Promise<void> {
    viewerContext.returnFocus();
    if (!lastInputWasKeyboard()) return;
    await tick();
    for (const selector of selectors) {
        const target = document.querySelector<HTMLElement>(
            `[data-layer-section="distance"] ${selector}`,
        );
        if (target) return target.focus();
    }
}

/** Where focus goes once a line is deleted: its row's Undo, else the section's header. */
export const focusDeletedLine = (viewerContext: ViewerContext) =>
    focusList(viewerContext, "button[data-undo]", "button");

/** Where focus goes once a line is brought back: its row's name, selected again. */
export const focusSelectedRow = (viewerContext: ViewerContext) =>
    focusList(viewerContext, "[data-layer-row].selected button");
