import { formAnnotations } from "$lib/data/stores.svelte";
import type { PointList } from "$lib/forms/pointSchema";
import { getSegmentationKey } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import type { ImageHistory, Step, Way } from "$lib/webgl/imageHistory.svelte";
import type { LayersTarget } from "$lib/workspace/workspace.svelte";
import type { DistanceLines, Line } from "./distanceLines.svelte";

/** Records a finished move or reshape; one that changed nothing is no step. */
export function recordMove(
    history: ImageHistory,
    from: PointList,
    to: PointList,
    write: (points: PointList) => void,
    step: Pick<Step, "index" | "gridId" | "can">,
): void {
    if (from.every((p, i) => p?.x === to[i]?.x && p?.y === to[i]?.y)) return;
    history.record({
        undo: () => write(from),
        redo: () => write(to),
        ...step,
    });
}

export function recordLineMove(
    history: ImageHistory,
    line: Line,
    from: PointList,
): void {
    recordMove(
        history,
        from,
        line.points,
        (points) => {
            line.points = points;
        },
        { index: line.index },
    );
}

/** Records a line that just got its end. */
export function recordLineDrawn(
    history: ImageHistory,
    line: Line,
    lines: DistanceLines,
): void {
    history.record({
        index: line.index,
        undo: () => lines.remove(line),
        redo: () => lines.add(line),
    });
}

/** Deletes a line at once; undo brings it back in its place. */
export function deleteLine(
    history: ImageHistory,
    line: Line,
    lines: DistanceLines,
): void {
    // A line with only its start isn't drawn yet, so there is nothing to bring back.
    const drawn = lines.drawing !== line;
    const at = lines.lines.indexOf(line);
    lines.remove(line);
    if (!drawn) return;
    history.record({
        index: line.index,
        undo: () => lines.insert(line, at),
        redo: () => lines.remove(line),
    });
}

type Lists = Record<string, unknown>;

/** The images whose points differ between `from` and `to`. */
function changedImages(from: unknown, to: unknown): string[] {
    const a = (from ?? {}) as Lists;
    const b = (to ?? {}) as Lists;
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
        (id) => JSON.stringify(a[id]) !== JSON.stringify(b[id]),
    );
}

/** `now` with each image's points that differ between `from` and `to` put back as in `from`, so another image's later change stays. */
function putBack(now: unknown, from: unknown, to: unknown): Lists {
    const a = (from ?? {}) as Lists;
    const out = { ...((now ?? {}) as Lists) };
    for (const id of changedImages(from, to)) {
        if (id in a) out[id] = a[id];
        else delete out[id];
    }
    return out;
}

/** Records a change to a registration's points; undo and redo put back the images it changed and save the whole registration. One that changed nothing is no step. */
export function recordRegistration(
    history: ImageHistory,
    id: number,
    from: unknown,
    to: unknown,
    save: (formData: unknown, way: Way) => void,
): void {
    if (JSON.stringify(from) === JSON.stringify(to)) return;
    const now = () => formAnnotations.get(id)?.form_data;
    history.record({
        registrationId: id,
        // Passed over once the registration is deleted, or the points it would put back have changed since, such as by pairs added in the registration view.
        can: (way) => {
            if (!formAnnotations.has(id)) return false;
            const since = changedImages(way === "undo" ? to : from, now());
            return !changedImages(from, to).some((i) => since.includes(i));
        },
        undo: () => save(putBack(now(), from, to), "undo"),
        redo: () => save(putBack(now(), to, from), "redo"),
    });
}

/** The history Ctrl+Z steps through in a viewport: the registration view's own in its Fixed and Moving, else the image's. */
export function historyOf(layers: LayersTarget): ImageHistory {
    return layers.pairs?.history ?? layers.viewerContext.image.history;
}

/** Whether Undo or Redo can act in a viewport now: not while a stroke or a line is being drawn, a new grid waits for its disc edge or is being saved, or a half pair waits. */
export function canStep(layers: LayersTarget, way: Way): boolean {
    return (
        !layers.mainViewerContext.segmentationContext.isDrawing &&
        !layers.distance.drawing &&
        historyOf(layers).can(way) &&
        layers.gridDraft.step !== 2 &&
        !layers.pairs?.half
    );
}

/** Takes back, or does again, the last change to a viewport's image, or in the registration view, whatever is selected. Goes to the B-scan it was made on and opens the eye of the segmentation, grid or registration it changed. */
export function stepHistory(layers: LayersTarget, way: Way): void {
    if (!canStep(layers, way)) return;
    const { viewerContext, mainViewerContext } = layers;
    const step = historyOf(layers).go(way);
    if (!step) return;
    const { index, segmentation, gridId, registrationId } = step;
    if (registrationId !== undefined)
        mainViewerContext.shownPointsets.add(registrationId);
    if (segmentation)
        mainViewerContext.segmentationContext.shownSegmentations.add(
            getSegmentationKey(segmentation),
        );
    if (gridId !== undefined) layers.grids.setShown(gridId, true);
    if (
        index !== undefined &&
        viewerContext.hasSlices &&
        index !== viewerContext.index
    )
        viewerContext.setIndex(index);
}
