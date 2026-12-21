import { formAnnotations } from "$lib/data";
import { composeGlslPath } from "$lib/registration/composeGlslPath";
import { glslPathBetween } from "$lib/registration/glslPathBetween";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import { affineFromFormData } from "$lib/viewer-window/panelRegistration/directAffine";
import type { ViewerWindowContext } from "$lib/viewer-window/viewerWindowContext.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import {
    BlendRenderer,
    type BlendLayer,
    type BlendLayerStyle,
} from "$lib/webgl/blendRenderer";
import type { ImageRenderer } from "$lib/webgl/imageRenderer";
import {
    imageName,
    modalityField,
    octPart,
    type ImageName,
} from "$lib/workspace/imageMeta";
import {
    linedUpByList,
    withList,
    type LinedUpByEntry,
    type ListImage,
} from "./blendLists";
import { registeredImageSize } from "./blendStyles";
import type { FormAnnotationGET } from "../../types/openapi_types";
import {
    eyeKey,
    linkingRegistrations,
    MIN_PAIRS,
    pairCount,
    registrationSchemaId,
} from "./pointsets";
import { defaultTicks, nextStop, seriesLayerWeights } from "./seriesBlend";

export type BlendMode = "off" | "overlay" | "checker" | "flicker" | "series";

/** The modes that draw one other image. */
export type PairMode = Exclude<BlendMode, "off" | "series">;

export const MODE_NAMES: Record<BlendMode, string> = {
    off: "",
    overlay: "Overlay",
    checker: "Checker",
    flicker: "Flicker",
    series: "Series",
};

const FLICKER_MS = 1000;
const IDENTITY = composeGlslPath([]);

/** Why a blend can't draw; `text` is what the viewport's note says. */
export type BlendCause = {
    kind: "deleted" | "alignment" | "strip" | "shader" | "ticks";
    text: string;
};

/** What a viewport's title says about its blend. */
export type BlendTag = {
    state: "on" | "hidden" | "cantDraw";
    /** "IR", or "Series". */
    name: string;
    /** "Overlay with IR · 2024-03-12, hidden", for the title's tooltip and the viewport's description. */
    text: string;
};

export type SeriesItem = { image: AbstractImage; mapping: string };

/** What a viewport's blend reads from its window. */
export type BlendWindow = Pick<
    ViewerWindowContext,
    "blendStyles" | "images" | "registration" | "topViewers" | "twins"
>;

function reducedMotion(): boolean {
    return (
        typeof matchMedia === "function" &&
        matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}

const dateOf = (image: AbstractImage) => image.instance.study.date ?? "";

/** One viewport's blend, kept while it is mounted: the mode, its other image or series, and the renderer it swaps in. */
export class ViewportBlend {
    mode: BlendMode = $state("off");
    /** Checkerboard square size in this image's pixels. */
    tile = $state(64);
    playing = $state(false);
    /** Flicker is showing the other image. */
    showOther = $state(false);
    /** The blend's eye is closed: the viewport shows its own image. A pick or a new start opens it. */
    hidden = $state(false);
    /** The blend shader failed to compile. Only another mode or other ticks clear it, which tries once more. */
    private shaderFailed = $state(false);
    /** Failed tries so far, so a try that fails again can be told from the last one. */
    failures = $state(0);
    /** The other image: undefined until one is picked, null for none. */
    private withId: string | null | undefined = $state(undefined);
    private registrationId: number | null = $state(null);
    private ticks: string[] | null = $state(null);
    /** Where the slider was put and the image nearest it there; null is on this image. */
    private position: { at: number; imageId: string } | null = $state(null);
    private timer: ReturnType<typeof setInterval> | undefined;
    private renderer: BlendRenderer | null = null;
    private base: ImageRenderer | null = null;

    constructor(
        private readonly image: AbstractImage,
        private readonly win: BlendWindow,
        private readonly catalogue: () => readonly string[],
        /** Images one shader can sample: the device's texture units. */
        readonly cap: number,
        /** Hears of each two-image mode it is put in. */
        private readonly used: (mode: PairMode) => void = () => {},
    ) {}

    // Deriveds that read constructor parameters use `.by`: a plain `$derived(expr)` initializer runs before them (TS2729).

    /** Every saved point registration. */
    private registrations = $derived.by(() => {
        const schemaId = registrationSchemaId();
        return [...formAnnotations.values()].filter(
            (a) => a.form_schema_id === schemaId,
        );
    });

    /** The registrations with points on this image and another, newest first. */
    private linking(image: AbstractImage): FormAnnotationGET[] {
        return linkingRegistrations(
            this.registrations,
            this.image.instance.id,
            image.instance.id,
        );
    }

    /** The registration a pick of this image takes: the newest with the pairs an alignment needs. */
    private usable(image: AbstractImage): FormAnnotationGET | null {
        return (
            this.linking(image).find(
                (r) => this.pairsIn(r, image) >= MIN_PAIRS,
            ) ?? null
        );
    }

    /** The picked registration, which pair modes blend through; null when none is picked or it was deleted. */
    registration = $derived.by(() =>
        this.registrationId === null
            ? null
            : (formAnnotations.get(this.registrationId) ?? null),
    );

    /** Loaded 2D images a registration links to this one, in strip order. */
    candidates = $derived.by((): AbstractImage[] =>
        this.catalogue().flatMap((id) => {
            const image = this.win.images.get(id);
            return image?.is2D &&
                image.image_id !== this.image.image_id &&
                this.linking(image).length > 0
                ? [image]
                : [];
        }),
    );

    /** This eye's loaded 2D images, in strip order. */
    private eyeImages = $derived.by((): AbstractImage[] => {
        const eye = eyeKey(this.image.instance);
        return this.catalogue().flatMap((id) => {
            const image = this.win.images.get(id);
            return image?.is2D && eyeKey(image.instance) === eye ? [image] : [];
        });
    });

    /** What this viewport's image can blend with; `selected` is the registration selected in the viewport, `me` the grader's user ID. */
    withList(selected: number | null, me: number) {
        return withList({
            here: this.listed(this.image),
            others: this.eyeImages
                .filter((image) => image.image_id !== this.image.image_id)
                .map((image) => this.listed(image)),
            registrations: this.registrations,
            selected,
            me,
        });
    }

    /** The registrations that link this image and the other one. */
    linedUpByList(me: number): LinedUpByEntry[] {
        return this.other
            ? linedUpByList(
                  this.image.instance.id,
                  this.other.instance.id,
                  this.registrations,
                  me,
              )
            : [];
    }

    private listed(image: AbstractImage): ListImage {
        return {
            imageId: image.image_id,
            instanceId: image.instance.id,
            name: this.fullNameOf(image),
        };
    }

    /** A two-image mode has an image to draw: the picked one, else one a registration lines up. */
    canPair = $derived.by(
        () =>
            this.withId !== undefined ||
            this.candidates.some((image) => this.usable(image)),
    );

    /** "With": the picked image, never another in its place. */
    other = $derived.by(() =>
        this.withId ? (this.win.images.get(this.withId) ?? null) : null,
    );

    /** Pairs the blend's own registration has between its two images. */
    private ownPairs = $derived.by(() =>
        this.registration && this.other
            ? this.pairsIn(this.registration, this.other)
            : 0,
    );

    /** The viewport has a blend, drawn or not: a series, or a two-image mode with an image picked. */
    active = $derived(
        this.mode === "series" || (this.mode !== "off" && this.other !== null),
    );

    /** The blend's registration has the pairs an alignment needs. */
    aligned = $derived(this.ownPairs >= MIN_PAIRS);

    /** The other image's alignment. Only the blend's registration's own points align the pair; another registration's path is never borrowed. */
    private alignment = $derived.by(() => {
        if (!this.registration || !this.other) return null;
        try {
            return affineFromFormData(
                this.registration.form_data,
                this.image.image_id,
                this.other.image_id,
            );
        } catch {
            // Points all in one spot give an alignment that has no inverse.
            return null;
        }
    });

    /** Why the blend can't draw, the first that holds; null while it draws, is off or has no image picked. */
    cause = $derived.by((): BlendCause | null => {
        if (this.mode === "off") return null;
        const pair = this.mode === "series" ? null : this.pairCause();
        if (pair) return pair;
        if (this.shaderFailed)
            return {
                kind: "shader",
                text: "Blend off: couldn't blend these images",
            };
        if (this.mode === "series" && this.shown.length < 2)
            return {
                kind: "ticks",
                text: "Tick another image to walk the series",
            };
        return null;
    });

    /** The causes of the two-image modes; they never stop a series. */
    private pairCause(): BlendCause | null {
        const { registration, other } = this;
        if (this.registrationId === null || !other) return null;
        const name = `Registration [${this.registrationId}]`;
        if (!registration)
            return {
                kind: "deleted",
                text: `Blend off: ${name} was deleted. Pick another registration or image.`,
            };
        if (!this.alignment) {
            const n = this.ownPairs;
            return {
                kind: "alignment",
                text:
                    n < MIN_PAIRS
                        ? `Blend off: ${name} has ${n} pair${n === 1 ? "" : "s"}, it needs ${MIN_PAIRS}. Add one in Registration (R).`
                        : `Blend off: ${name}'s points can't line up these images. Change them in Registration (R).`,
            };
        }
        if (!this.catalogue().includes(other.image_id))
            return {
                kind: "strip",
                text: `Blend off: ${this.nameOf(other).name} isn't in the strip. Add it with Add images.`,
            };
        return null;
    }

    /** Loaded 2D images of this eye in the strip with a registration path from this one, oldest first; this image included. */
    seriesItems = $derived.by((): SeriesItem[] => {
        void this.win.registration.revision;
        const strip = this.catalogue();
        const eye = eyeKey(this.image.instance);
        const items: SeriesItem[] = [];
        for (const image of this.win.images.values()) {
            if (
                !image.is2D ||
                !strip.includes(image.image_id) ||
                eyeKey(image.instance) !== eye
            )
                continue;
            const mapping = glslPathBetween(
                this.win.registration,
                this.image.image_id,
                image.image_id,
                (id) => registeredImageSize(this.win, id),
            );
            if (mapping) items.push({ image, mapping });
        }
        return items.sort((a, b) =>
            dateOf(a.image).localeCompare(dateOf(b.image)),
        );
    });

    /** A series has another image to draw. */
    canWalk = $derived(this.seriesItems.length > 1);

    /** Ticked image ids: the grader's picks still in the series, else the starting ticks. */
    ticked = $derived.by(
        () =>
            this.ticks?.filter(
                (id) =>
                    id === this.image.image_id ||
                    this.seriesItems.some(({ image }) => image.image_id === id),
            ) ??
            defaultTicks(
                this.seriesItems.map(({ image }) => ({
                    id: image.image_id,
                    date: dateOf(image),
                    modality: image.instance.modality ?? "",
                })),
                this.image.image_id,
                this.cap,
            ),
    );

    /** The ticked images, oldest first. */
    shown = $derived(
        this.seriesItems.filter(({ image }) =>
            this.ticked.includes(image.image_id),
        ),
    );

    /** The slider, as an index into `shown`. It starts on this image, and follows the image it shows when others leave or join. */
    seriesPosition = $derived.by(() => {
        const { at, imageId } = this.position ?? {
            at: -1,
            imageId: this.image.image_id,
        };
        if (this.shown[Math.round(at)]?.image.image_id === imageId) return at;
        const index = this.shown.findIndex(
            ({ image }) => image.image_id === imageId,
        );
        // The image shown left the series: the one now in its place, or the last.
        return Math.max(
            0,
            index >= 0 ? index : Math.min(at, this.shown.length - 1),
        );
    });

    /** The image the slider is nearest to. */
    showing = $derived(
        this.shown[Math.round(this.seriesPosition)]?.image ?? null,
    );

    /** The viewport title's tag while there is a blend; a closed eye comes before a cause. */
    titleTag = $derived.by((): BlendTag | null => {
        if (!this.active) return null;
        const state = this.hidden ? "hidden" : this.cause ? "cantDraw" : "on";
        const other = this.mode === "series" ? null : this.other;
        return {
            state,
            name: other ? this.shortNameOf(other) : "Series",
            text:
                (other
                    ? `${MODE_NAMES[this.mode]} with ${this.fullNameOf(other)}`
                    : this.name) +
                { on: "", hidden: ", hidden", cantDraw: ", can't draw" }[state],
        };
    });

    /** One line for a pair mode that waits for a registration or for pairs: the registration view's Blend, and a blend with no image picked. */
    viewportLine = $derived.by((): string | null => {
        if (this.mode === "off" || this.mode === "series") return null;
        if (!this.registration) return "No registration lines these images up";
        if (!this.other) return null;
        const missing = MIN_PAIRS - this.ownPairs;
        return missing > 0
            ? `Place ${missing} more pair${missing === 1 ? "" : "s"} to line up the images`
            : null;
    });

    /** What the blend's row, pane and bar call it: "With IR · 2024-03-12", or "Series · 5 images", the ticked ones. */
    get name(): string {
        if (this.mode !== "series")
            return this.other ? `With ${this.nameOf(this.other).name}` : "";
        const n = this.shown.length;
        return `Series · ${n} image${n === 1 ? "" : "s"}`;
    }

    /** The pairs of the registration a pick of this image takes; with none usable, the most any has. */
    pairs(image: AbstractImage): number {
        const usable = this.usable(image);
        return usable
            ? this.pairsIn(usable, image)
            : Math.max(
                  0,
                  ...this.linking(image).map((r) => this.pairsIn(r, image)),
              );
    }

    private pairsIn(r: FormAnnotationGET, image: AbstractImage): number {
        return pairCount(
            r.form_data,
            this.image.instance.id,
            image.instance.id,
        );
    }

    /** How Layers names an image here: its name line with the twin number, over its device line. */
    nameOf(image: AbstractImage): ImageName {
        return imageName(
            image.instance,
            this.win.twins.get(image.image_id) ?? "",
            octPart(image.image_id, (id) => this.win.images.has(id)),
        );
    }

    /** "IR", for a sentence that needs no date; the name line of an image without a modality. */
    shortNameOf(image: AbstractImage): string {
        return (
            modalityField(
                image.instance,
                octPart(image.image_id, (id) => this.win.images.has(id)),
            ) ?? this.nameOf(image).name
        );
    }

    /** True when another image's name line reads the same as this image's, so only its device tells them apart. */
    sameName(image: AbstractImage): boolean {
        return (
            image !== this.image &&
            this.nameOf(image).name === this.nameOf(this.image).name
        );
    }

    /** Its name line, with its device when another image of the eye has the same one. */
    fullNameOf(image: AbstractImage): string {
        const { name, device } = this.nameOf(image);
        const shared = this.eyeImages.some(
            (other) =>
                other.image_id !== image.image_id &&
                this.nameOf(other).name === name,
        );
        return shared && device ? `${name} · ${device}` : name;
    }

    setMode(mode: BlendMode): void {
        this.stopTimer();
        this.playing = false;
        this.shaderFailed = false;
        if (this.mode === "off") this.hidden = false;
        if (mode === "series" && this.mode !== mode) {
            // A series that starts always draws: with nothing else ticked it starts from the first ticks.
            if (this.shown.length < 2) this.ticks = null;
            // Kept from here, or an image that joins or leaves later would change the others.
            this.ticks = this.ticked;
        }
        this.mode = mode;
        if (mode === "off") {
            this.withId = undefined;
            this.registrationId = null;
        }
        if (mode === "off" || mode === "series") return;
        this.used(mode);
        if (this.withId === undefined) {
            const first = this.candidates.find((image) => this.usable(image));
            if (first) this.setWith(first.image_id);
        }
        if (mode !== "flicker") return;
        this.showOther = false;
        if (!reducedMotion()) this.play();
    }

    /** Picks the other image, or none, and the registration that lines it up: the newest with 3 or more pairs unless one is given. Both stay until the next pick. */
    setWith(imageId: string | null, registrationId?: number | null): void {
        const image = imageId ? this.win.images.get(imageId) : undefined;
        this.withId = imageId;
        this.hidden = false;
        this.registrationId =
            registrationId !== undefined
                ? registrationId
                : ((image && this.usable(image)?.id) ?? null);
    }

    play(): void {
        this.stopTimer();
        this.playing = true;
        this.timer = setInterval(() => {
            this.showOther = !this.showOther;
        }, FLICKER_MS);
    }

    pause(): void {
        this.stopTimer();
        this.playing = false;
    }

    /** Flips the paused flicker to the other image. */
    swap(): void {
        if (!this.playing) this.showOther = !this.showOther;
    }

    /** This image stays ticked; ticking past the cap does nothing. The slider goes back to this image. */
    toggleTick(imageId: string): void {
        if (imageId === this.image.image_id) return;
        const ticked = this.ticked;
        this.position = null;
        if (ticked.includes(imageId))
            this.ticks = ticked.filter((id) => id !== imageId);
        else if (ticked.length < this.cap) this.ticks = [...ticked, imageId];
        else return;
        this.shaderFailed = false;
    }

    /** Null returns the slider to this image. */
    setPosition(position: number | null): void {
        const nearest =
            position === null ? undefined : this.shown[Math.round(position)];
        this.position =
            position === null || !nearest
                ? null
                : { at: position, imageId: nearest.image.image_id };
    }

    /** Previous / Next image, and Page Up / Down. */
    step(direction: 1 | -1): void {
        this.setPosition(
            nextStop(this.seriesPosition, direction, this.shown.length),
        );
    }

    /** The layers to draw; null draws the plain image. Layer 0 takes the viewport's render mode and W/L. */
    layers(
        viewerContext: Pick<ViewerContext, "renderMode" | "windowLevel">,
    ): BlendLayer[] | null {
        const styles = this.win.blendStyles;
        const id = this.image.image_id;
        const own = (role: "this" | "series"): BlendLayerStyle => ({
            ...styles.get(id, role),
            renderMode: viewerContext.renderMode,
            windowLevel: viewerContext.windowLevel,
        });
        if (this.mode === "off" || this.hidden || this.cause) return null;
        if (this.mode === "series") {
            const shown = this.shown;
            const weights = seriesLayerWeights(
                shown.map(({ image }) => image.image_id),
                id,
                this.seriesPosition,
            );
            const others = shown.filter(({ image }) => image.image_id !== id);
            return [
                {
                    image: this.image,
                    mapping: IDENTITY,
                    style: own("series"),
                    weight: weights[0]!,
                },
                ...others.map(({ image, mapping }, i) => ({
                    image,
                    mapping,
                    style: styles.get(image.image_id, "series"),
                    weight: weights[i + 1]!,
                })),
            ];
        }
        const { other, alignment: affine } = this;
        if (!affine || !other) return null;
        let first = own("this");
        let second = styles.get(other.image_id, "other");
        let weights = [1, 1];
        if (this.mode === "flicker") {
            first = { ...first, tint: 0, opacity: 1 };
            second = { ...second, tint: 0, opacity: 1 };
            weights = this.showOther ? [0, 1] : [1, 0];
        }
        return [
            {
                image: this.image,
                mapping: IDENTITY,
                style: first,
                weight: weights[0]!,
            },
            {
                image: other,
                mapping: { affine },
                style: second,
                weight: weights[1]!,
            },
        ];
    }

    /** Swaps the viewport's renderer for a BlendRenderer while there is something to blend, and back. */
    apply(viewerContext: ViewerContext): void {
        const layers = this.layers(viewerContext);
        if (!layers) {
            this.restore(viewerContext);
            return;
        }
        if (!this.renderer) {
            this.base = viewerContext.imageRenderer;
            this.renderer = new BlendRenderer();
            viewerContext.imageRenderer = this.renderer;
        }
        try {
            this.renderer.setLayers(layers);
            this.renderer.setComposite(
                this.mode === "checker" ? "checkerboard" : "overlay",
                this.tile,
            );
        } catch (error) {
            console.error("Blend shader failed", error);
            this.restore(viewerContext);
            // Runs inside the apply effect: the effect re-runs once, finds a cause and stops.
            this.shaderFailed = true;
            this.failures++;
        }
    }

    dispose(viewerContext: ViewerContext): void {
        this.stopTimer();
        this.restore(viewerContext);
    }

    private restore(viewerContext: ViewerContext): void {
        if (!this.renderer) return;
        viewerContext.imageRenderer = this.base!;
        this.renderer.dispose();
        this.renderer = null;
        this.base = null;
    }

    private stopTimer(): void {
        clearInterval(this.timer);
        this.timer = undefined;
    }
}
