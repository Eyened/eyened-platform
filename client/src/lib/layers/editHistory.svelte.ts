import type { PointList } from "$lib/forms/pointSchema";
import { SvelteMap } from "svelte/reactivity";

/** A line's or grid's points at one moment; null while the line is deleted. */
export type Snapshot = PointList | null;

const same = (a: Snapshot, b: Snapshot) =>
    a !== null &&
    b !== null &&
    a.every((p, i) => p?.x === b[i]?.x && p?.y === b[i]?.y);

/** One object's edits, to take back and do again step by step. */
export class EditHistory {
    private undos: Snapshot[] = $state.raw([]);
    private redos: Snapshot[] = $state.raw([]);

    get canUndo(): boolean {
        return this.undos.length > 0;
    }

    get canRedo(): boolean {
        return this.redos.length > 0;
    }

    /** Adds a finished edit; one that changed nothing is no step. */
    record(before: Snapshot, after: Snapshot): void {
        if (same(before, after)) return;
        this.undos = [...this.undos, before];
        this.redos = [];
    }

    /** What the object goes back to from `now`; undefined when nothing is left to undo. */
    undo(now: Snapshot): Snapshot | undefined {
        if (!this.canUndo) return undefined;
        const to = this.undos.at(-1);
        this.undos = this.undos.slice(0, -1);
        this.redos = [...this.redos, now];
        return to;
    }

    /** What the object becomes again from `now`; undefined when nothing is left to redo. */
    redo(now: Snapshot): Snapshot | undefined {
        if (!this.canRedo) return undefined;
        const to = this.redos.at(-1);
        this.redos = this.redos.slice(0, -1);
        this.undos = [...this.undos, now];
        return to;
    }
}

/** The history of each grid edited on this page, whichever viewport edits it. */
export const gridHistories = new SvelteMap<number, EditHistory>();

/** A grid's history, made at its first edit. */
export function gridHistory(id: number): EditHistory {
    let history = gridHistories.get(id);
    if (!history) {
        history = new EditHistory();
        gridHistories.set(id, history);
    }
    return history;
}
