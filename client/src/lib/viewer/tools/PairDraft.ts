import { pointArming } from "$lib/forms/pointArming.svelte";
import type { ImagePoint } from "$lib/forms/pointSchema";
import { recordRegistration } from "$lib/layers/objectHistory";
import { pairCount } from "$lib/layers/pointsets";
import type { Saver } from "$lib/saving/saveTracker.svelte";
import {
    currentPair,
    deletePair,
    type HalfPair,
    missingMovingAfter,
    pairIndices,
    pairNotes,
    placeInPair,
} from "$lib/layers/pairs";
import type { Position2D } from "$lib/types";
import {
    VIEW_POSITIONS,
    type ViewChange,
    type Workspace,
} from "$lib/workspace/workspace.svelte";
import { cased, casedText } from "../overlays/casing";
import type { Overlay, ViewerEvent } from "../viewer-utils";
import type { ViewerContext } from "../viewerContext.svelte";
import { goToPoint } from "./PointTool.svelte";

// Carbon blue 50, the Cursor's selection colour on the viewer's dark background.
const RING_COLOUR = "#4589ff";
/** How far the ring sits outside the marker. */
const RING_GAP_PX = 4;

/** What a cell of the registration view gives its pairs. */
interface PairDraftHost {
    /** This cell: Fixed or Moving. */
    role: "fixed" | "moving";
    workspace: Workspace;
    /** The public IDs of the images in Fixed and Moving; null while Fixed has none. */
    ids(): { fixed: string; moving: string | null } | null;
    /** The view's registration's form data. */
    formData(): unknown;
    /** Saves the view's whole registration, finished in this cell, and gives its saver. */
    save(formData: unknown): Saver | undefined;
    /** An image's short name, "IR", by public ID. */
    nameOf(id: string): string;
    /** The registration markers' radius and colour. */
    marker: { radius: number; color: string };
}

/**
 * The registration view's pairs, seen from Fixed or Moving: the stepper's pair, and the half pair that waits for its partner.
 * The state is the view's, in the workspace, so both cells share it; this cell draws its side and takes its clicks.
 */
export class PairDraft implements Overlay {
    constructor(private readonly host: PairDraftHost) {}

    private get view() {
        return this.host.workspace.registrationView;
    }

    /** The view's own undo history. */
    get history() {
        return this.view?.history ?? null;
    }

    /** Saves the whole registration as a step on the view's history, for the pair it changed. */
    private save(formData: unknown, pair: number): void {
        const from = this.host.formData();
        this.host.save(formData);
        this.record(from, formData, pair);
    }

    /** Records a change to a pair on the view's history: Undo and Redo save the whole registration and put the stepper on that pair. A New registration's first pair, which creates it, is no step. */
    record(from: unknown, to: unknown, pair: number): void {
        const history = this.history;
        const id = this.view?.id;
        if (!history || id == null) return;
        recordRegistration(history, id, from, to, (data, way) => {
            this.host.save(data);
            this.land(pair, null);
            this.watchChange(way);
        });
    }

    /** Puts the stepper on a pair; when it has gone, on the next pair, else the last. */
    private land(index: number, half: HalfPair | null): void {
        const ids = this.host.ids();
        if (!ids) return;
        const left = pairIndices(
            this.host.formData(),
            ids.fixed,
            ids.moving,
            half,
        );
        this.host.workspace.setPair(
            left.find((i) => i >= index) ?? left.at(-1) ?? null,
            half,
        );
    }

    /** The pairs the stepper counts, as point indices. */
    get indices(): number[] {
        const ids = this.host.ids();
        const view = this.view;
        if (!ids || !view) return [];
        return pairIndices(
            this.host.formData(),
            ids.fixed,
            ids.moving,
            view.half,
        );
    }

    /** The stepper's pair, as a point index; null without pairs. */
    get current(): number | null {
        const ids = this.host.ids();
        const view = this.view;
        if (!ids || !view) return null;
        return currentPair(
            this.host.formData(),
            ids.fixed,
            ids.moving,
            view.pair,
            view.half,
        );
    }

    /** The pairs with both points placed. */
    get complete(): number {
        const ids = this.host.ids();
        return ids?.moving
            ? pairCount(this.host.formData(), ids.fixed, ids.moving)
            : 0;
    }

    /** The half pair's point, while one waits. */
    get half() {
        return this.view?.half ?? null;
    }

    /** The cell whose point the stepper's saved pair misses; null when it has both, while a half pair waits, and without pairs. */
    get missing(): "Fixed" | "Moving" | null {
        const ids = this.host.ids();
        const current = this.current;
        if (!ids || current === null || this.half) return null;
        return pairNotes(this.host.formData(), ids, current).missing;
    }

    /** "Pair 3 of 4", with "· Moving missing" or "· also IR" when they apply; null without pairs. */
    get text(): string | null {
        const ids = this.host.ids();
        const current = this.current;
        if (!ids || current === null) return null;
        const indices = this.indices;
        const parts = [
            `Pair ${indices.indexOf(current) + 1} of ${indices.length}`,
        ];
        if (!this.half) {
            const { shared } = pairNotes(this.host.formData(), ids, current);
            if (this.missing) parts.push(`${this.missing} missing`);
            if (shared.length)
                parts.push(`also ${shared.map(this.host.nameOf).join(", ")}`);
        }
        return parts.join(" · ");
    }

    /** Whether ‹ (-1) or › (1) has a pair to go to; they stop at the ends. */
    canStep(delta: 1 | -1): boolean {
        const indices = this.indices;
        const at = this.current === null ? -1 : indices.indexOf(this.current);
        return at >= 0 && indices[at + delta] !== undefined;
    }

    /** ‹ or ›: the previous or next pair, centred in both cells, and named on row 2. Leaving a half pair drops it. */
    step(delta: 1 | -1): void {
        if (!this.canStep(delta)) return;
        const indices = this.indices;
        const next = indices[indices.indexOf(this.current!) + delta];
        this.host.workspace.setPair(next, null);
        this.centre(next);
        this.host.workspace.notice = this.text;
    }

    /** A press on a point: the stepper goes to its pair. */
    goTo(index: number): void {
        if (index !== this.current) this.host.workspace.setPair(index, null);
    }

    /** Why Delete pair has nothing to remove from the stepper's saved pair; null when it has something. */
    get cantDelete(): string | null {
        const ids = this.host.ids();
        const index = this.current;
        if (!ids || index === null) return null;
        const formData = this.host.formData();
        if (deletePair(formData, ids, index)) return null;
        const shared = this.sharedNames(index);
        return shared
            ? `Nothing to delete: this pair has no Moving point, and ${shared} its Fixed point too`
            : "Nothing to delete: this pair isn't saved yet · Esc takes the point back";
    }

    /** "FAF has" or "IR, FAF have": the other images with the pair's Fixed point; null when none. */
    private sharedNames(index: number): string | null {
        const ids = this.host.ids()!;
        const { shared } = pairNotes(this.host.formData(), ids, index);
        if (!shared.length) return null;
        return `${shared.map(this.host.nameOf).join(", ")} ${shared.length > 1 ? "have" : "has"}`;
    }

    /**
     * Delete pair, or Del: removes the stepper's saved pair at once, keeping a Fixed point another image has, and says on row 2 what stayed.
     * The half point stays for Esc. With nothing to remove it is refused.
     */
    remove(): void {
        const { workspace } = this.host;
        const reason = () => this.cantDelete;
        if (reason() !== null) {
            workspace.refuse(workspace.selectedViewport, reason);
            return;
        }
        const ids = this.host.ids()!;
        const index = this.current!;
        const shared = this.sharedNames(index);
        this.save(deletePair(this.host.formData(), ids, index)!, index);
        this.land(index, this.view!.half);
        this.watchChange("delete");
        workspace.notice = shared
            ? `Pair deleted · its Fixed point stays, as ${shared} it too · Ctrl+Z brings the pair back`
            : "Pair deleted · Ctrl+Z brings it back";
    }

    /** A click here: fills this side of the stepper's pair, or starts a new one; a complete pair saves the whole registration. */
    place(point: ImagePoint): void {
        const ids = this.host.ids();
        const view = this.view;
        if (!ids || !view) return;
        const formData = this.host.formData();
        const { pair, half, save } = placeInPair(
            formData,
            ids,
            this.host.role,
            this.current,
            view.half,
            point,
        );
        if (save) this.save(save, pair);
        // A finished pair moves the stepper on to the next pair missing its Moving point, named on row 2 as ‹ › do.
        const next =
            save && ids.moving
                ? missingMovingAfter(save, ids.fixed, ids.moving, pair)
                : null;
        this.host.workspace.setPair(next ?? pair, half);
        if (next !== null) this.host.workspace.notice = this.text;
        if (save) this.watch(pair);
    }

    /** The save just started for a pair, placed or moved here: if it fails, the pair's note shows on this cell. */
    watch(pair: number): void {
        const { workspace, role } = this.host;
        const saver = workspace.viewSaver;
        if (!saver) return;
        const number = this.indices.indexOf(pair) + 1;
        void saver
            .flush()
            .then(() => workspace.pairFailed(saver, { pair, number, role }));
    }

    /** The save just started for a Delete pair, Undo or Redo: if it fails, row 2 says so. */
    private watchChange(change: ViewChange): void {
        const { workspace } = this.host;
        const saver = workspace.viewSaver;
        if (!saver) return;
        void saver.flush().then(() => workspace.changeFailed(saver, change));
    }

    /** Each cell's point of the pair, the half point included. */
    private pointOf(
        role: "fixed" | "moving",
        index: number,
    ): ImagePoint | null {
        const half = this.half;
        if (half?.role === role && half.index === index) return half.point;
        const id = this.host.ids()?.[role];
        const data = this.host.formData() as Record<string, unknown[]> | null;
        const point = id ? data?.[id]?.[index] : null;
        return (point as ImagePoint | null | undefined) ?? null;
    }

    private centre(index: number): void {
        for (const role of ["fixed", "moving"] as const) {
            const viewer = this.host.workspace.handleAt(VIEW_POSITIONS[role])
                ?.layers?.viewerContext;
            const point = this.pointOf(role, index);
            if (viewer && point) goToPoint(point, viewer);
        }
    }

    /** Tab, with the keyboard cursor on and this cell's half point waiting: the cursor goes on at the same spot in the other cell. */
    keydown({ event, viewerContext }: ViewerEvent<KeyboardEvent>): void {
        const cursor = viewerContext.keyboardCursor;
        if (
            event.key !== "Tab" ||
            event.shiftKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            !cursor.on ||
            this.half?.role !== this.host.role
        )
            return;
        const other = this.host.workspace.handleAt(
            VIEW_POSITIONS[this.host.role === "fixed" ? "moving" : "fixed"],
        )?.layers?.viewerContext;
        if (!other) return;
        event.preventDefault();
        const at = cursor.position;
        other.focus();
        other.keyboardCursor.enter(at);
    }

    /** Esc drops the half point. While a form question places, Esc ends that first. */
    cancel(): boolean {
        const view = this.view;
        if (!view?.half || pointArming.session) return false;
        this.host.workspace.setPair(view.pair, null);
        return true;
    }

    /** The stepper's pair gets the Cursor's selection ring; a half point is drawn with a dashed ring until its partner lands. */
    repaint(viewerContext: ViewerContext) {
        const index = this.current;
        if (index === null) return;
        const point = this.pointOf(this.host.role, index);
        if (!point) return;
        const ctx = viewerContext.context2D;
        const p: Position2D = viewerContext.imageToViewerCoordinates(point);
        const { radius, color } = this.host.marker;
        const half = this.half?.role === this.host.role;
        if (half) {
            ctx.strokeStyle = color;
            ctx.fillStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(p.x, p.y, radius, 0, 2 * Math.PI);
            cased(ctx, () => ctx.stroke());
            ctx.font = "16px sans-serif";
            casedText(ctx, `${index + 1}`, p.x + radius, p.y + radius + 12);
        }
        ctx.strokeStyle = RING_COLOUR;
        ctx.lineWidth = 2;
        ctx.setLineDash(half ? [4, 3] : []);
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + RING_GAP_PX, 0, 2 * Math.PI);
        cased(ctx, () => ctx.stroke());
        ctx.setLineDash([]);
    }
}
