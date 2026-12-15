import {
    formAnnotations,
    modelSegmentations,
    segmentations,
} from "$lib/data/stores.svelte";
import type { SegmentationItem } from "$lib/webgl/segmentationItem.svelte";
import type { DistanceLines, Line } from "./distanceLines.svelte";

/** What a viewport's Layers has selected: the item the Selected pane shows and tools edit. */
export type Selected =
    | { kind: "segmentation"; item: SegmentationItem }
    | { kind: "grid"; id: number }
    | { kind: "aiGrid" }
    | { kind: "pointset"; id: number }
    | { kind: "line"; line: Line; lines: DistanceLines }
    // What an OCT draws on an image: selected in the list only, and never deleted.
    | { kind: "localizer" }
    | { kind: "projection"; octId: string }
    | { kind: "angio" };

/** Whether the selected item still exists; a delete in any viewport ends every selection of it. */
function exists(s: Selected): boolean {
    switch (s.kind) {
        case "segmentation": {
            const { id, annotation_type } = s.item.segmentation;
            return annotation_type === "model_segmentation"
                ? modelSegmentations.has(id)
                : segmentations.has(id);
        }
        case "grid":
        case "pointset":
            return formAnnotations.has(s.id);
        case "line":
            return s.lines.lines.includes(s.line);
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
            return b?.kind === a.kind;
    }
}

/** A deleted line that undo can still bring back, and its place among its image's lines. */
export interface DeletedLine {
    line: Line;
    lines: DistanceLines;
    at: number;
}

/** One viewport's selection: one item of any layer type, or nothing. */
export class LayerSelection {
    private picked: Selected | null = $state.raw(null);
    /** The line deleted here last, until something else is selected, another viewport is, or its panel closes. */
    deleted: DeletedLine | null = $state.raw(null);

    /** The selected item; null when nothing is selected or the item was deleted. */
    get value(): Selected | null {
        const p = this.picked;
        return p && exists(p) ? p : null;
    }

    select(selected: Selected | null): void {
        this.picked = selected;
        if (selected) this.deleted = null;
    }

    /** Takes a line off its image; it stays here as `deleted`, and nothing is selected. */
    removeLine(line: Line, lines: DistanceLines): void {
        const at = lines.lines.indexOf(line);
        lines.remove(line);
        this.picked = null;
        this.deleted = { line, lines, at };
    }

    /** Puts the deleted line back in its place, selected. */
    restoreLine(): void {
        if (!this.deleted) return;
        const { line, lines, at } = this.deleted;
        lines.insert(line, at);
        this.select({ kind: "line", line, lines });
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
