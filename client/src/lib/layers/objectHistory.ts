import { movablePoints } from "$lib/viewer/tools/moveObject";
import type { LayersTarget } from "$lib/workspace/workspace.svelte";
import type { DistanceLines, Line } from "./distanceLines.svelte";
import { gridHistories, gridHistory } from "./editHistory.svelte";
import type { LayerSelection, Selected } from "./layerSelection.svelte";
import type { PaneHistory } from "./pane/PaneHeader.svelte";

/** Deletes a line at once, as a step of its history: undo brings it back. */
export function deleteLine(
    selection: LayerSelection,
    line: Line,
    lines: DistanceLines,
): void {
    // A line with only its start isn't drawn yet, so there is nothing to bring back.
    if (lines.drawing === line) {
        lines.remove(line);
        return;
    }
    line.history.record(line.points, null);
    selection.removeLine(line, lines);
}

/** The undo history of a viewport's selected line, or of the one just deleted there. */
export function lineHistory(
    selection: LayerSelection,
): PaneHistory | undefined {
    const { deleted, value } = selection;
    const shown = deleted ?? (value?.kind === "line" ? value : null);
    if (!shown) return undefined;
    const { line, lines } = shown;
    const { history } = line;
    const step = (way: "undo" | "redo") => {
        const to = history[way](selection.deleted ? null : line.points);
        if (to === undefined) return;
        if (to === null) {
            selection.removeLine(line, lines);
            return;
        }
        selection.restoreLine();
        line.points = to;
    };
    return {
        canUndo: history.canUndo,
        canRedo: history.canRedo,
        undo: () => step("undo"),
        redo: () => step("redo"),
    };
}

/** The undo history of a viewport's selected line or grid, or of the line just deleted there; undefined for any other selection and for a grid the grader can't change here. */
export function selectedHistory(
    layers: LayersTarget,
    canEdit: (selected: Selected) => boolean,
): PaneHistory | undefined {
    const ofLine = lineHistory(layers.selection);
    if (ofLine) return ofLine;
    const selected = layers.selection.value;
    if (selected?.kind !== "grid" || !canEdit(selected)) return undefined;
    const { id } = selected;
    const step = (way: "undo" | "redo") => {
        const grid = movablePoints(selected, layers);
        const to = grid && gridHistory(id)[way](grid.start);
        // Saved as a drop is, so a save that runs or failed is followed by this one.
        if (to) grid.write(to, true);
    };
    const history = gridHistories.get(id);
    return {
        canUndo: history?.canUndo ?? false,
        canRedo: history?.canRedo ?? false,
        undo: () => step("undo"),
        redo: () => step("redo"),
    };
}
