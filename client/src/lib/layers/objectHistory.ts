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

/** Whether Undo or Redo can act in a viewport now: not while a stroke or a line is being drawn or a new grid waits for its disc edge or is being saved. */
export function canStep(layers: LayersTarget, way: Way): boolean {
    return (
        !layers.mainViewerContext.segmentationContext.isDrawing &&
        !layers.distance.drawing &&
        layers.viewerContext.image.history.can(way) &&
        layers.gridDraft.step !== 2
    );
}

/** Takes back, or does again, the last change to a viewport's image, whatever is selected. Goes to the B-scan it was made on and opens the eye of the segmentation or grid it changed. */
export function stepHistory(layers: LayersTarget, way: Way): void {
    if (!canStep(layers, way)) return;
    const { viewerContext, mainViewerContext } = layers;
    const step = viewerContext.image.history.go(way);
    if (!step) return;
    const { index, segmentation, gridId } = step;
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
