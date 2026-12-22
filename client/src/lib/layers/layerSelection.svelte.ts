import {
    formAnnotations,
    modelSegmentations,
    segmentations,
} from "$lib/data/stores.svelte";
import type { SegmentationItem } from "$lib/webgl/segmentationItem.svelte";
import type { DistanceLines, Line } from "./distanceLines.svelte";
import type { ViewportBlend } from "./viewportBlend.svelte";

/** What a viewport's Layers has selected: the item the Selected pane shows. */
export type Selected =
    | { kind: "segmentation"; item: SegmentationItem }
    | { kind: "grid"; id: number }
    | { kind: "aiGrid" }
    | { kind: "pointset"; id: number }
    | { kind: "line"; line: Line; lines: DistanceLines }
    // What an OCT draws on an image: selected in the list only, and never deleted.
    | { kind: "localizer" }
    | { kind: "projection"; octId: string }
    | { kind: "angio" }
    // This viewport's blend; the selection ends with it.
    | { kind: "blend"; blend: ViewportBlend };

function segmentationExists({ segmentation }: SegmentationItem): boolean {
    const { id, annotation_type } = segmentation;
    return annotation_type === "model_segmentation"
        ? modelSegmentations.has(id)
        : segmentations.has(id);
}

/** Whether the selected item still exists; a delete in any viewport ends every selection of it. */
function exists(s: Selected): boolean {
    switch (s.kind) {
        case "segmentation":
            return segmentationExists(s.item);
        case "grid":
        case "pointset":
            return formAnnotations.has(s.id);
        case "line":
            return s.lines.lines.includes(s.line);
        case "blend":
            return s.blend.active;
        case "aiGrid":
        case "localizer":
        case "projection":
        case "angio":
            return true;
    }
}

/** Whether two selections are of the same item. */
export function sameSelected(a: Selected, b: Selected | null): boolean {
    switch (a.kind) {
        case "segmentation":
            return b?.kind === a.kind && b.item === a.item;
        case "grid":
        case "pointset":
            return b?.kind === a.kind && b.id === a.id;
        case "line":
            return b?.kind === a.kind && b.line === a.line;
        case "projection":
            return b?.kind === a.kind && b.octId === a.octId;
        case "aiGrid":
        case "localizer":
        case "angio":
        case "blend":
            return b?.kind === a.kind;
    }
}

/** One viewport's selection: one item of any layer type, or nothing. It also keeps the segmentation Segment paints into. */
export class LayerSelection {
    private picked: Selected | null = $state.raw(null);
    private painted: SegmentationItem | null = $state.raw(null);

    /** The selected item; null when nothing is selected or the item was deleted. */
    get value(): Selected | null {
        const p = this.picked;
        return p && exists(p) ? p : null;
    }

    /** The segmentation Segment paints into: the last one selected. Selecting something else keeps it; deselecting or deleting it ends it. */
    get target(): SegmentationItem | undefined {
        const p = this.painted;
        return p && segmentationExists(p) ? p : undefined;
    }

    select(selected: Selected | null): void {
        if (selected?.kind === "segmentation") this.painted = selected.item;
        else if (!selected && this.picked?.kind === "segmentation")
            this.painted = null;
        this.picked = selected;
    }

    segmentationItem(): SegmentationItem | undefined {
        const v = this.value;
        return v?.kind === "segmentation" ? v.item : undefined;
    }

    gridId(): number | undefined {
        const v = this.value;
        return v?.kind === "grid" ? v.id : undefined;
    }

    pointsetId(): number | undefined {
        const v = this.value;
        return v?.kind === "pointset" ? v.id : undefined;
    }

    line(): Line | undefined {
        const v = this.value;
        return v?.kind === "line" ? v.line : undefined;
    }

    projectionOct(): string | undefined {
        const v = this.value;
        return v?.kind === "projection" ? v.octId : undefined;
    }
}
