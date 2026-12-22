import { SvelteSet } from "svelte/reactivity";
import { twinNumbers } from "$lib/workspace/imageMeta";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formAnnotations } from "$lib/data/stores.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import type { BlendLayer } from "$lib/webgl/blendRenderer";
import { BlendStyles } from "./blendStyles";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formSchemasByName } from "$lib/data/stores.svelte";

const fakes = vi.hoisted(() => ({
    linked: new Set<string>(),
    failCompile: false,
    compiles: 0,
}));

vi.mock("$lib/webgl/blendRenderer", () => ({
    BlendRenderer: class {
        layers: unknown[] = [];
        setLayers(layers: unknown[]) {
            fakes.compiles++;
            if (fakes.failCompile) throw new Error("compile failed");
            this.layers = layers;
        }
        setComposite = vi.fn();
        dispose = vi.fn();
    },
}));
vi.mock("$lib/registration/glslPathBetween", () => ({
    glslPathBetween: (_r: unknown, from: string, to: string) =>
        from === to || fakes.linked.has(to) ? `map-${to}` : null,
}));

const { ViewportBlend } = await import("./viewportBlend.svelte");

/** A synthetic loaded 2D image of patient 1's right eye. */
function img(
    id: string,
    modality = "ColorFundus",
    date = "2022-05-10",
    device = {},
) {
    return {
        image_id: id,
        is2D: true,
        width: 100,
        height: 100,
        instance: {
            id,
            patient: { id: 1 },
            laterality: "R",
            modality,
            study: { date },
            device,
        },
    } as unknown as AbstractImage;
}
const A = img("a");
const B = img("b", "Autofluorescence", "2024-03-12");
const C = img("c", "ColorFundus", "2020-06-03");
const D = img("d", "ColorFundus", "2023-01-01");
const SCHEMA_NAME = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
const tri = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 0, y: 10 },
];

function registration(id: number, form_data: Record<string, unknown>) {
    formAnnotations.set(id, {
        id,
        form_schema_id: 4,
        creator: { id: 5, name: "Grader 5" },
        form_data,
    } as never);
}

function setup(images = [A, B, C], { cap = 16 } = {}) {
    formSchemasByName.set(SCHEMA_NAME, { id: 4, name: SCHEMA_NAME } as never);
    const win = {
        blendStyles: new BlendStyles(),
        images: new Map(images.map((i) => [i.image_id, i])),
        registration: { revision: 0 },
        topViewers: new Map(),
        twins: twinNumbers(
            images.map((i) => i.image_id),
            (id) => images.find((i) => i.image_id === id)?.instance as never,
        ),
    };
    const strip = new SvelteSet(images.map((i) => i.image_id));
    const blend = new ViewportBlend(
        images[0]!,
        win as never,
        () => [...strip],
        cap,
    );
    return { win, strip, blend };
}

/** A viewport with its own W/L and the renderer it starts with. */
const viewer = () =>
    ({
        imageRenderer: "base",
        renderMode: "Original",
        windowLevel: { min: 30, max: 220 },
    }) as never;
const drawn = (vc: { imageRenderer: unknown }) =>
    (vc.imageRenderer as { layers: BlendLayer[] }).layers;

afterEach(() => {
    formAnnotations.clear();
    formSchemasByName.delete(SCHEMA_NAME);
    fakes.linked.clear();
    fakes.failCompile = false;
    fakes.compiles = 0;
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("ViewportBlend", () => {
    it("names the other image for the title's tooltip with its #2 for a retake, and its device when its name line matches this image's", () => {
        const topcon = { manufacturer: "Topcon", model: "TRC-NW8" };
        const sameDay = img("a2", "ColorFundus", "2022-05-10", topcon);
        const faf = img("b", "Autofluorescence", "2024-03-12", topcon);
        const retake = img("b2", "Autofluorescence", "2024-03-12", topcon);
        registration(12, { a: tri, a2: tri, b: tri, b2: tri });
        const { blend } = setup([A, sameDay, faf, retake]);
        blend.setMode("overlay");
        expect(blend.titleTag?.text).toBe(
            "Overlay with CF · 2022-05-10 · Topcon TRC-NW8",
        );
        blend.setWith("b2");
        expect(blend.titleTag?.text).toBe("Overlay with FAF · 2024-03-12 #2");
    });

    it("adds the device to every name that another open image of the eye shares, in the title and in With", () => {
        const on = (id: string, modality: string, model: string) =>
            img(id, modality, "2024-03-12", { manufacturer: "Maker", model });
        const one = on("ir1", "InfraredReflectance", "One");
        const two = on("ir2", "InfraredReflectance", "Two");
        const faf = on("b", "Autofluorescence", "One");
        registration(12, { a: tri, ir1: tri, ir2: tri, b: tri });
        const { blend } = setup([A, one, two, faf]);
        blend.setMode("overlay");
        expect(blend.titleTag?.text).toBe(
            "Overlay with IR · 2024-03-12 · Maker One",
        );
        expect(blend.withList(null, 5).entries.map((e) => e.name)).toEqual([
            "IR · 2024-03-12 · Maker One",
            "IR · 2024-03-12 · Maker Two",
            "FAF · 2024-03-12",
        ]);
    });

    it("swaps in a BlendRenderer with the viewport's W/L on this image, and Off puts the viewer's renderer back", () => {
        registration(12, { a: tri, b: tri });
        const { blend } = setup();
        const vc = viewer();
        blend.setMode("overlay");
        blend.apply(vc);
        const layers = drawn(vc);
        expect(layers.map((l) => l.image)).toEqual([A, B]);
        expect(layers[0]!.style).toMatchObject({
            windowLevel: { min: 30, max: 220 },
            colour: "#ff0000",
        });
        expect(layers[1]!.style.colour).toBe("#00ffff");
        expect(layers[1]!.mapping).not.toEqual({ affine: null });
        blend.setMode("off");
        blend.apply(vc);
        expect((vc as { imageRenderer: unknown }).imageRenderer).toBe("base");
    });

    it("after a shader failure keeps its mode and tries once more only when the mode or the ticks change", () => {
        registration(12, { a: tri, b: tri });
        fakes.linked.add("b");
        fakes.linked.add("c");
        const { blend } = setup();
        fakes.failCompile = true;
        const vc = viewer();
        blend.setMode("checker");
        blend.apply(vc);
        blend.apply(vc);
        expect(fakes.compiles).toBe(1);
        expect(blend.mode).toBe("checker");
        expect(blend.cause?.text).toBe(
            "Blend off: couldn't blend these images",
        );
        expect((vc as { imageRenderer: unknown }).imageRenderer).toBe("base");
        blend.setMode("series");
        blend.apply(vc);
        blend.apply(vc);
        expect(fakes.compiles).toBe(2);
        expect(blend.cause?.kind).toBe("shader");
        fakes.failCompile = false;
        blend.toggleTick("b");
        blend.apply(vc);
        expect(blend.cause).toBeNull();
        expect(drawn(vc)).toHaveLength(3);
    });

    it("gives the first cause that holds, draws only this image while one does, and blends again once they clear", () => {
        registration(12, { a: tri, b: tri });
        const { strip, blend } = setup();
        const vc = viewer();
        fakes.failCompile = true;
        blend.setMode("checker");
        blend.apply(vc);
        const text = () => {
            expect(blend.layers(viewer())).toBeNull();
            return blend.cause?.text;
        };
        strip.delete("b");
        expect(text()).toBe(
            "Blend off: FAF · 2024-03-12 isn't in the strip. Add it with Add images.",
        );
        registration(12, { a: tri, b: [tri[0], tri[1], null] });
        expect(text()).toBe(
            "Blend off: Registration [12] has 2 pairs, it needs 3. Add one in Registration (R).",
        );
        registration(12, { a: tri, b: [tri[0]] });
        expect(text()).toBe(
            "Blend off: Registration [12] has 1 pair, it needs 3. Add one in Registration (R).",
        );
        formAnnotations.delete(12);
        expect(text()).toBe(
            "Blend off: Registration [12] was deleted. Pick another registration or image.",
        );
        registration(12, { a: tri, b: tri });
        strip.add("b");
        expect(text()).toBe("Blend off: couldn't blend these images");
        fakes.failCompile = false;
        blend.setMode("overlay");
        expect(blend.cause).toBeNull();
        expect(blend.layers(viewer())).toHaveLength(2);
    });

    it.each([
        ["this image", { a: Array(3).fill(tri[0]), b: tri }],
        ["the other image", { a: tri, b: Array(3).fill(tri[0]) }],
    ])(
        "says its points can't line the images up when three pairs share one spot on %s",
        (_, data) => {
            registration(12, data);
            // Seen from the other image, so its alignment is the stored one's inverse.
            const { win } = setup();
            const blend = new ViewportBlend(
                B,
                win as never,
                () => ["a", "b"],
                16,
            );
            blend.setMode("overlay");
            expect(blend.layers(viewer())).toBeNull();
            expect(blend.cause?.text).toBe(
                "Blend off: Registration [12]'s points can't line up these images. Change them in Registration (R).",
            );
        },
    );

    it("lines a picked image up by the newest registration with 3 or more pairs, also when a newer one has fewer", () => {
        registration(12, { a: tri, b: tri });
        registration(13, { a: tri, b: tri });
        registration(14, { a: tri, b: [tri[0], tri[1], null] });
        const { blend } = setup();
        blend.setWith("b");
        blend.setMode("overlay");
        expect(blend.registration?.id).toBe(13);
        expect(blend.aligned).toBe(true);
    });

    it("keeps its registration while it runs: a newer one with more pairs doesn't move it", () => {
        registration(12, { a: tri, b: tri });
        const { blend } = setup();
        blend.setMode("overlay");
        registration(13, { a: [...tri, tri[0]], b: [...tri, tri[0]] });
        expect(blend.registration?.id).toBe(12);
    });

    it("stays on its registration below 3 pairs, though another could line the images up", () => {
        registration(12, { a: tri, b: tri });
        registration(13, { a: tri, b: tri });
        const { blend } = setup();
        blend.setMode("overlay");
        registration(13, { a: tri, b: [null] });
        expect(blend.registration?.id).toBe(13);
        expect(blend.aligned).toBe(false);
        expect(blend.viewportLine).toBe(
            "Place 3 more pairs to line up the images",
        );
    });

    it("doesn't move to another registration when its own is deleted: the mode stays, only this image draws and it says so", () => {
        registration(12, { a: tri, b: tri });
        registration(13, { a: tri, b: tri });
        const { blend } = setup();
        blend.setMode("overlay");
        formAnnotations.delete(13);
        expect(blend.registration).toBeNull();
        expect(blend.other).toBe(B);
        expect(blend.mode).toBe("overlay");
        expect(blend.layers(viewer())).toBeNull();
        expect(blend.viewportLine).toBe(
            "No registration lines these images up",
        );
    });

    it("never falls back to another image when the picked one goes", () => {
        registration(12, { a: tri, b: tri, c: tri });
        const { strip, blend } = setup();
        blend.setWith("c");
        blend.setMode("overlay");
        strip.delete("c");
        blend.setMode("checker");
        expect(blend.other).toBe(C);
        expect(blend.layers(viewer())).toBeNull();
    });

    it("with no image picked yet takes the first one 3 pairs line up when it goes to a two-image mode, not before and not by itself later", () => {
        const { blend } = setup();
        blend.setMode("overlay");
        registration(12, { a: tri, b: [tri[0]], c: tri });
        expect(blend.other).toBeNull();
        blend.setMode("series");
        expect(blend.other).toBeNull();
        blend.setMode("checker");
        expect(blend.other).toBe(C);
    });

    it("under 3 pairs draws only this image, untinted, and asks for the missing pairs, never borrowing another registration's path", () => {
        fakes.linked.add("b");
        registration(12, { a: tri, b: [tri[0], tri[1], null] });
        const { blend } = setup();
        blend.setWith("b", 12);
        blend.setMode("overlay");
        expect(blend.layers(viewer())).toBeNull();
        expect(blend.viewportLine).toBe(
            "Place 1 more pair to line up the images",
        );
    });

    it("flickers once a second, untinted at full opacity, and starts paused when the OS asks for reduced motion", () => {
        vi.useFakeTimers();
        vi.stubGlobal("matchMedia", () => ({ matches: false }));
        registration(12, { a: tri, b: tri });
        const { blend } = setup();
        const weights = () => blend.layers(viewer())!.map((l) => l.weight);
        blend.setMode("flicker");
        expect(weights()).toEqual([1, 0]);
        vi.advanceTimersByTime(1000);
        expect(weights()).toEqual([0, 1]);
        expect(
            blend
                .layers(viewer())!
                .every((l) => l.style.tint === 0 && l.style.opacity === 1),
        ).toBe(true);
        vi.stubGlobal("matchMedia", () => ({ matches: true }));
        blend.setMode("flicker");
        expect(blend.playing).toBe(false);
        vi.advanceTimersByTime(3000);
        expect(weights()).toEqual([1, 0]);
    });

    it("keeps styles per image and role: an image starts red where it is this image and cyan where it is the other, and a change survives Off", () => {
        registration(12, { a: tri, b: tri });
        const { win, blend } = setup();
        const there = new ViewportBlend(B, win as never, () => ["a", "b"], 16);
        blend.setMode("overlay");
        there.setMode("overlay");
        expect(blend.layers(viewer())![0]!.style.colour).toBe("#ff0000");
        expect(there.layers(viewer())![1]!.style.colour).toBe("#00ffff");
        win.blendStyles.set("a", "other", { opacity: 0.4 });
        there.setMode("off");
        there.setMode("overlay");
        expect(there.layers(viewer())![1]!.style.opacity).toBe(0.4);
        expect(blend.layers(viewer())![0]!.style.opacity).toBe(1);
    });

    it("lists only images with a registration path, oldest first, starts with this image's modality ticked and on this image", () => {
        fakes.linked.add("b");
        fakes.linked.add("c");
        const { blend } = setup([A, B, C, D]);
        expect(blend.seriesItems.map((i) => i.image.image_id)).toEqual([
            "c",
            "a",
            "b",
        ]);
        expect(blend.ticked).toEqual(["a", "c"]);
        blend.setMode("series");
        const layers = blend.layers(viewer())!;
        expect(layers.map((l) => [l.image.image_id, l.weight])).toEqual([
            ["a", 1],
            ["c", 0],
        ]);
        expect(layers[0]!.style.windowLevel).toEqual({ min: 30, max: 220 });
        blend.step(-1);
        expect(blend.layers(viewer())!.map((l) => l.weight)).toEqual([0, 1]);
    });

    it("a series goes on without its registration, and an image that leaves the strip leaves it; alone, it asks for another tick", () => {
        registration(12, { a: tri, b: tri });
        for (const id of ["b", "c", "d"]) fakes.linked.add(id);
        const { strip, blend } = setup([A, B, C, D]);
        const ids = () =>
            blend.layers(viewer())?.map((l) => [l.image.image_id, l.weight]);
        blend.setMode("overlay");
        formAnnotations.delete(12);
        blend.setMode("series");
        expect(blend.cause).toBeNull();
        blend.step(1); // from this image, 2022, to D, 2023: the last
        expect(ids()).toEqual([
            ["a", 0],
            ["c", 0],
            ["d", 1],
        ]);
        strip.delete("d");
        expect(blend.ticked).toEqual(["a", "c"]);
        expect(ids()).toEqual([
            ["a", 1],
            ["c", 0],
        ]);
        blend.toggleTick("c");
        expect(ids()).toBeUndefined();
        expect(blend.cause?.text).toBe("Tick another image to walk the series");
        blend.toggleTick("b");
        expect(blend.cause).toBeNull();
    });

    it("a running series keeps its images when one of this kind joins; one that leaves isn't replaced", () => {
        fakes.linked.add("b");
        const { strip, blend } = setup([A, B, C]);
        blend.setMode("series");
        blend.step(1);
        expect(blend.showing?.image_id).toBe("b");
        strip.delete("c");
        fakes.linked.add("c");
        strip.add("c");
        expect(blend.seriesItems).toHaveLength(3);
        expect(blend.ticked).toEqual(["a", "b"]);
        expect(blend.showing?.image_id).toBe("b");
        strip.delete("b");
        expect(blend.ticked).toEqual(["a"]);
        expect(blend.cause?.text).toBe("Tick another image to walk the series");
        strip.delete("c");
        expect(blend.cause?.text).toBe(
            "No other image of this eye is lined up with this one",
        );
    });

    it("after Off, a blend that starts as a series takes the first usable image, not the one picked before", () => {
        registration(12, { a: tri, b: tri });
        registration(13, { a: tri, c: tri });
        fakes.linked.add("b");
        fakes.linked.add("c");
        const { blend } = setup();
        blend.setMode("overlay");
        blend.setWith("c");
        blend.setMode("series");
        blend.setMode("overlay");
        expect(blend.other?.image_id).toBe("c");
        blend.setMode("off");
        blend.setMode("series");
        blend.setMode("overlay");
        expect(blend.other?.image_id).toBe("b");
    });

    it("a series that starts with nothing else ticked gets its first ticks again, and always draws", () => {
        fakes.linked.add("b");
        fakes.linked.add("c");
        const { blend } = setup();
        blend.setMode("series");
        blend.toggleTick("c");
        expect(blend.cause?.kind).toBe("ticks");
        blend.setMode("off");
        blend.setMode("series");
        expect(blend.ticked).toEqual(["a", "c"]);
        expect(blend.cause).toBeNull();
        // The grader's own ticks stay.
        blend.toggleTick("c");
        blend.toggleTick("b");
        blend.setMode("off");
        blend.setMode("series");
        expect(blend.ticked).toEqual(["a", "b"]);
    });

    it("keeps the image shown when an older one leaves the strip or joins it, and settles a fade on the image nearest the slider", () => {
        for (const id of ["b", "c", "d"]) fakes.linked.add(id);
        const { strip, blend } = setup([A, B, C, D]);
        const showing = () => [blend.showing?.image_id, blend.seriesPosition];
        blend.setMode("series");
        blend.toggleTick("b"); // c 2020, a 2022, d 2023, b 2024
        blend.setPosition(2);
        strip.delete("c");
        expect(showing()).toEqual(["d", 1]);
        strip.add("c");
        expect(showing()).toEqual(["d", 2]);
        blend.setPosition(1.8);
        expect(showing()).toEqual(["d", 1.8]);
        strip.delete("c");
        expect(showing()).toEqual(["d", 1]);
    });
});
