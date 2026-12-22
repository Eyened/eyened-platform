import type { Selected } from "$lib/layers/layerSelection.svelte";
import { recordLineMove } from "$lib/layers/objectHistory";
import {
    gridSaver,
    landmarksOf,
    recordGridMove,
    storeLandmarks,
} from "$lib/layers/savedGrid";
import { formAnnotations } from "$lib/data/stores.svelte";
import type { PointList } from "$lib/forms/pointSchema";
import type { Position2D } from "$lib/types";
import type { LayersTarget } from "$lib/workspace/workspace.svelte";
import type { Picked } from "./canvasObjects";

/** A move or reshape in progress. The image shows it at once; only `commit` saves it. Once it has ended, each of these does nothing. */
export interface ObjectMove {
    /** Moves the object this far from where it started, in image pixels. */
    by(delta: Position2D): void;
    /** Leaves the object where it is and saves it once. */
    commit(): void;
    /** Puts the object back where it started and saves nothing. */
    cancel(): void;
}

/** An object's points in the order of its handles, and how to write them; `save` also sends them to the server. */
interface MovablePoints {
    start: PointList;
    write(points: PointList, save: boolean): void;
    /** Records the finished move in the image's history; a registration records its own as it saves. */
    record?(to: PointList): void;
}

/** Null for an object that has no points to move. */
function movablePoints(
    selected: Selected,
    layers: LayersTarget,
): MovablePoints | null {
    switch (selected.kind) {
        case "line": {
            const { line } = selected;
            const start = line.points;
            return {
                start,
                write: (points) => {
                    line.points = points;
                },
                record: () =>
                    recordLineMove(
                        layers.viewerContext.image.history,
                        line,
                        start,
                    ),
            };
        }
        case "grid": {
            const { id } = selected;
            const start = landmarksOf(formAnnotations.get(id)?.form_data);
            return {
                start,
                write: (points, save) => {
                    const data = storeLandmarks(id, points);
                    if (data && save)
                        gridSaver(id, layers.viewerContext.image.image_id).edit(
                            data,
                        );
                },
                record: (to) =>
                    recordGridMove(layers.viewerContext.image, id, start, to),
            };
        }
        case "pointset": {
            const tool = layers.pointTools.get(selected.id);
            return tool
                ? {
                      start: tool.points,
                      write: (points, persist) =>
                          tool.setPoints(points, { persist }),
                  }
                : null;
        }
        default:
            return null;
    }
}

/** Starts moving what is under the pointer: one handle, or the whole object. The viewport's `move` holds it until it ends. Call it only for an object the grader can change. */
export function startMove(
    { object, handle }: Picked,
    layers: LayersTarget,
): ObjectMove | null {
    const points = movablePoints(object.selected, layers);
    if (!points) return null;
    const { mainViewerContext } = layers;
    // A release the window never got would leave the last move open.
    mainViewerContext.move?.commit();
    const { start, write, record } = points;
    let now = start;
    const end = (to: PointList, save: boolean) => {
        if (mainViewerContext.move !== move) return;
        mainViewerContext.move = null;
        write(to, save);
        if (save) record?.(to);
    };
    const move: ObjectMove = {
        by(delta) {
            if (mainViewerContext.move !== move) return;
            now = start.map((p, i) =>
                p && (!handle || handle.index === i)
                    ? { ...p, x: p.x + delta.x, y: p.y + delta.y }
                    : p,
            );
            write(now, false);
        },
        commit: () => end(now, true),
        cancel: () => end(start, false),
    };
    mainViewerContext.move = move;
    return move;
}
