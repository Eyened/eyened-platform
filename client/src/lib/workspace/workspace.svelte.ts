import { tick, untrack } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { formAnnotations } from "$lib/data/stores.svelte";
import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
import type { Saver } from "$lib/saving/saveTracker.svelte";
import {
    pointArming,
    type FormPointSession,
} from "$lib/forms/pointArming.svelte";
import { openFormTarget } from "$lib/forms/openFormTarget";
import {
    canPlaceOnViewer,
    type PointCoordinateSpace,
} from "$lib/forms/pointSchema";
import { ENHANCE_ONLY, type DrawTarget } from "$lib/layers/drawBinding";
import type { GridLayers } from "$lib/layers/gridLayers.svelte";
import type { LayerSelection } from "$lib/layers/layerSelection.svelte";
import type { Scale, ScalePick } from "$lib/layers/imageScale";
import type { PointTarget } from "$lib/layers/pointsets";
import type { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";
import type { HalfPair } from "$lib/layers/pairs";
import type { PairDraft } from "$lib/viewer/tools/PairDraft";
import type { EnfaceOverlaySourceResolved } from "$lib/registration/resolveEnfaceOverlaySources";
import {
    CIRCLE_SIZES,
    type CircleSize,
} from "$lib/viewer/overlays/etdrsCircles";
import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
import { OPEN_FLOATING, OPEN_TOOLTIP } from "$lib/viewer/viewer-utils";
import { DistanceLines } from "$lib/layers/distanceLines.svelte";
import type { GridDraft } from "$lib/viewer/tools/GridDraft.svelte";
import { ImageHistory } from "$lib/webgl/imageHistory.svelte";
import type { PointTool } from "$lib/viewer/tools/PointTool.svelte";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type { SegmentationContext } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import { instanceIdFromImageId } from "$lib/viewer-window/viewerViewState";
import {
    DEFAULT_PRESET_ID,
    getPreset,
    smallestRowFor,
    type Preset,
} from "./presets";
import {
    changePreset,
    fillPage,
    frameSetNeighbour,
    pageCount as countPages,
    pruneSlots,
    sortCatalogue,
    swapSlots,
    type ArrangeOrder,
    type Axis,
    type CatalogueEntry,
    type Slot,
} from "./workspaceRules";
import type { PairMode, ViewportBlend } from "$lib/layers/viewportBlend.svelte";
import type { LocalizerLines } from "$lib/layers/localizerLines.svelte";
import type { WorkspaceUrlState } from "./workspaceUrl";
import {
    MAGNIFIER_DEFAULTS,
    type MagnifierPrefs,
    type MagnifierSource,
} from "./magnifier";
import { clampSize, PAINT_DEFAULTS, sizeKey, type PaintPrefs } from "./paint";
import type { LayerSectionId } from "$lib/layers/layerSections";
import {
    readLayerArea,
    readLayerSections,
    writeLayerArea,
    writeLayerSections,
    writeMagnifier,
    writePaint,
} from "./workspacePrefs";
import {
    toolById,
    type SegmentMethod,
    type ToolGroup,
    type ToolId,
} from "./tools/registry";

export interface WorkspaceOptions {
    /** Receives the URL state after every change; the loader passes workspaceUrl's writer. */
    writeUrl?: (state: WorkspaceUrlState) => void;
    /** Whether the thumbnail strip starts on; on when missing. */
    strip?: boolean;
    /** Whether strip tiles start following the crosshair; on when missing. */
    stripTracking?: boolean;
    /** The Magnifier's stored settings; the defaults when missing. */
    magnifier?: MagnifierPrefs;
    /** Brush and Enhance settings; the defaults when missing. */
    paint?: PaintPrefs;
    /** Tools the task's `layout.hide` takes away; none when missing. */
    hiddenTools?: readonly ToolId[];
}

/** What Layers acts on: one viewport's viewer, its segmentation state and its layer state. */
export interface LayersTarget {
    readonly viewerContext: ViewerContext;
    readonly mainViewerContext: MainViewerContext;
    /** This viewport's selection: what the Selected pane shows and tools edit. */
    readonly selection: LayerSelection;
    /** ETDRS grids state, kept while Layers remounts its sections. */
    readonly grids: GridLayers;
    /** The image's scale for Distance and the ETDRS circle; null when nothing gives one. */
    readonly scale: Scale | null;
    /** This viewport's image's distance lines, shared with every viewport showing it. */
    readonly distance: DistanceLines;
    /** The OCT projections this viewport's image shows, in strip order, with this viewport's modes. */
    readonly projectionSources: EnfaceOverlaySourceResolved[];
    /** This viewport's localizer lines: the mode and the B-scan positions it draws. */
    readonly localizer: LocalizerLines;
    /** The registration R edits here, and why R can't act. */
    readonly pointTarget: PointTarget;
    /** The current segmentation Segment writes into here, or why it can't. */
    readonly drawTarget: DrawTarget;
    /** The grid G is placing here, until it is saved. */
    readonly gridDraft: GridDraft;
    /** The registration view's pairs, in its Fixed and Moving; null elsewhere. */
    readonly pairs?: PairDraft | null;
    /** R's tool for the registration it edits, when there is one. */
    readonly pointTool: PointTool | undefined;
    /** The tool of each registration drawn here, by id. */
    readonly pointTools: ReadonlyMap<number, PointTool>;
    /** The armed form point field's tool in this viewport. */
    readonly formPointTool?: PointTool;
    /** This viewport's blend, kept while it is mounted. */
    readonly blend: ViewportBlend;
}

/** What the palette and the options bar need from one viewport. */
export interface ViewportHandle {
    /** Screen pixels per image pixel, in percent. */
    readonly zoomPercent: number;
    zoomBy(factor: number): void;
    reset(): void;
    /** The viewport's layers; Layers lists them while it is selected. */
    readonly layers?: LayersTarget;
}

/** Which viewer of the registration view a viewport is. */
export type ViewRole = "fixed" | "moving" | "blend";

/** The registration view's viewers attach below the grid's positions, which start at 0. */
export const VIEW_POSITIONS: Readonly<Record<ViewRole, number>> = {
    fixed: -1,
    moving: -2,
    blend: -3,
};

/** One registration's Fixed and Moving above their Blend, shown in place of the grid. Never in the URL. */
export interface RegistrationView {
    /** Null for a New registration, until its first complete pair creates it. */
    id: number | null;
    fixed: string;
    /** Null until a strip or Images panel pick loads one. */
    moving: string | null;
    /** The selected cell: picks from Images or the strip load into it, and the options bar acts on it. */
    target: "fixed" | "moving";
    mode: "overlay" | "checker" | "flicker";
    /** The point index the stepper was put on; null until then, so it starts by the rule. */
    pair: number | null;
    /** The pair's one placed point, not stored and not saved until its partner lands. */
    half: HalfPair | null;
    /** The view's own undo history of its registration's changes; it ends with the view. */
    history: ImageHistory;
    /** A New registration's pairs while it is being created; null before its first pair and once it has an id. */
    unsaved: unknown;
    /** A New registration's create, from its first complete pair until it has an id. */
    create: NewRegistration | null;
    /** The pair whose save failed, until a save works. */
    failed: PairFailure | null;
    /** A Delete pair, Undo or Redo whose save failed, until a save works. It has no note on a cell, and Show leaves the view for it. */
    changeFailed: ViewChange | null;
}

/** A change in the registration view that isn't a pair placed or moved. */
export type ViewChange = "delete" | "undo" | "redo";

const CHANGE_NAMES: Record<ViewChange, string> = {
    delete: "the deleted pair",
    undo: "the undo",
    redo: "the redo",
};

/** A New registration's create: its saver, and its next edit, which the saver sends once the create has an id. */
export interface NewRegistration {
    /** Its id once it is stored. */
    id: number | null;
    saver: DebouncedSaver<unknown>;
    edit(formData: unknown): void;
}

/** A pair whose save failed: its point index, its number on the stepper, the cell it was finished in, and whether its note was closed. */
export interface PairFailure {
    pair: number;
    number: number;
    role: "fixed" | "moving";
    closed: boolean;
}

/** A form question that places points: its form, and the kind of image its points go on. */
export interface PointQuestion {
    formId: number | undefined;
    coordinateSpace: PointCoordinateSpace;
}

/** Where a form question's points go now. */
export interface PointPlaces {
    /** The form's open images. */
    readonly imageIds: readonly string[];
    /** Whether a viewport shows one of them, of the right kind or not. */
    readonly shown: boolean;
    /** The positions that take the click, the first viewport first: the form's image and the right kind of image. In the registration view these are Fixed's and Moving's. */
    readonly positions: readonly number[];
    /** The form's target and where to click: "OD · CF · 2024-03-12 (viewport 1)", or the target alone when no viewport takes the click. */
    readonly where: string;
}

const LIST = new Intl.ListFormat("en-GB");

/** Says which image a form question's points go on, and to open it when no viewport shows it. */
export const pointsGoOn = ({ where, shown }: PointPlaces) =>
    `These points go on ${where}${shown ? "" : ". Open it first."}`;

/** The options bar's controls that keys press. */
export interface BarKeys {
    remove: (() => void) | null;
    step: ((delta: 1 | -1) => void) | null;
}

export const NO_BAR_KEYS: BarKeys = { remove: null, step: null };

/** Where a refusal's note shows: in a viewer, or in an empty viewport, by its position. */
export type NotePlace = ViewportHandle | number;

/** A press or key that was refused. It stands while `reason` still gives the same text. */
export interface Refusal {
    readonly text: string;
    readonly reason: () => string | null;
}

const OFF_IN_VIEW = "Not available in the registration view";

const emptyText = (position: number) =>
    `Viewport ${position + 1} is empty. Choose an image.`;

const stands = (refusal: Refusal) => refusal.reason() === refusal.text;

/** The state of one viewer window: the catalogue, the slots and how they page. Positions are 0-based. */
export class Workspace {
    /** Open images, sorted by `arrange`. */
    entries: CatalogueEntry[] = $state.raw([]);
    /** Whether the thumbnail strip shows above the grid. */
    strip = $state(true);
    /** Whether strip tiles follow the crosshair: tile cursor and OCT tile slice. */
    stripTracking = $state(true);
    /** The Magnifier's settings, stored per browser. */
    magnifier: MagnifierPrefs = $state.raw({ ...MAGNIFIER_DEFAULTS });
    /** The viewport the pointer was last over; the Magnifier shows it. */
    magnifierSource: MagnifierSource | null = $state.raw(null);
    /** Brush and Enhance settings, stored per browser. */
    paint: PaintPrefs = $state.raw({ ...PAINT_DEFAULTS });
    /** X for every Segment method: Erase and Decrease instead of Paint and Increase. This session only. */
    remove = $state(false);
    /** Questionable and Dilate / Erode: off again when the target changes or a tool other than Segment is armed. */
    questionable = $state(false);
    dilateErode = $state(false);
    /** One ETDRS fraction for the viewer: fovea to disc edge × fraction = 3 mm. This session only. */
    etdrsFraction = $state(0.85);
    /** The registration view's Blend Hide overlays: pressed until the grader lets go of it, so the Blend shows the alignment. This session only. */
    readonly blendHideToggle = $state({ on: true });
    /** The scale source the grader picked, per image; this session only. */
    readonly scalePicks = new SvelteMap<string, ScalePick>();
    /** The ETDRS circle's size; this session only. */
    circleSize: CircleSize = $state("C1");
    /** The open Layers sections; stored per browser. */
    layerSections: Record<LayerSectionId, boolean> =
        $state.raw(readLayerSections());
    /** Area on Segmentations rows and in the Selected pane; stored per browser. */
    layerArea = $state(readLayerArea());
    arrange: ArrangeOrder = $state("opened");
    preset: Preset = $state.raw(getPreset(DEFAULT_PRESET_ID)!);
    page = $state(1);
    slots: Slot[] = $state.raw([{ id: 0, imageId: null }]);
    colSizes: number[] = $state.raw([1]);
    rowSizes: number[] = $state.raw([1]);
    selected = $state(0);
    maximised: number | null = $state(null);
    /** False until `hydrate` has run; viewports say "Loading images…" until then. */
    loaded = $state(false);
    /** Text for the polite live region. */
    announcement = $state("");
    /** The armed palette tool; the Cursor whenever no other is. */
    armedTool: ToolId = $state("cursor");
    /** How Segment draws: the method used last. This session only. */
    method: SegmentMethod = $state("brush");
    /** The open "Paint into" list: what is typed in its Feature box, and whether Enter picks the highlighted entry. Null while it is closed. */
    paintInto: { typed: string; choosing: boolean } | null = $state(null);
    /** Whether R's list is open. Arming R in the grid opens it, as its pick is the next step. */
    registrationList = $state(false);
    /** The two-image mode a viewport's blend was put in last; the next one starts in it. The registration view's Blend doesn't set it. This session only. */
    blendMode: PairMode = $state("overlay");
    /** Each band's last picked tool, shown by its slot when the band is folded. */
    lastPick: Record<ToolGroup, ToolId> = $state({
        Cursor: "cursor",
        View: "zoom",
        Measure: "distance",
        Make: "segment",
    });
    /** Tools this task hides; they never arm. */
    readonly hiddenTools: readonly ToolId[];
    /** The images a Grading row or group under the pointer or focus is about; viewports and tiles outline them. */
    highlightedImages: readonly string[] = $state.raw([]);
    /** What Del and `[` `]` press: the options bar's Delete and its ‹ › (or size), null where the bar shows none. The bar sets it. */
    barKeys: BarKeys = $state.raw(NO_BAR_KEYS);

    catalogue = $derived(this.entries.map((e) => e.imageId));
    pageCount = $derived(countPages(this.catalogue.length, this.slots.length));
    /** More images than the slots show. */
    showPager = $derived(this.catalogue.length > this.slots.length);
    pagerText = $derived.by(() => {
        const n = this.catalogue.length;
        const first = Math.min((this.page - 1) * this.slots.length + 1, n);
        const last = Math.min(this.page * this.slots.length, n);
        return `Images ${first}–${last} of ${n}`;
    });

    /** The open registration view; null shows the grid. */
    registrationView: RegistrationView | null = $state.raw(null);
    /** 1-based numbers of the viewports showing each image; none while the registration view covers the grid. */
    slotNumbers = $derived(
        this.slots.reduce<Record<string, number[]>>(
            (out, slot, i) =>
                slot.imageId && !this.registrationView
                    ? {
                          ...out,
                          [slot.imageId]: [...(out[slot.imageId] ?? []), i + 1],
                      }
                    : out,
            {},
        ),
    );

    private readonly viewports = new SvelteMap<number, ViewportHandle>();
    /** The selected viewport's position, or that of the registration view's targeted viewer. */
    private readonly selectedPosition = $derived(
        this.registrationView
            ? VIEW_POSITIONS[this.registrationView.target]
            : this.selected,
    );
    /** The selected viewport's handle, or the registration view's targeted viewer; null while it is empty. */
    selectedViewport = $derived(
        this.viewports.get(this.selectedPosition) ?? null,
    );

    /** Where a pick shows its image, as `loadSelected` does: the selected viewport, or the registration view's Fixed or Moving. `label` goes on a button, `place` in a sentence. */
    showTarget = $derived.by(
        (): { label: string; place: string; imageId: string | null } => {
            const view = this.registrationView;
            if (view) {
                const name = view.target === "fixed" ? "Fixed" : "Moving";
                return { label: name, place: name, imageId: view[view.target] };
            }
            const n = `${this.selected + 1}`;
            return {
                label: n,
                place: `viewport ${n}`,
                imageId: this.slots[this.selected]?.imageId ?? null,
            };
        },
    );
    /** The gestures that show an image there: the tooltip of an Images row and of a strip tile. The registration view takes no drop. */
    showGesture = $derived(
        `Double-click${this.registrationView ? " or Enter" : ", Enter or drag"} to show it in ${this.showTarget.place}`,
    );

    /** The last refusal, until the grader's next action. */
    private refusal: Refusal | null = $state.raw(null);
    /** What an action just did, for row 2, until the grader's next action. */
    get notice(): string | null {
        return this.done?.stands() ? this.done.text : null;
    }
    set notice(text: string | null) {
        this.done = text === null ? null : { text, stands: () => true };
    }
    private done: { text: string; stands: () => boolean } | null =
        $state.raw(null);
    /** Each viewport's last refusal, until its note has faded. */
    private readonly notes = new SvelteMap<NotePlace, Refusal>();

    /** Where leaving the registration view still has to select the registration and move focus, while Fixed loads there. */
    private landing: {
        position: number;
        imageId: string;
        id: number | null;
    } | null = null;
    /** The open "Leave the registration view without saving"; answerLeaveView answers it. */
    leaveQuestion = $state(false);
    private leaveAnswer: ((left: boolean) => void) | null = null;
    private nextId = 1;
    /** True once the grader (or the URL) named a layout; only then is it carried to the next set. */
    private layoutChosen = false;
    private sliceIndex: Record<string, number> = {};
    /** Images whose B-scan the grader locked; kept until reload, like the remembered slice. */
    private readonly lockedIds = new SvelteSet<string>();
    /** Distance lines per image, kept while the image moves between viewports; this session only. */
    private readonly distanceLines = new SvelteMap<string, DistanceLines>();
    /** Open images in the order they were opened; every Arrange sort starts from it. */
    // ASSUMPTION: sorts start from the opened list, so ties keep the opened order (plan decision 17).
    private opened: CatalogueEntry[] = [];
    private readonly writeUrl: ((state: WorkspaceUrlState) => void) | undefined;

    constructor(options: WorkspaceOptions = {}) {
        this.writeUrl = options.writeUrl;
        this.strip = options.strip ?? true;
        this.stripTracking = options.stripTracking ?? true;
        this.magnifier = options.magnifier ?? { ...MAGNIFIER_DEFAULTS };
        this.paint = options.paint ?? { ...PAINT_DEFAULTS };
        this.hiddenTools = options.hiddenTools ?? [];
    }

    /** The first state once the catalogue has loaded: v= wins, then a named layout, then one viewport with the first image. */
    hydrate(entries: readonly CatalogueEntry[], url: WorkspaceUrlState): void {
        this.arrange = url.arrange;
        this.opened = [...entries];
        this.entries = sortCatalogue(this.opened, url.arrange);
        const v = url.v.map((e) =>
            e && this.catalogue.includes(e.id) ? e : null,
        );
        for (const e of v) {
            if (e?.index !== undefined) this.sliceIndex[e.id] = e.index;
        }
        const named = url.layout ? getPreset(url.layout) : undefined;
        this.layoutChosen = named !== undefined;
        if (v.some((e) => e !== null)) {
            this.reset(named ?? smallestRowFor(v.length).presets[0]);
            this.slots = this.slots.map((slot, i) => ({
                id: slot.id,
                imageId: v[i]?.id ?? null,
            }));
            this.page = Math.min(url.page, this.pageCount);
        } else if (named) {
            this.reset(named);
            this.applyPreset(named);
            this.fill(Math.min(url.page, this.pageCount));
        } else {
            this.reset(getPreset(DEFAULT_PRESET_ID)!);
            this.fill(1);
        }
        this.persist();
        this.loaded = true;
    }

    setPreset(id: string): void {
        const preset = getPreset(id);
        if (!preset) return;
        this.layoutChosen = true;
        this.applyPreset(preset);
        this.announcePage();
        this.persist();
    }

    turnPage(page: number): void {
        const next = Math.min(Math.max(page, 1), this.pageCount);
        if (next === this.page) return;
        this.fill(next);
        this.announcePage();
        this.persist();
    }

    load(position: number, imageId: string): void {
        this.setSlot(position, imageId);
    }

    close(position: number): void {
        this.setSlot(position, null);
    }

    swap(a: number, b: number): void {
        if (a === b || !this.slots[a] || !this.slots[b]) return;
        this.slots = swapSlots(this.slots, a, b);
        this.announcement = `Viewports ${a + 1} and ${b + 1} swapped`;
        this.persist();
    }

    setArrange(order: ArrangeOrder): void {
        this.arrange = order;
        this.entries = sortCatalogue(this.opened, order);
        this.fill(1);
        this.announcePage();
        this.persist();
    }

    select(position: number): void {
        if (position === this.selected) return;
        // Blend's list is for the viewport it opened in.
        if (this.isArmed("blend")) this.arm("cursor");
        this.landing = null;
        this.paintInto = null;
        this.endRefusal();
        this.endRegionBox();
        const before = this.selectedTarget;
        this.selected = position;
        // At once, as the press that selects a viewport may start a stroke there.
        if (this.selectedTarget !== before) this.resetDrawToggles();
    }

    /** The segmentation Segment writes into in the selected viewport; viewports of one image share it. */
    private get selectedTarget() {
        return this.selectedViewport?.layers?.mainViewerContext
            .segmentationContext.segmentationItem;
    }

    toggleMaximise(position: number): void {
        this.maximised = this.maximised === position ? null : position;
    }

    /** The last set's selected and maximised viewports, by position; the first one when this set has fewer. */
    restoreViewports(selected: number, maximised: number | null): void {
        const fit = (position: number) =>
            position < this.slots.length ? position : 0;
        this.selected = fit(selected);
        this.maximised = maximised === null ? null : fit(maximised);
    }

    setTracks(axis: Axis, sizes: number[]): void {
        if (axis === "col") this.colSizes = sizes;
        else this.rowSizes = sizes;
    }

    /** Previous / Next FrameSet for the selected viewport. */
    stepFrameSet(delta: 1 | -1): void {
        const imageId = this.slots[this.selected]?.imageId;
        if (!imageId) return;
        const next = frameSetNeighbour(this.entries, imageId, delta);
        if (next) this.load(this.selected, next);
    }

    /** A changed instance set: slots showing an image that left become empty. */
    prune(instanceIds: readonly string[]): void {
        this.drop((imageId) =>
            instanceIds.includes(instanceIdFromImageId(imageId)),
        );
    }

    /** An image that turned out not to exist, such as an en face the loader didn't make: out of the catalogue, its slots emptied. */
    removeImage(imageId: string): void {
        this.drop((id) => id !== imageId);
    }

    private drop(keep: (imageId: string) => boolean): void {
        this.opened = this.opened.filter((e) => keep(e.imageId));
        this.entries = this.entries.filter((e) => keep(e.imageId));
        this.page = Math.min(this.page, this.pageCount);
        const view = this.registrationView;
        const leave =
            view !== null &&
            (!keep(view.fixed) || (view.moving !== null && !keep(view.moving)));
        const { slots, emptied } = pruneSlots(this.slots, keep);
        if (emptied > 0) {
            this.slots = slots;
            this.announcement = `${emptied} ${emptied === 1 ? "viewport" : "viewports"} emptied`;
            this.persist();
        }
        // After the slots, so a removed Fixed isn't found in them.
        if (leave) this.closeRegistrationView();
    }

    /** Appended to the opened order and sorted into the catalogue; the current page refills only on the next page turn. */
    addImages(entries: readonly CatalogueEntry[]): void {
        const fresh = entries.filter(
            (e) => !this.catalogue.includes(e.imageId),
        );
        if (!fresh.length) return;
        this.opened = [...this.opened, ...fresh];
        this.entries = sortCatalogue(this.opened, this.arrange);
    }

    peekIndex(imageId: string, depth: number): number | undefined {
        const index = this.sliceIndex[imageId];
        return index !== undefined && depth > 1 && index < depth
            ? index
            : undefined;
    }

    recordIndex(imageId: string, index: number, depth: number): void {
        if (
            depth <= 1 ||
            !Number.isInteger(index) ||
            index < 0 ||
            index >= depth
        )
            return;
        if (this.sliceIndex[imageId] === index) return;
        this.sliceIndex[imageId] = index;
        if (this.slots.some((slot) => slot.imageId === imageId)) this.persist();
    }

    isLocked(imageId: string): boolean {
        return this.lockedIds.has(imageId);
    }

    setLocked(imageId: string, on: boolean): void {
        if (on) this.lockedIds.add(imageId);
        else this.lockedIds.delete(imageId);
    }

    /** An image's distance lines, made the first time they are asked for. */
    distanceLinesFor(imageId: string): DistanceLines {
        let lines = this.distanceLines.get(imageId);
        if (!lines) {
            lines = new DistanceLines();
            this.distanceLines.set(imageId, lines);
        }
        return lines;
    }

    /** Cancels a waiting region box, in whichever viewport it is. */
    private endRegionBox(): void {
        for (const { layers } of this.viewports.values())
            if (layers)
                layers.mainViewerContext.segmentationContext.regionToolActive =
                    false;
    }

    /** The options bar stops warning about creates that failed, in every viewport. */
    private endFailedCreates(): void {
        for (const { layers } of this.viewports.values())
            if (layers)
                layers.mainViewerContext.segmentationContext.createFailed =
                    null;
    }

    private dropHalfDrawnLines(): void {
        for (const lines of this.distanceLines.values())
            if (lines.drawing) lines.remove(lines.drawing);
    }

    /** A key or a menu pick: arms a modal tool; Reset view, the one action, resets the selected viewport. Segment takes the method used last unless given one, and Brush where Enhance can't work. */
    arm(id: ToolId, method: SegmentMethod = this.method): void {
        // One gate for the palette, the keys and Layers' buttons.
        if (this.hiddenTools.includes(id) || this.cantArmReason(id)) return;
        const tool = toolById(id);
        if (tool.kind === "action") {
            this.selectedViewport?.reset();
            return;
        }
        this.endRefusal();
        this.endRegionBox();
        this.notes.clear();
        // Segment without a target starts with choosing one; a switch of method is no new start.
        const layers = this.selectedViewport?.layers;
        this.paintInto =
            id === "segment" &&
            !this.isArmed("segment") &&
            layers?.drawTarget.name === null &&
            !layers.mainViewerContext.segmentationContext.creating
                ? { typed: "", choosing: false }
                : null;
        // One tool at a time: an armed form point field saves and stops. Another tool also takes a placed point away.
        if (pointArming.session || id !== this.armedTool) pointArming.disarm();
        if (id === "segment")
            this.method =
                method === "enhance" && this.cantEnhanceReason
                    ? "brush"
                    : method;
        else this.resetDrawToggles();
        if (id !== this.armedTool) {
            this.dropHalfDrawnLines();
            this.endFailedCreates();
        }
        this.armedTool = id;
        this.lastPick = { ...this.lastPick, [tool.group]: id };
        // In the view R's list stays shut, so pressing R again goes on placing. In the grid it opens on a 2D image, even the eye's only one, as the list is greyed on any other.
        this.registrationList =
            id === "registration" &&
            !this.registrationView &&
            !!this.selectedViewport?.layers?.viewerContext.image.is2D;
    }

    /** Esc: takes back the first of these that applies, in this order, or does nothing. It never resets a view and never deletes finished work. */
    escape(): void {
        // An open tooltip or popover closes itself on this press.
        if (document.querySelector(`${OPEN_TOOLTIP}, ${OPEN_FLOATING}`)) return;
        const viewers = [...this.viewports.values()].flatMap(
            ({ layers }) => layers?.viewerContext ?? [],
        );
        // Not `some`: a line started in one viewport and a press in another both go.
        if (viewers.filter((viewer) => viewer.cancel()).length > 0) return;
        const cursor = viewers
            .map((viewer) => viewer.keyboardCursor)
            .find(({ on }) => on);
        if (cursor) {
            cursor.leave();
            return;
        }
        if (!this.isArmed("cursor")) {
            this.arm("cursor");
            return;
        }
        const layers = this.selectedViewport?.layers;
        // In the registration view the stepper's pair is the selection, and it can't be cleared.
        if (!this.registrationView && layers?.selection.value) {
            layers.mainViewerContext.highlightedSegmentationItem = undefined;
            layers.selection.select(null);
            return;
        }
        void this.leaveRegistrationView();
    }

    /** Why the pages and the layout can't change now: the registration view covers the grid. Null in the grid. */
    get cantChangeGridReason(): string | null {
        return this.registrationView ? OFF_IN_VIEW : null;
    }

    /** Why a tool can't be armed now, whether or not it is armed; null when it can. */
    cantArmReason(id: ToolId): string | null {
        if (this.registrationView && toolById(id).offInRegistrationView)
            return OFF_IN_VIEW;
        return id === "blend" ? this.cantBlendReason : null;
    }

    /** Blend acts at once on the selected viewport, so it needs a 2D image there. */
    private get cantBlendReason(): string | null {
        const layers = this.selectedViewport?.layers;
        if (layers)
            return layers.viewerContext.image.is2D
                ? null
                : "Blend works on a fundus or en-face image. Select one.";
        // ASSUMPTION: the wording for an image that is loading or couldn't load.
        return this.loaded && this.slots[this.selected]?.imageId === null
            ? emptyText(this.selected)
            : `Viewport ${this.selected + 1}'s image isn't loaded.`;
    }

    /** Which viewports take a form question's click, and how the texts name them. Worked out from the images open now, so an image added later counts. */
    pointPlaces({ formId, coordinateSpace }: PointQuestion): PointPlaces {
        // A form whose images the client never loaded can't be named.
        const { imageIds, name } = openFormTarget(formId, this.catalogue) ?? {
            imageIds: [],
            name: "an image that isn't open",
        };
        const view = this.registrationView;
        const shown = view
            ? [
                  {
                      position: VIEW_POSITIONS.fixed,
                      imageId: view.fixed,
                      label: "Fixed",
                  },
                  {
                      position: VIEW_POSITIONS.moving,
                      imageId: view.moving,
                      label: "Moving",
                  },
              ]
            : this.slots.map(({ imageId }, position) => ({
                  position,
                  imageId,
                  label: `${position + 1}`,
              }));
        const theirs = shown.filter(
            ({ imageId }) => imageId !== null && imageIds.includes(imageId),
        );
        const takers = theirs.filter(({ position, imageId }) => {
            // Not until the viewport's viewer shows the image.
            const image = this.handleAt(position)?.layers?.viewerContext.image;
            return (
                image?.image_id === imageId &&
                canPlaceOnViewer(coordinateSpace, image).ok
            );
        });
        const labels = LIST.format(takers.map(({ label }) => label));
        const noun = takers.length === 1 ? "viewport" : "viewports";
        return {
            imageIds,
            shown: theirs.length > 0,
            positions: takers.map(({ position }) => position),
            where: !takers.length
                ? name
                : `${name} (${view ? labels : `${noun} ${labels}`})`,
        };
    }

    /** Where the points of the form question go that is placing, or whose placed point is still drawn; null without one. Kept, as every repaint asks for it. */
    readonly drawnPlaces = $derived.by((): PointPlaces | null => {
        const session = pointArming.drawn;
        return (
            session &&
            this.pointPlaces({
                formId: session.formId,
                coordinateSpace: session.analysis.coordinateSpace,
            })
        );
    });

    /** The same while the question is placing; null once its point is placed. */
    get armedPlaces(): PointPlaces | null {
        return pointArming.session && this.drawnPlaces;
    }

    /** The selected viewport if it is one of these positions, else the first of them; undefined when there are none. */
    selectedOrFirst(positions: readonly number[]): number | undefined {
        return positions.includes(this.selectedPosition)
            ? this.selectedPosition
            : positions[0];
    }

    /** A form question starts placing, in a viewport that takes its click; with none the selection stays. The Cursor is armed first, so no other tool waits underneath. */
    place(session: FormPointSession): void {
        const { positions } = this.pointPlaces({
            formId: session.formId,
            coordinateSpace: session.analysis.coordinateSpace,
        });
        const position = this.selectedOrFirst(positions);
        if (position !== undefined) {
            if (this.registrationView)
                this.setViewTarget(
                    position === VIEW_POSITIONS.fixed ? "fixed" : "moving",
                );
            else {
                this.select(position);
                // Another maximised viewport would hide this one.
                if (this.maximised !== null) this.maximised = position;
            }
        }
        // Arming a tool ends placing, so the question comes last.
        this.arm("cursor");
        pointArming.arm(session);
        // The next press is the point's, so it mustn't be spent on closing a panel.
        void this.closePanel?.();
    }

    /** A one-point question has its point on this image: placing ends, so a later click can't change the answer. Row 2 says so while the point is there. */
    pointPlaced(publicId: string): void {
        pointArming.finish();
        const session = pointArming.placed;
        this.done = {
            text: "Point placed · Move in the form window changes it",
            stands: () =>
                session !== null &&
                pointArming.placed === session &&
                session.getPoints(publicId).some((point) => point !== null),
        };
    }

    /** Why the armed tool can't act in a viewport, the selected one by default; null when it can. The registration view's Blend takes only the Cursor, and says why for R. An armed form point field takes the tool's place, and names a wrong image before a wrong kind of image. */
    cantActReason(
        viewport: ViewportHandle | null = this.selectedViewport,
    ): string | null {
        const places = this.armedPlaces;
        if (!viewport) {
            if (!places) return this.emptyReason(this.selected);
            // While another viewport takes the click, row 2's instruction names it.
            return places.positions.length > 0 ? null : pointsGoOn(places);
        }
        const { layers } = viewport;
        const blend = viewport === this.handleAt(VIEW_POSITIONS.blend);
        if (!layers || (blend && !this.isArmed("registration"))) return null;
        // A waiting region box takes the drag, whatever tool is armed.
        if (layers.mainViewerContext.segmentationContext.regionToolActive)
            return null;
        if (places) {
            const { image } = layers.viewerContext;
            if (!places.imageIds.includes(image.image_id))
                return pointsGoOn(places);
            const gate = canPlaceOnViewer(
                pointArming.session!.analysis.coordinateSpace,
                image,
            );
            return gate.ok ? null : gate.message;
        }
        return toolById(this.armedTool).cantAct?.(layers) ?? null;
    }

    /** Why the armed tool can't act in a viewport without an image; null when it has one, even one still loading. */
    emptyReason(position: number): string | null {
        const empty =
            this.loaded &&
            !this.registrationView &&
            this.slots[position]?.imageId === null;
        if (!empty || this.isArmed("cursor")) return null;
        return this.armedPlaces
            ? pointsGoOn(this.armedPlaces)
            : emptyText(position);
    }

    /** Refuses a press or a key: a note in the viewport, if one is given, and a warning on the options bar's second row. */
    refuse(at: NotePlace | null, reason: () => string | null): void {
        const text = reason();
        if (text === null) return;
        const refusal = { text, reason };
        this.refusal = refusal;
        if (at !== null) this.notes.set(at, refusal);
    }

    /** The grader's next press or key: the options bar drops the last refusal and notice. */
    endRefusal(): void {
        this.refusal = null;
        this.notice = null;
    }

    /** The refusal a viewport's note shows; null when it has none or its reason no longer holds. */
    noteIn(at: NotePlace): Refusal | null {
        const note = this.notes.get(at);
        return note && stands(note) ? note : null;
    }

    /** Ends a viewport's note, unless a newer one took its place. */
    endNote(at: NotePlace, note: Refusal): void {
        if (this.notes.get(at) === note) this.notes.delete(at);
    }

    /** The create, the pair (in the registration view), the new grid or the stroke that failed in the selected viewport; the create first, as the others also have their note on the image. A grid that went when its save failed has only its note. */
    get failure(): string | null {
        const layers = this.selectedViewport?.layers;
        const draft = layers?.gridDraft;
        const into = layers?.mainViewerContext.segmentationContext;
        return into?.createFailed
            ? `Couldn't create ${into.createFailed}. Pick it again to retry`
            : (this.pairFailure ??
                  this.changeFailure ??
                  (draft?.step === 2 ? draft.failed : null) ??
                  into?.drawFailed ??
                  null);
    }

    /** What row 2 shows before anything else: the last refusal, then what failed in the selected viewport. */
    get urgent(): string | null {
        if (this.refusal && stands(this.refusal)) return this.refusal.text;
        return this.failure;
    }

    /** The options bar's warning: the urgent one, why the armed tool can't act in the selected viewport, or why not in the one under the pointer. */
    get warning(): string | null {
        const urgent = this.urgent;
        if (urgent) return urgent;
        const into =
            this.selectedViewport?.layers?.mainViewerContext
                .segmentationContext;
        // A waiting region box, the open list, a running create and a grid that is half placed or being saved are instructions, until a press is refused.
        if (
            into?.regionToolActive ||
            this.paintInto ||
            (this.isArmed("segment") && into?.creating) ||
            (this.isArmed("etdrs") &&
                this.selectedViewport?.layers?.gridDraft.step === 2)
        )
            return null;
        return this.cantActReason() ?? this.warningUnderPointer();
    }

    private warningUnderPointer(): string | null {
        const selected = this.selectedViewport;
        // The keyboard cursor does the work, wherever the mouse was left.
        if (selected?.layers?.viewerContext.keyboardCursor.on) return null;
        for (const [position, viewport] of this.viewports) {
            const viewer = viewport.layers?.viewerContext;
            if (viewport === selected || !viewer?.active) continue;
            const reason = this.cantActReason(viewport);
            if (reason === null) continue;
            // The registration view's Fixed and Moving have no number, so they give their own reason. So does any viewport with G, which may go on another image, and with a form's points, whose reason says which image they go on.
            const here = selected?.layers?.viewerContext.image.image_id;
            return position >= 0 &&
                !this.isArmed("etdrs") &&
                !pointArming.session &&
                here &&
                here !== viewer.image.image_id
                ? `Viewport ${position + 1} shows another image`
                : reason;
        }
        return null;
    }

    /** Says something in the polite live region, also when it says the same again. */
    async announce(text: string): Promise<void> {
        this.announcement = "";
        await tick();
        this.announcement = text;
    }

    highlight(ids: readonly string[]): void {
        this.highlightedImages = ids;
    }

    /** Whether a click on the image uses this tool; false for the tool under an armed form point field. */
    isArmed(id: ToolId): boolean {
        return this.armedTool === id && !pointArming.session;
    }

    /** A palette click: the armed tool again returns to the Cursor. While a form point field has the clicks, any tool's click arms it. */
    toggleTool(id: ToolId): void {
        this.arm(this.isArmed(id) ? "cursor" : id);
    }

    /** A method's key: arms Segment with it, or switches the armed Segment to it; the current method's key returns to the Cursor. */
    toggleMethod(method: SegmentMethod): void {
        if (this.isArmed("segment") && this.method === method)
            this.arm("cursor");
        else this.arm("segment", method);
    }

    /** Why Enhance can't be chosen for the selected viewport's target; null when it can. */
    get cantEnhanceReason(): string | null {
        const target = this.selectedViewport?.layers?.drawTarget;
        return target?.representation === "Probability" ? null : ENHANCE_ONLY;
    }

    /** Opens the registration view, or shows another registration in it, keeping its blend mode and the armed tool, but ending a form question's placing; the grid stays mounted underneath, as with maximise. A null id opens a New registration, stored only by its first complete pair, and an empty Moving takes the first pick. */
    openRegistrationView(
        id: number | null,
        fixed: string,
        moving: string | null,
    ): void {
        pointArming.disarm();
        this.registrationList = false;
        this.landing = null;
        this.registrationView = {
            id,
            fixed,
            moving,
            target: moving === null ? "moving" : "fixed",
            mode: this.registrationView?.mode ?? "overlay",
            pair: null,
            half: null,
            history: new ImageHistory(),
            unsaved: null,
            create: null,
            failed: null,
            changeFailed: null,
        };
    }

    /** Every way out of the registration view: its half pair and history go, the Cursor is armed, and the registration is selected, with its eye open and focus, on a grid viewport showing Fixed (Fixed loads into the selected one when none does). A registration deleted meanwhile isn't selected, and row 2 says why the view closed. */
    closeRegistrationView(): void {
        const view = this.registrationView;
        if (!view) return;
        this.registrationView = null;
        this.arm("cursor");
        const shows = (position: number) =>
            this.slots[position]?.imageId === view.fixed;
        let position = shows(this.selected)
            ? this.selected
            : this.slots.findIndex((_, i) => shows(i));
        if (position === -1 && this.catalogue.includes(view.fixed)) {
            position = this.selected;
            this.load(position, view.fixed);
        }
        if (position !== -1) {
            this.select(position);
            if (this.maximised !== null) this.maximised = position;
        }
        const deleted = view.id !== null && !formAnnotations.has(view.id);
        if (deleted)
            this.notice = `Registration [${view.id}] was deleted, so the registration view closed`;
        // With Fixed gone from the set, focus still goes to the selected viewport.
        const imageId = this.slots[this.selected]?.imageId;
        this.landing = imageId
            ? {
                  position: this.selected,
                  imageId,
                  id: deleted || position === -1 ? null : view.id,
              }
            : null;
        this.land();
    }

    /** The grader's ways out: Back to grid, the Esc ladder and Show for another item. A New registration whose create failed asks first; resolves whether the view was left. */
    leaveRegistrationView(): Promise<boolean> {
        const view = this.registrationView;
        if (view?.id !== null || !view.create?.saver.failed) {
            this.closeRegistrationView();
            return Promise.resolve(true);
        }
        // A second way out while it is asked waits for the same answer.
        if (this.leaveQuestion) return Promise.resolve(false);
        this.leaveQuestion = true;
        return new Promise((resolve) => (this.leaveAnswer = resolve));
    }

    /** Answers the question: Retry (once the create has worked) and Discard leave, Stay keeps the view. Discard drops the pairs, so nothing is stored. */
    answerLeaveView(answer: "retry" | "discard" | "stay"): void {
        const create = this.registrationView?.create;
        if (answer === "discard") create?.saver.discard();
        this.leaveQuestion = false;
        if (answer !== "stay") this.closeRegistrationView();
        this.leaveAnswer?.(answer !== "stay");
        this.leaveAnswer = null;
    }

    /** Leaving's last part, once the viewport's viewer shows the image: the registration selected with its eye open, and focus. */
    private land(): void {
        const landing = this.landing;
        if (!landing) return;
        // Another image went there before Fixed's viewer came: leaving is over.
        if (this.slots[landing.position]?.imageId !== landing.imageId) {
            this.landing = null;
            return;
        }
        const layers = this.viewports.get(landing.position)?.layers;
        if (!layers || layers.viewerContext.image.image_id !== landing.imageId)
            return;
        this.landing = null;
        if (landing.id !== null) {
            layers.selection.select({ kind: "pointset", id: landing.id });
            layers.mainViewerContext.shownPointsets.add(landing.id);
        }
        // The grid shows again once the view has gone from the page.
        const { viewerContext } = layers;
        void tick().then(() => viewerContext.focus());
    }

    setViewTarget(target: RegistrationView["target"]): void {
        const view = this.registrationView;
        if (!view || view.target === target) return;
        this.endRefusal();
        this.endRegionBox();
        this.registrationView = { ...view, target };
    }

    /** Puts the stepper on a pair, with the half pair or without it. */
    setPair(pair: number | null, half: HalfPair | null): void {
        const view = this.registrationView;
        if (view) this.registrationView = { ...view, pair, half };
    }

    /** Keeps a New registration's pairs in the view while it is being created. */
    holdUnsaved(formData: unknown, create: NewRegistration): void {
        const view = this.registrationView;
        if (view?.id === null)
            this.registrationView = { ...view, unsaved: formData, create };
    }

    /** The view's New registration is stored: from now on it is shown by its id. Returns false when the view has gone or shows another. */
    created(id: number, create: NewRegistration): boolean {
        const view = this.registrationView;
        if (view?.id !== null || view.create !== create) return false;
        this.registrationView = { ...view, id, unsaved: null, create: null };
        return true;
    }

    /** What saves the view's registration: its create while it has no id. */
    get viewSaver(): Saver | undefined {
        const view = this.registrationView;
        if (!view) return undefined;
        return view.id === null
            ? view.create?.saver
            : formAnnotationSavers.get(view.id);
    }

    /** A pair's save has ended: when it failed, its note shows. An earlier pair that still isn't saved keeps the note. */
    pairFailed(saver: Saver, failure: Omit<PairFailure, "closed">): void {
        const view = this.registrationView;
        if (!view || !saver.failed || this.viewSaver !== saver) return;
        this.registrationView = {
            ...view,
            failed: { ...(view.failed ?? failure), closed: false },
        };
    }

    /** A Delete pair, Undo or Redo's save has ended: when it failed, row 2 warns. */
    changeFailed(saver: Saver, change: ViewChange): void {
        const view = this.registrationView;
        if (!view || !saver.failed || this.viewSaver !== saver) return;
        this.registrationView = { ...view, changeFailed: change };
    }

    /** A save of the view's registration worked, or its note was closed. */
    endPairFailure(close: boolean): void {
        const view = this.registrationView;
        if (!view) return;
        if (close && view.failed)
            this.registrationView = {
                ...view,
                failed: { ...view.failed, closed: true },
            };
        else if (!close && (view.failed || view.changeFailed))
            this.registrationView = {
                ...view,
                failed: null,
                changeFailed: null,
            };
    }

    /** The failed pair's note and row 2's warning; null once closed. */
    get pairFailure(): string | null {
        const failed = this.registrationView?.failed;
        return failed && !failed.closed
            ? `Couldn't save pair ${failed.number} · it saves with the next pair, or Retry`
            : null;
    }

    /** Row 2's warning for a failed Delete pair, Undo or Redo. */
    get changeFailure(): string | null {
        const change = this.registrationView?.changeFailed;
        // ASSUMPTION: the wording follows the pair note's pattern.
        return change
            ? `Couldn't save ${CHANGE_NAMES[change]} · it saves with the next change`
            : null;
    }

    /** Show for the view's registration: the stepper goes to the pair that didn't save, in the cell it was finished in, and its note shows again. */
    showPairFailure(): void {
        const view = this.registrationView;
        const failed = view?.failed;
        if (!view || !failed) return;
        this.registrationView = {
            ...view,
            target: failed.role,
            pair: failed.pair,
            half: null,
            failed: { ...failed, closed: false },
        };
    }

    setViewMode(mode: RegistrationView["mode"]): void {
        const view = this.registrationView;
        if (view) this.registrationView = { ...view, mode };
    }

    /** A strip pick: into the view's targeted Fixed or Moving while it is open, else into the selected viewport. */
    loadSelected(imageId: string): void {
        const view = this.registrationView;
        // Another image drops the half pair, and the stepper starts again.
        if (view && view[view.target] !== imageId)
            this.registrationView = {
                ...view,
                [view.target]: imageId,
                pair: null,
                half: null,
            };
        else if (!view) this.load(this.selected, imageId);
    }

    /** A pick in Images or the strip. In the registration view, an image that can't go into the selected cell is refused there with its reason. Returns whether it loaded. */
    pick(imageId: string, cantPick: () => string | null): boolean {
        const view = this.registrationView;
        if (view && cantPick() !== null) {
            this.refuse(VIEW_POSITIONS[view.target], cantPick);
            return false;
        }
        this.loadSelected(imageId);
        return true;
    }

    /** Changes the Magnifier's settings and stores them; never touches the armed tool. */
    setMagnifier(change: Partial<MagnifierPrefs>): void {
        this.magnifier = { ...this.magnifier, ...change };
        writeMagnifier(this.magnifier);
    }

    /** Changes the paint settings and stores them. */
    setPaint(change: Partial<PaintPrefs>): void {
        this.paint = { ...this.paint, ...change };
        writePaint(this.paint);
    }

    /** Sets the brush size for this image's kind, within the size limits, and stores it. */
    setSize(image: { is2D: boolean }, size: number): void {
        this.setPaint({ [sizeKey(image)]: clampSize(size) });
    }

    /** `[` `]` with the ETDRS circle: the next size, stopping at C0 and O2. */
    stepCircle(delta: 1 | -1): void {
        const i = CIRCLE_SIZES.indexOf(this.circleSize) + delta;
        if (i >= 0 && i < CIRCLE_SIZES.length)
            this.circleSize = CIRCLE_SIZES[i];
    }

    resetDrawToggles(): void {
        this.questionable = false;
        this.dilateErode = false;
    }

    /** A segmentation became a viewport's target by a pick or a create: what was set for the last one doesn't carry over. A create that ends in another viewport than the selected one changes nothing. */
    segmentationPicked(
        into: SegmentationContext,
        representation: DrawTarget["representation"],
    ): void {
        if (
            this.selectedViewport?.layers?.mainViewerContext
                .segmentationContext !== into
        )
            return;
        this.resetDrawToggles();
        if (this.method === "enhance" && representation !== "Probability")
            this.method = "brush";
    }

    setLayerSection(id: LayerSectionId, open: boolean): void {
        if (this.layerSections[id] === open) return;
        this.layerSections = { ...this.layerSections, [id]: open };
        writeLayerSections(this.layerSections);
    }

    setLayerArea(on: boolean): void {
        this.layerArea = on;
        writeLayerArea(on);
    }

    /** Set by the frame while a panel is open over the images below md: closes it. The images take no focus until then. */
    closePanel: (() => Promise<void>) | null = null;

    /** Gives the keys to something among the images that the grader asked for; a panel over the images closes first. */
    async focusImages(
        target: { focus(): void } | null | undefined,
    ): Promise<void> {
        if (this.closePanel) await this.closePanel();
        target?.focus();
    }

    /** A viewport's viewer registers its handle; the returned function removes it. */
    attachViewport(position: number, handle: ViewportHandle): () => void {
        this.viewports.set(position, handle);
        // Viewers attach from an effect, which mustn't come to depend on what leaving reads.
        untrack(() => this.land());
        return () => {
            if (this.viewports.get(position) === handle)
                this.viewports.delete(position);
        };
    }

    /** The handle of the viewport at a position; null while it is empty. */
    handleAt(position: number): ViewportHandle | null {
        return this.viewports.get(position) ?? null;
    }

    /** The handle of the viewport a viewer is in; null for a strip tile's viewer. */
    viewportOf(viewerContext: ViewerContext): ViewportHandle | null {
        for (const viewport of this.viewports.values())
            if (viewport.layers?.viewerContext === viewerContext)
                return viewport;
        return null;
    }

    urlState(): WorkspaceUrlState {
        return {
            v: this.slots.map((slot) => {
                if (slot.imageId === null) return null;
                const index = this.sliceIndex[slot.imageId];
                return index === undefined
                    ? { id: slot.imageId }
                    : { id: slot.imageId, index };
            }),
            layout: this.layoutChosen ? this.preset.id : null,
            page: this.page,
            arrange: this.arrange,
        };
    }

    private reset(preset: Preset): void {
        this.preset = preset;
        this.slots = preset.cells.map(() => ({
            id: this.nextId++,
            imageId: null,
        }));
        this.colSizes = [...preset.cols];
        this.rowSizes = [...preset.rows];
        this.page = 1;
        this.selected = 0;
        this.maximised = null;
    }

    private applyPreset(preset: Preset): void {
        const change = changePreset({
            slots: this.slots,
            selected: this.selected,
            catalogue: this.catalogue,
            preset,
            newId: () => this.nextId++,
        });
        this.preset = preset;
        this.slots = change.slots;
        this.page = change.page;
        this.selected = change.selected;
        this.colSizes = [...preset.cols];
        this.rowSizes = [...preset.rows];
        // ASSUMPTION: a preset change ends maximise (plan decision 8).
        this.maximised = null;
    }

    private fill(page: number): void {
        this.page = page;
        this.slots = fillPage(this.slots, this.catalogue, page);
    }

    private setSlot(position: number, imageId: string | null): void {
        this.slots = this.slots.map((slot, i) =>
            i === position ? { id: slot.id, imageId } : slot,
        );
        this.persist();
    }

    private announcePage(): void {
        const n = this.catalogue.length;
        const u = this.slots.length;
        if (n === 0) {
            this.announcement = "Page 1 of 1";
            return;
        }
        const first = (this.page - 1) * u + 1;
        const last = Math.min(this.page * u, n);
        this.announcement = `Page ${this.page} of ${this.pageCount}, images ${first}–${last}`;
    }

    private persist(): void {
        this.writeUrl?.(this.urlState());
    }
}
