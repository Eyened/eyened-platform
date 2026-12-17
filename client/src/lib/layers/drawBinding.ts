import type { Segmentation } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import type { SegmentMethod } from "$lib/workspace/tools/registry";

/** What the options bar names for a viewport, and why Segment can't write there; a null reason means it can. */
export interface DrawTarget {
    /** Null when the viewport has no segmentation selected, or while one is being created. */
    name: { segmentation: string } | null;
    /** A one-class segmentation's colour for the bar's chip; null for a class mask, or before it has a colour. */
    color: string | null;
    /** The segmentation's type, which decides what Segment can do with it; null without one. */
    representation: Segmentation["data_representation"] | null;
    reason: string | null;
}

/** Why Enhance can't be chosen, or can't draw, on any other type. */
export const ENHANCE_ONLY = "Enhance works on probability segmentations only";

/** Why nothing can be drawn while no label of a MultiLabel segmentation is ticked. */
const NO_CLASS = "No class is chosen. Choose one in Class to paint";

/** The viewport's selected segmentation and whether Segment can write into it with this method. */
export function drawBinding(input: {
    /** The viewport's number, from 1. */
    viewport: number;
    segmentation: Segmentation | null;
    /** The segmentation's colour as hex, when it has one. */
    color: string | null;
    /** The class to paint, or the ticked labels. */
    activeIndices: number | number[];
    method: SegmentMethod;
    canEdit: (segmentation: Segmentation) => boolean;
    /** The feature of the segmentation being created here, which becomes the target; null when none is. */
    creating: string | null;
}): DrawTarget {
    const none = { name: null, color: null, representation: null };
    if (input.creating)
        return {
            ...none,
            reason: `${input.creating} is still being created. Try again in a moment`,
        };
    const s = input.segmentation;
    if (!s)
        return {
            ...none,
            reason: `Viewport ${input.viewport} has nothing to paint into. Choose one in the list, or press I over a mask`,
        };
    const name = { segmentation: s.feature.name };
    const representation = s.data_representation;
    const color =
        representation === "MultiClass" || representation === "MultiLabel"
            ? null
            : input.color;
    const target = { name, color, representation };
    if (s.annotation_type === "model_segmentation")
        return {
            ...target,
            reason: "This model segmentation can't be edited. Duplicate it to edit.",
        };
    if (!input.canEdit(s))
        return {
            ...target,
            reason: "Another grader's segmentation can't be edited. Duplicate it to edit.",
        };
    if (input.method === "enhance" && representation !== "Probability")
        return { ...target, reason: ENHANCE_ONLY };
    if (
        representation === "MultiLabel" &&
        Array.isArray(input.activeIndices) &&
        input.activeIndices.length === 0
    )
        return { ...target, reason: NO_CLASS };
    return { ...target, reason: null };
}
