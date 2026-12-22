import type { SaveState } from "$lib/saving/saveTracker.svelte";
import type { Position2D } from "$lib/types";
import { MARK_PX } from "../overlays/ETDRSGridItemOverlay.svelte";
import type { Overlay, ViewerEvent } from "../viewer-utils";
import { CursorPriority, type ViewerContext } from "../viewerContext.svelte";

/** A whole grid's points, as the server stores them. */
export interface GridPoints {
    fovea: Position2D;
    disc_edge: Position2D;
}

/** A failed save while the grader is still with G: the grid stays drawn. */
const CLICK_AGAIN =
    "Couldn't save the grid. Click the disc edge again to retry · Esc cancels";
/** A failed save after the grader left G or the viewport: the grid is gone. */
export const PLACE_AGAIN = "Couldn't save the grid. Place it again with G";

/** What a viewport does for the grid placed in it. */
interface GridDraftHost {
    /** Whether G takes the clicks in this viewport. */
    armed(): boolean;
    /** Whether the grader is still with G in this viewport, asked when a save ends. */
    placing(): boolean;
    /** Runs at the press that places the fovea, before it is placed. */
    start(): void;
    /** Sends the whole grid to the server once and returns its id. */
    create(points: GridPoints): Promise<number>;
    /** Runs once the grid is saved and the draft is gone. */
    saved(id: number): void;
    /** Runs when the save failed after the grader left, once the draft is gone. */
    lost(): void;
}

type Points = Partial<GridPoints>;

/** G in one viewport: places a new grid's fovea, then its disc edge, and holds both until the grid is saved. It stays with the viewport, whatever tool is armed. */
export class GridDraft implements Overlay {
    /** The landmarks placed so far, in image pixels. Replaced, never changed. */
    points: Points = $state.raw({});
    /** What the next press places: 1 the fovea, 2 the disc edge. The fovea's release steps on. */
    step: 1 | 2 = $state(1);
    /** Whether the whole grid is on its way to the server. It stays drawn, and leaving G or the viewport doesn't drop it. */
    saving = $state(false);
    /** The last failed save, shown in the viewport's note, and on the options bar while the grid is still drawn, until the note is closed, the grid goes, or a retry or a new grid starts. */
    failed: string | null = $state(null);
    /** The point a press holds, how far it is from the pointer, and the points before the press. */
    private press: {
        point: keyof GridPoints;
        offset: Position2D;
        before: Points;
        /** Whether Space holds it, not the pointer. */
        space: boolean;
    } | null = null;
    private sending: Promise<void> = Promise.resolve();

    constructor(private readonly host: GridDraftHost) {}

    /** An error while a whole grid that couldn't be saved is drawn, or while a failure is shown. A fovea, or a disc edge still held, counts as nothing. */
    get saveState(): SaveState {
        if (this.saving) return "saving";
        const sent = this.press?.before ?? this.points;
        return sent.disc_edge || this.failed !== null ? "error" : "synced";
    }

    /** Resolves when no grid is being saved. A failed one isn't sent again: the grader clicks its disc edge for that. */
    flush(): Promise<void> {
        return this.sending;
    }

    /** Takes the half-placed grid away and saves nothing; does nothing while a grid is being saved. */
    drop(): void {
        if (this.saving) return;
        // With no grid here, the failure is about one that has gone, so it stays.
        if (this.step === 2) this.failed = null;
        this.points = {};
        this.step = 1;
        this.press = null;
    }

    /** Esc: takes back the press, else the half-placed grid; a grid being saved is not half placed. */
    cancel(): boolean {
        if (this.cancelPress()) return true;
        if (this.step === 1 || this.saving) return false;
        this.drop();
        return true;
    }

    private cancelPress(): boolean {
        if (!this.press) return false;
        this.points = this.press.before;
        this.press = null;
        return true;
    }

    private onFovea({
        viewerContext,
        cursor,
    }: ViewerEvent<PointerEvent | KeyboardEvent>): boolean {
        const { fovea } = this.points;
        if (!fovea) return false;
        const { x, y } = viewerContext.imageToViewerCoordinates(fovea);
        return Math.hypot(x - cursor.x, y - cursor.y) <= MARK_PX;
    }

    private hold(
        e: ViewerEvent<PointerEvent | KeyboardEvent>,
        space: boolean,
    ): void {
        if (this.press) return;
        if (this.step === 1) {
            this.failed = null;
            this.host.start();
        }
        const { fovea } = this.points;
        const { x, y } = e.position;
        // On the fovea's mark the press drags the fovea, from where it was grabbed.
        const offset =
            fovea && this.onFovea(e)
                ? { x: fovea.x - x, y: fovea.y - y }
                : { x: 0, y: 0 };
        this.press = {
            point: !fovea || this.onFovea(e) ? "fovea" : "disc_edge",
            offset,
            before: this.points,
            space,
        };
        this.follow(e);
    }

    private follow({
        position,
    }: ViewerEvent<PointerEvent | KeyboardEvent>): void {
        if (!this.press) return;
        const { point, offset } = this.press;
        this.points = {
            ...this.points,
            [point]: { x: position.x + offset.x, y: position.y + offset.y },
        };
    }

    private release(
        e: ViewerEvent<PointerEvent | KeyboardEvent>,
        space: boolean,
    ): void {
        const { press } = this;
        if (press?.space !== space) return;
        this.press = null;
        if (press.point === "fovea") this.step = 2;
        // A disc edge on the fovea's mark would make a grid of no size.
        else if (this.onFovea(e)) this.points = press.before;
        else this.sending = this.save();
    }

    private async save(): Promise<void> {
        this.saving = true;
        this.failed = null;
        let id: number;
        try {
            id = await this.host.create(this.points as GridPoints);
        } catch {
            this.saving = false;
            // The grid stays drawn, and the next disc edge sends it again; not after the grader left.
            if (this.host.placing()) this.failed = CLICK_AGAIN;
            else {
                this.drop();
                this.host.lost();
            }
            return;
        }
        this.saving = false;
        this.drop();
        this.host.saved(id);
    }

    pointerdown(e: ViewerEvent<PointerEvent>) {
        // Shift+drag pans.
        if (this.host.armed() && e.event.button === 0 && !e.modifiers.shift)
            this.hold(e, false);
    }

    pointermove(e: ViewerEvent<PointerEvent>) {
        this.follow(e);
    }

    pointerup(e: ViewerEvent<PointerEvent>) {
        this.release(e, false);
    }

    keydown(e: ViewerEvent<KeyboardEvent>) {
        const { event, viewerContext } = e;
        if (event.code !== "Space" || !this.host.armed()) return;
        event.preventDefault();
        // Space acts at the pointer, so only in the viewport the pointer is over.
        if (!event.repeat && viewerContext.active) this.hold(e, true);
    }

    keyup(e: ViewerEvent<KeyboardEvent>) {
        if (e.event.code === "Space") this.release(e, true);
    }

    /** A point counts on release, and after these there is none. */
    pointercancel() {
        this.cancelPress();
    }

    blur() {
        this.cancelPress();
    }

    repaint(viewerContext: ViewerContext) {
        if (this.host.armed())
            viewerContext.claimCursor("crosshair", CursorPriority.Tool);
    }
}
