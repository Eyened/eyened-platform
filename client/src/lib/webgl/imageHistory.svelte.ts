import type {
    ModelSegmentationGET,
    SegmentationGET,
} from "../../types/openapi_types";

export type Way = "undo" | "redo";

/** One finished change to an image. */
export interface Step {
    undo(): void;
    redo(): void;
    /** The B-scan it was made on; left out for a change to the whole image. */
    index?: number;
    /** The segmentation it changed, if it changed one. */
    segmentation?: SegmentationGET | ModelSegmentationGET;
    /** The ETDRS grid it changed, if it changed one. */
    gridId?: number;
    /** The registration it changed, if it changed one. */
    registrationId?: number;
    /** Whether it can still be taken back or done again; left out when it always can. */
    can?(way: Way): boolean;
}

/** Every change to one image, whatever it was made to, to take back and do again in order. */
export class ImageHistory {
    private steps: Record<Way, Step[]> = $state.raw({ undo: [], redo: [] });

    /** Changes still being written; nothing is taken back until they are recorded. */
    private writing = $state(0);

    private last(way: Way): number {
        return this.steps[way].findLastIndex((step) => step.can?.(way) ?? true);
    }

    can(way: Way): boolean {
        return this.writing === 0 && this.last(way) >= 0;
    }

    /** Waits for a change to be written, then records it; one that fails is no step. */
    async recordAfter(written: Promise<void>, step: Step): Promise<void> {
        this.writing += 1;
        try {
            await written;
            this.record(step);
        } finally {
            this.writing -= 1;
        }
    }

    record(step: Step): void {
        this.steps = { undo: [...this.steps.undo, step], redo: [] };
    }

    /** Takes back, or does again, the last step that still can be, and returns it. The steps passed over are dropped. */
    go(way: Way): Step | undefined {
        if (!this.can(way)) return undefined;
        const at = this.last(way);
        const step = this.steps[way][at];
        const left = this.steps[way].slice(0, at);
        this.steps =
            way === "undo"
                ? { undo: left, redo: [...this.steps.redo, step] }
                : { undo: [...this.steps.undo, step], redo: left };
        step[way]();
        return step;
    }
}
