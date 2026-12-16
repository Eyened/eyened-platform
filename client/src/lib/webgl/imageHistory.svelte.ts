export type Way = "undo" | "redo";

/** One finished change to an image. */
export interface Step {
    undo(): void;
    redo(): void;
    /** The B-scan it was made on; left out for a change to the whole image. */
    index?: number;
    /** Whether it can still be taken back or done again; left out when it always can. */
    can?(way: Way): boolean;
}

/** Every change to one image, whatever it was made to, to take back and do again in order. */
export class ImageHistory {
    private steps: Record<Way, Step[]> = $state.raw({ undo: [], redo: [] });

    private last(way: Way): number {
        return this.steps[way].findLastIndex((step) => step.can?.(way) ?? true);
    }

    can(way: Way): boolean {
        return this.last(way) >= 0;
    }

    record(step: Step): void {
        this.steps = { undo: [...this.steps.undo, step], redo: [] };
    }

    /** Takes back, or does again, the last step that still can be, and returns it. The steps passed over, whose object is gone, are dropped. */
    go(way: Way): Step | undefined {
        const at = this.last(way);
        if (at < 0) return undefined;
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
