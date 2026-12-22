import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import { ViewportBlend } from "$lib/layers/viewportBlend.svelte";
import { viewerOf, type ImageKind } from "./testViewer";
import ViewControls from "./ViewControls.svelte";
import type { ViewerContext } from "./viewerContext.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));
vi.mock("$lib/webgl/blendRenderer", () => ({ BlendRenderer: class {} }));
// Every image of the eye is registered to every other.
vi.mock("$lib/registration/glslPathBetween", () => ({
    glslPathBetween: (_r: unknown, _from: string, to: string) => `map-${to}`,
}));

/** What each observed element calls when it is resized; jsdom observes nothing itself. */
const resized = new Map<Element, () => void>();
globalThis.ResizeObserver = class {
    constructor(private changed: ResizeObserverCallback) {}
    observe(target: Element) {
        resized.set(target, () => this.changed([{ target } as never], this));
    }
    unobserve() {}
    disconnect() {}
};

const FULL = 620;
const COMPACT = 380;
const FOLDED = 100;
/** A series' date. */
const DATE = 80;

/** Renders the bar in a viewport `width` px wide; jsdom has no layout, so the measured widths are mocked. */
async function renderBar(
    kind: ImageKind,
    width: number,
    change?: (v: ViewerContext) => void,
    {
        blend,
        inUse = () => true,
    }: { blend?: ViewportBlend; inUse?: () => boolean } = {},
) {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
        width,
    );
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
        function (this: HTMLElement) {
            const { row } = this.dataset;
            if (row === undefined) return DATE;
            return row === "full" ? FULL : row === "folded" ? FOLDED : COMPACT;
        },
    );
    const viewerContext = viewerOf(kind);
    change?.(viewerContext);
    const result = render(ViewControls, {
        props: { blend },
        context: new Map<string, unknown>([
            ["viewerContext", viewerContext],
            ["viewportInUse", inUse],
            [
                "mainViewerContext",
                { segmentationContext: { scan_indices: [] } },
            ],
        ]),
    });
    await tick();
    return { ...result, viewerContext };
}

const bar = () => screen.getByRole("group", { name: "View controls" });

describe("ViewControls", () => {
    afterEach(() => vi.restoreAllMocks());

    it("holds how the image is drawn, a divider, then the states", async () => {
        await renderBar("bscan", FULL);
        const controls = within(bar());
        const order = [
            controls.getByRole("button", { name: /Render mode/ }),
            controls.getByRole("group", { name: "Window / level" }),
            controls.getByRole("group", { name: "Stretch" }),
            bar().querySelector("[data-slot=separator]")!,
            controls.getByRole("textbox", { name: /B-scan/ }),
            controls.getByRole("button", { name: "Lock" }),
            controls.getByRole("button", { name: "Hide overlays" }),
        ];
        for (const [i, next] of order.slice(1).entries())
            expect(
                order[i].compareDocumentPosition(next) &
                    Node.DOCUMENT_POSITION_FOLLOWING,
            ).toBeTruthy();
    });

    it("shows mode and W/L on 2D images, with no stretch", async () => {
        const { container } = await renderBar("grey", 1000);
        const controls = within(bar());
        expect(
            controls.getByRole("button", { name: /Render mode/ }),
        ).toBeInTheDocument();
        expect(
            controls.getByRole("slider", { name: "Window low" }),
        ).toBeInTheDocument();
        expect(
            controls.getByRole("slider", { name: "Window high" }),
        ).toBeInTheDocument();
        expect(controls.queryByRole("group", { name: "Stretch" })).toBeNull();
        expect(controls.queryByRole("button", { name: /Stretch/ })).toBeNull();
        await expectNoAxeViolations(container);
    });

    it("shows presets and slider inline on a B-scan when the full bar fits", async () => {
        const { container } = await renderBar("bscan", FULL);
        expect(
            within(bar()).getByRole("slider", { name: "Stretch" }),
        ).toBeInTheDocument();
        expect(
            within(bar()).getByRole("radio", { name: "Stretch 8×" }),
        ).toBeInTheDocument();
        await expectNoAxeViolations(container);
    });

    it("moves stretch to a popover at compact width, and refits on a preset", async () => {
        const { viewerContext } = await renderBar("bscan", FULL - 1, (v) => {
            v.stretch = 3.5;
        });
        const init = vi.spyOn(viewerContext, "initTransform");
        expect(
            within(bar()).queryByRole("radio", { name: "Stretch 8×" }),
        ).toBeNull();
        await fireEvent.click(
            within(bar()).getByRole("button", { name: "Stretch 3.5×" }),
        );
        const preset8 = await screen.findByRole("radio", {
            name: "Stretch 8×",
        });
        expect(
            screen
                .getAllByRole("radio")
                .filter((r) => r.getAttribute("aria-checked") === "true"),
        ).toEqual([]);
        await fireEvent.click(preset8);
        expect(viewerContext.stretch).toBe(8);
        expect(init).toHaveBeenCalledOnce();
        expect(preset8).toHaveAttribute("aria-checked", "true");
    });

    it("keeps a preset selected when pressed again", async () => {
        const { viewerContext } = await renderBar("bscan", FULL, (v) => {
            v.stretch = 8;
        });
        const preset8 = screen.getByRole("radio", { name: "Stretch 8×" });
        await fireEvent.click(preset8);
        expect(viewerContext.stretch).toBe(8);
        expect(preset8).toHaveAttribute("aria-checked", "true");
    });

    it("does not write the image's default stretch back through the slider", async () => {
        const { viewerContext } = await renderBar("bscan", FULL);
        await tick();
        expect(viewerContext.stretch).toBe(viewerContext.defaultStretch);
    });

    it("Hide overlays, Lock and the folded View are icons without words", async () => {
        const { container } = await renderBar("bscan", COMPACT - 1);
        for (const name of ["Hide overlays", "Lock", "View"])
            expect(
                within(bar()).getByRole("button", { name }),
            ).toHaveTextContent(/^$/);
        await expectNoAxeViolations(container);
    });

    it("folds to View, naming nothing when every setting is the default", async () => {
        await renderBar("bscan", COMPACT - 1);
        expect(
            within(bar()).getByRole("button", { name: "View" }),
        ).toBeInTheDocument();
        expect(within(bar()).queryByRole("slider")).toBeNull();
        expect(bar().querySelector(".folded")).toHaveTextContent(/^$/);
    });

    it("names the non-default settings on the folded bar", async () => {
        await renderBar("bscan", COMPACT - 1, (v) => {
            v.renderMode = "CLAHE";
            v.stretch = 2;
        });
        expect(bar()).toHaveTextContent("CLAHE · 2×");
    });

    it("keeps only View's icon when the settings' names don't fit, with the same controls behind it", async () => {
        const { container } = await renderBar("bscan", FOLDED - 1, (v) => {
            v.renderMode = "CLAHE";
        });
        const view = within(bar()).getByRole("button", { name: "View" });
        expect(view).toHaveTextContent("");
        await expectNoAxeViolations(container);
        await fireEvent.click(view);
        const popover = within(
            await screen.findByRole("dialog", { name: "View" }),
        );
        expect(
            popover.getByRole("button", { name: /Render mode/ }),
        ).toHaveTextContent("CLAHE");
        popover.getByRole("slider", { name: "Window low" });
        popover.getByRole("radio", { name: "Stretch 8×" });
    });

    it("leaves only the states when the task hides the rendering controls, on a 2D image too", async () => {
        await renderBar("colour", 1000, (v) => (v.renderControls = false));
        const controls = within(bar());
        controls.getByRole("button", { name: "Hide overlays" });
        expect(controls.getAllByRole("button")).toHaveLength(1);
        expect(controls.queryByRole("slider")).toBeNull();
    });

    it("keeps Hide overlays out of the fold, and its tooltip names H", async () => {
        const { container } = await renderBar("bscan", COMPACT - 1);
        const toggle = within(bar()).getByRole("button", {
            name: "Hide overlays",
        });
        toggle.focus();
        await waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent("Hold H"),
        );
        await fireEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-pressed", "true");
        await expectNoAxeViolations(container);
    });

    it("falls back to Original when the mode is not available", async () => {
        const { viewerContext } = await renderBar("grey", 1000, (v) => {
            v.renderMode = "Sharpened";
        });
        await tick();
        expect(viewerContext.renderMode).toBe("Original");
    });

    it("lists a colour image's modes, each with its key", async () => {
        const { viewerContext } = await renderBar("colour", 1000);
        const trigger = within(bar()).getByRole("button", {
            name: /Render mode/,
        });
        await fireEvent.keyDown(trigger, { key: "Enter" });
        const options = await screen.findAllByRole("option");
        expect(options[0]).toHaveTextContent("Original 1");
        const sharpened = options.find((o) =>
            o.textContent?.includes("Sharpened"),
        )!;
        await fireEvent.pointerUp(sharpened, {
            button: 0,
            pointerType: "mouse",
        });
        await waitFor(() => expect(viewerContext.renderMode).toBe("Sharpened"));
    });

    it("moves W/L from the keyboard", async () => {
        const { viewerContext } = await renderBar("grey", 1000);
        await fireEvent.keyDown(
            screen.getByRole("slider", { name: "Window low" }),
            { key: "ArrowRight" },
        );
        expect(viewerContext.windowLevel).toEqual({ min: 1 / 255, max: 1 });
    });

    it("steps W/L by one level of a 16-bit image and keeps the other end", async () => {
        const { viewerContext } = await renderBar("grey", 1000, (v) => {
            v.image.grayLevels = 65535;
            v.windowLevel = { min: 1000 / 65535, max: 4000 / 65535 };
        });
        await fireEvent.keyDown(
            screen.getByRole("slider", { name: "Window low" }),
            { key: "ArrowRight" },
        );
        expect(viewerContext.windowLevel).toEqual({
            min: 1001 / 65535,
            max: 4000 / 65535,
        });
    });

    describe("the W/L number fields", () => {
        const field = (name: string) =>
            within(bar()).getByRole<HTMLInputElement>("textbox", { name });
        const type = async (name: string, text: string, key = "Enter") => {
            await fireEvent.input(field(name), { target: { value: text } });
            await fireEvent.keyDown(field(name), { key });
        };

        it("set low and high, each side of the track", async () => {
            const { viewerContext, container } = await renderBar("grey", 1000);
            expect(field("Window low")).toHaveValue("0");
            expect(field("Window high")).toHaveValue("255");
            await type("Window low", "51");
            await type("Window high", "204");
            expect(viewerContext.windowLevel).toEqual({ min: 0.2, max: 0.8 });
            await expectNoAxeViolations(container);
        });

        it("set a number when the field loses focus", async () => {
            const { viewerContext } = await renderBar("grey", 1000);
            await fireEvent.input(field("Window low"), {
                target: { value: "51" },
            });
            await fireEvent.blur(field("Window low"));
            expect(viewerContext.windowLevel.min).toBe(0.2);
        });

        it("snap to the nearest allowed number, and put back anything else", async () => {
            const { viewerContext } = await renderBar("grey", 1000, (v) => {
                v.windowLevel = { min: 0.2, max: 0.8 };
            });
            await type("Window high", "999");
            expect(field("Window high")).toHaveValue("255");
            await type("Window high", "10");
            expect(field("Window high")).toHaveValue("51");
            expect(viewerContext.windowLevel).toEqual({ min: 0.2, max: 0.2 });
            await type("Window low", "x");
            expect(field("Window low")).toHaveValue("51");
            await type("Window low", "7", "Escape");
            expect(field("Window low")).toHaveValue("51");
            expect(viewerContext.windowLevel).toEqual({ min: 0.2, max: 0.2 });
        });

        it("use the sample values of a 16-bit image", async () => {
            const { viewerContext } = await renderBar("grey", 1000, (v) => {
                v.image.grayLevels = 65535;
            });
            expect(field("Window high")).toHaveValue("65535");
            await type("Window high", "13107");
            expect(viewerContext.windowLevel).toEqual({ min: 0, max: 0.2 });
        });
    });

    it("returns focus to the image after a mouse drag on W/L, not after a key", async () => {
        const { viewerContext } = await renderBar("grey", 1000);
        const image = document.createElement("div");
        image.tabIndex = 0;
        image.append(viewerContext.canvas2D);
        document.body.append(image);
        const low = screen.getByRole("slider", { name: "Window low" });

        low.focus();
        await fireEvent.keyDown(low, { key: "ArrowRight" });
        await fireEvent.keyUp(low, { key: "ArrowRight" });
        expect(document.activeElement).toBe(low);

        await fireEvent.pointerDown(low, { button: 0 });
        await fireEvent.pointerUp(low);
        expect(document.activeElement).toBe(image);
        image.remove();
    });

    it("returns focus to the image when a key came before the drag and Chrome reports the handle focus-visible", async () => {
        const { viewerContext } = await renderBar("grey", 1000);
        const image = document.createElement("div");
        image.tabIndex = 0;
        image.append(viewerContext.canvas2D);
        document.body.append(image);
        const low = screen.getByRole("slider", { name: "Window low" });

        // The slider focuses its handle in code on pointerdown, which Chrome calls focus-visible after a key.
        vi.spyOn(low, "matches").mockReturnValue(true);
        await fireEvent.keyDown(document.body, { key: "r" });
        await fireEvent.pointerDown(low, { button: 0 });
        low.focus();
        await fireEvent.pointerUp(low);
        expect(document.activeElement).toBe(image);
        image.remove();
    });

    describe("render mode focus", () => {
        async function pick(name: string, mouse: boolean) {
            const { viewerContext } = await renderBar("colour", 1000);
            const image = document.createElement("div");
            image.tabIndex = 0;
            image.append(viewerContext.canvas2D);
            document.body.append(image);
            const trigger = within(bar()).getByRole("button", {
                name: /Render mode/,
            });
            trigger.focus();
            await fireEvent.keyDown(trigger, { key: "Enter" });
            const options = await screen.findAllByRole("option");
            const option = options.find((o) =>
                o.textContent?.startsWith(name),
            )!;
            if (mouse) {
                await fireEvent.pointerDown(option, {
                    button: 0,
                    pointerType: "mouse",
                });
                await fireEvent.pointerUp(option, {
                    button: 0,
                    pointerType: "mouse",
                });
            } else {
                await fireEvent.keyDown(trigger, { key: "ArrowDown" });
                await fireEvent.keyDown(trigger, { key: "Enter" });
            }
            await waitFor(() =>
                expect(screen.queryByRole("listbox")).toBeNull(),
            );
            return { image, trigger };
        }

        it("moves focus to the image after a mouse pick", async () => {
            const { image } = await pick("CLAHE", true);
            expect(document.activeElement).toBe(image);
            image.remove();
        });

        it("moves focus to the image when the current mode is picked again", async () => {
            const { image } = await pick("Original", true);
            expect(document.activeElement).toBe(image);
            image.remove();
        });

        it("keeps focus on the trigger after a keyboard pick", async () => {
            const { image, trigger } = await pick("CLAHE", false);
            expect(document.activeElement).toBe(trigger);
            image.remove();
        });
    });

    describe("while a blend flickers", () => {
        const SCHEMA = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
        const tri = [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 0, y: 10 },
        ];
        function register(points: unknown[]) {
            formAnnotations.set(12, {
                id: 12,
                form_schema_id: 4,
                form_data: { a: tri, b: points },
            } as never);
        }
        afterEach(() => {
            formAnnotations.clear();
            formSchemasByName.delete(SCHEMA);
        });

        /** Image a, flickering with b. */
        function flicker() {
            formSchemasByName.set(SCHEMA, { id: 4, name: SCHEMA } as never);
            register(tri);
            const [a, b] = ["a", "b"].map(
                (id) =>
                    ({
                        image_id: id,
                        is2D: true,
                        instance: { id, study: {}, patient: { id: 1 } },
                    }) as unknown as AbstractImage,
            );
            const blend = new ViewportBlend(
                a,
                { images: new Map([["b", b]]), twins: new Map() } as never,
                () => ["a", "b"],
                16,
            );
            blend.setMode("flicker");
            blend.play();
            onTestFinished(() => blend.pause());
            return blend;
        }
        const button = (name: string) =>
            within(bar()).queryByRole("button", { name });

        it("has Swap and Pause before Hide overlays, never folded, and only in Flicker", async () => {
            const blend = flicker();
            const { container } = await renderBar(
                "grey",
                FOLDED - 1,
                undefined,
                { blend },
            );
            expect(
                within(bar())
                    .getAllByRole("button")
                    .map((b) => b.getAttribute("aria-label")),
            ).toEqual(["View", "Swap", "Pause flicker", "Hide overlays"]);
            await expectNoAxeViolations(container);
            blend.setMode("overlay");
            await tick();
            expect(button("Swap")).toBeNull();
            expect(button("Pause flicker")).toBeNull();
        });

        it("shows them only while the blend draws", async () => {
            const blend = flicker();
            await renderBar("grey", 1000, undefined, { blend });
            blend.hidden = true;
            await tick();
            expect(button("Pause flicker")).toBeNull();
            blend.hidden = false;
            await tick();
            expect(button("Pause flicker")).toBeVisible();
            register(tri.slice(0, 2));
            await tick();
            expect(button("Pause flicker")).toBeNull();
            expect(button("Swap")).toBeNull();
        });

        it("Pause stops it and Play starts it again; Swap works only while paused, and says so", async () => {
            const blend = flicker();
            await renderBar("grey", 1000, undefined, { blend });
            const swap = button("Swap")!;
            expect(swap).toHaveAttribute("aria-disabled", "true");
            expect(swap).toHaveAccessibleDescription(
                "Pause the flicker to swap",
            );
            await fireEvent.click(button("Pause flicker")!);
            expect(blend.playing).toBe(false);
            expect(swap).not.toHaveAttribute("aria-disabled");
            expect(swap).toHaveAccessibleDescription("");
            await fireEvent.click(swap);
            expect(blend.showOther).toBe(true);
            await fireEvent.click(button("Play flicker")!);
            expect(blend.playing).toBe(true);
            await fireEvent.click(swap);
            expect(blend.showOther).toBe(true);
        });

        it("Swap ignores a held Enter", async () => {
            const blend = flicker();
            blend.pause();
            await renderBar("grey", 1000, undefined, { blend });
            // A browser clicks a button on every Enter keydown that isn't cancelled; jsdom doesn't.
            const clicks = (repeat: boolean) =>
                fireEvent.keyDown(button("Swap")!, { key: "Enter", repeat });
            expect(await clicks(false)).toBe(true);
            expect(await clicks(true)).toBe(false);
        });

        it("out of use keeps Pause while it flickers, and nothing once paused", async () => {
            const blend = flicker();
            await renderBar("grey", 1000, undefined, {
                blend,
                inUse: () => false,
            });
            expect(button("Pause flicker")).toBeVisible();
            expect(button("Swap")).toBeNull();
            blend.pause();
            await tick();
            expect(button("Play flicker")).toBeNull();
        });
    });

    describe("a series", () => {
        /** This CF of 2022, with one of 2020, one of 2023 and an IR of 2023 ticked. */
        function series(images = ["cf20", "cf22", "cf23", "ir23"]) {
            const INFO: Record<string, [string, string]> = {
                cf20: ["ColorFundus", "2020-06-03"],
                cf22: ["ColorFundus", "2022-05-10"],
                cf23: ["ColorFundus", "2023-01-01"],
                cf23b: ["ColorFundus", "2023-01-01"],
                ir23: ["InfraredReflectance", "2023-01-01"],
            };
            const all = images.map(
                (id) =>
                    ({
                        image_id: id,
                        is2D: true,
                        instance: {
                            id,
                            modality: INFO[id][0],
                            etdrs_field: "F1",
                            laterality: "R",
                            study: { date: INFO[id][1] },
                            patient: { id: 1 },
                            device: {
                                manufacturer: "Maker",
                                model: id === "cf23b" ? "Two" : "One",
                            },
                        },
                    }) as unknown as AbstractImage,
            );
            const blend = new ViewportBlend(
                all.find((i) => i.image_id === "cf22")!,
                {
                    images: new Map(all.map((i) => [i.image_id, i])),
                    twins: new Map(),
                    registration: { revision: 0 },
                } as never,
                () => images,
                16,
            );
            blend.setMode("series");
            if (images.includes("ir23")) blend.toggleTick("ir23");
            return blend;
        }
        const button = (name: string) =>
            within(bar()).queryByRole("button", { name });
        const slider = () =>
            within(bar()).queryByRole("slider", { name: "Position" });

        it("has ‹ slider › and the date after the settings and a divider, before Hide overlays, and only while it draws", async () => {
            const blend = series(["cf20", "cf22"]);
            const { container } = await renderBar("grey", 1000, undefined, {
                blend,
            });
            const order = [
                within(bar()).getByRole("group", { name: "Window / level" }),
                bar().querySelector("[data-slot=separator]")!,
                button("Previous image")!,
                slider()!,
                button("Next image")!,
                within(bar()).getByText("2022-05-10"),
                button("Hide overlays")!,
            ];
            for (const [i, next] of order.slice(1).entries())
                expect(
                    order[i].compareDocumentPosition(next) &
                        Node.DOCUMENT_POSITION_FOLLOWING,
                ).toBeTruthy();
            await expectNoAxeViolations(container);
            blend.hidden = true;
            await tick();
            expect(slider()).toBeNull();
            expect(bar()).not.toHaveTextContent("2022-05-10");
            blend.hidden = false;
            blend.toggleTick("cf20");
            await tick();
            expect(button("Next image")).toBeNull();
        });

        it("‹ › stop on each image, and are off with their reasons at the ends; a double-click goes back to this image", async () => {
            const blend = series(["cf20", "cf22", "cf23"]);
            await renderBar("grey", 1000, undefined, { blend });
            expect(button("Next image")).not.toHaveAttribute("aria-disabled");
            blend.setPosition(1.4);
            await fireEvent.click(button("Next image")!);
            expect(blend.seriesPosition).toBe(2);
            expect(button("Next image")).toHaveAttribute(
                "aria-disabled",
                "true",
            );
            expect(button("Next image")).toHaveAccessibleDescription(
                "This is the last image",
            );
            expect(button("Previous image")).toHaveAccessibleDescription("");
            await fireEvent.click(button("Next image")!);
            expect(blend.seriesPosition).toBe(2);
            await fireEvent.click(button("Previous image")!);
            await fireEvent.click(button("Previous image")!);
            expect(blend.seriesPosition).toBe(0);
            expect(button("Previous image")).toHaveAttribute(
                "aria-disabled",
                "true",
            );
            expect(button("Previous image")).toHaveAccessibleDescription(
                "This is the first image",
            );
            await fireEvent.dblClick(slider()!);
            expect(blend.showing?.image_id).toBe("cf22");
        });

        it("puts the short name before the date of an image that shares it with another ticked one", async () => {
            const blend = series();
            await renderBar("grey", 1000, undefined, { blend });
            // The slider's tooltip has the name too.
            const shown = (text: string) =>
                within(bar()).getByText(text, { ignore: "[aria-hidden]" });
            expect(shown("2022-05-10")).toBeVisible();
            expect(shown("CF F1 · 2023-01-01")).not.toBeVisible();
            blend.step(1);
            await tick();
            expect(shown("CF F1 · 2023-01-01")).toBeVisible();
            expect(shown("2022-05-10")).not.toBeVisible();
            expect(slider()).toHaveAttribute(
                "aria-valuetext",
                "CF F1 · 2023-01-01",
            );
            blend.toggleTick("ir23");
            blend.step(1);
            await tick();
            expect(shown("2023-01-01")).toBeVisible();
        });

        it("adds the device where two ticked images have the same name, on the bar and in the slider's tooltip", async () => {
            const blend = series(["cf22", "cf23", "cf23b"]);
            await renderBar("grey", 1000, undefined, { blend });
            for (const name of [
                "CF F1 · 2023-01-01 · Maker One",
                "CF F1 · 2023-01-01 · Maker Two",
            ]) {
                blend.step(1);
                await tick();
                expect(
                    within(bar()).getByText(name, { ignore: "[aria-hidden]" }),
                ).toBeVisible();
                expect(slider()).toHaveAttribute("aria-valuetext", name);
            }
        });

        it("folds the settings into View when they don't fit beside it, and unfolds them when the bar widens", async () => {
            // The settings are 380 px; the series and its date need 348.
            await renderBar("grey", 700, undefined, {
                blend: series(["cf20", "cf22"]),
            });
            const widen = async (width: number) => {
                vi.spyOn(
                    HTMLElement.prototype,
                    "clientWidth",
                    "get",
                ).mockImplementation(function (this: HTMLElement) {
                    // Folded, the settings keep only their icon.
                    return this.classList.contains("bar") ? width : 24;
                });
                resized.get(bar())!();
                await tick();
            };
            expect(button("View")).toBeVisible();
            expect(button("Render mode")).toBeNull();
            await widen(728);
            expect(button("View")).toBeNull();
            expect(
                within(bar()).getByRole("slider", { name: "Window low" }),
            ).toBeVisible();
            await widen(727);
            expect(button("View")).toBeVisible();
        });

        it("out of use shows only the date", async () => {
            await renderBar("grey", 1000, undefined, {
                blend: series(["cf20", "cf22"]),
                inUse: () => false,
            });
            expect(within(bar()).getByText("2022-05-10")).toBeVisible();
            expect(within(bar()).queryAllByRole("button")).toEqual([]);
            expect(within(bar()).queryAllByRole("slider")).toEqual([]);
        });

        it("in the narrowest bar the date gives its room to the slider, and shows again out of use", async () => {
            const using = new SvelteSet(["pointer"]);
            await renderBar("grey", 170, undefined, {
                blend: series(["cf20", "cf22"]),
                inUse: () => using.size > 0,
            });
            const date = within(bar()).getByText("2022-05-10");
            expect(date).not.toBeVisible();
            expect(slider()).toBeVisible();
            using.clear();
            await tick();
            expect(date).toBeVisible();
            expect(slider()).toBeNull();
        });
    });
});
