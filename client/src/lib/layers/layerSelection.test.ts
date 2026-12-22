import { afterEach, describe, expect, it } from "vitest";
import { formAnnotations, segmentations } from "$lib/data/stores.svelte";
import { DistanceLines, Line } from "./distanceLines.svelte";
import { LayerSelection } from "./layerSelection.svelte";
import { graderSegmentation, layersContexts, ME } from "./testContexts";

afterEach(() => {
    segmentations.clear();
    formAnnotations.clear();
});

describe("LayerSelection", () => {
    it("holds one item of any type; Segment's target outlasts another selection, until it is deselected, replaced or deleted", () => {
        const { segmentationContext, selection } = layersContexts();
        for (const id of [1, 2])
            segmentations.set(id, graderSegmentation(id, ME, `Mask ${id}`));
        formAnnotations.set(11, { id: 11 } as never);
        const target = () => segmentationContext.segmentationItem;
        const pick = (id: number) =>
            segmentationContext.activateSegmentationItem(
                segmentationContext.getSegmentationItem(segmentations.get(id)!),
            );
        pick(1);
        selection.select({ kind: "grid", id: 11 });
        expect(selection.value).toEqual({ kind: "grid", id: 11 });
        expect(target()?.segmentation.id).toBe(1);
        // Deselecting the grid isn't deselecting the segmentation.
        selection.select(null);
        expect(target()?.segmentation.id).toBe(1);
        pick(2);
        expect(target()?.segmentation.id).toBe(2);
        selection.select(null);
        expect(target()).toBeUndefined();

        pick(1);
        selection.select({ kind: "grid", id: 11 });
        segmentations.delete(1);
        expect(target()).toBeUndefined();
        expect(selection.gridId()).toBe(11);
    });

    it("reads as nothing once its item is deleted", () => {
        const selection = new LayerSelection();
        formAnnotations.set(20, { id: 20 } as never);
        selection.select({ kind: "pointset", id: 20 });
        formAnnotations.delete(20);
        expect(selection.value).toBeNull();

        const lines = new DistanceLines();
        const line = new Line({ x: 0, y: 0 }, { x: 3, y: 4 }, 0);
        lines.add(line);
        selection.select({ kind: "line", line, lines });
        lines.remove(line);
        expect(selection.line()).toBeUndefined();
    });
});
