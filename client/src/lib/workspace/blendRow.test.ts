import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { Line } from "$lib/layers/distanceLines.svelte";
import { LocalizerLines } from "$lib/layers/localizerLines.svelte";
import { fakeImage, layersContexts, ME, reg } from "$lib/layers/testContexts";
import {
    expectNoAxeViolations,
    instance,
    mockWidth,
    workspaceContext,
    workspaceWith,
} from "./testUtils";

// The Magnifier's viewer reaches cornerstone's WADO loader, which throws on import under jsdom.
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));
// Every image of the eye is registered to every other.
vi.mock("$lib/registration/glslPathBetween", () => ({
    glslPathBetween: (_r: unknown, _from: string, to: string) => `map-${to}`,
}));

const { default: WorkspaceFrame } = await import("./WorkspaceFrame.svelte");
const { ViewportBlend } = await import("$lib/layers/viewportBlend.svelte");

const SCHEMA = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
const tri = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 0, y: 10 },
];
const snippet = createRawSnippet((id: () => string) => ({
    render: () => `<div data-testid="${id()}"></div>`,
}));

beforeEach(() => {
    localStorage.clear();
    formSchemasByName.set(SCHEMA, { id: 4, name: SCHEMA } as never);
});
afterEach(() => {
    cleanup();
    formAnnotations.clear();
    formSchemasByName.clear();
});

/** Registration 12 with this many pairs between the CF in viewport 1 and the FAF. */
function register(pairs: number) {
    formAnnotations.set(12, {
        id: 12,
        form_schema_id: 4,
        creator: { id: ME, name: "Me" },
        form_data: { img01: tri.slice(0, pairs), img02: tri.slice(0, pairs) },
    } as never);
}

/** Overlays open on viewport 1, a CF with a FAF and a second CF of the same eye open; no blend yet. */
async function stage(cap = 16) {
    mockWidth({ md: true, xlg: true });
    register(3);
    const ws = workspaceWith(3);
    const ctx = layersContexts("img01", {
        images: [
            fakeImage("img02"),
            fakeImage("img03", {
                modality: "ColorFundus",
                date: "2020-06-03",
            }),
        ],
    });
    Object.assign(ctx.viewerContext, { keyboardCursor: { on: false } });
    const blend = new ViewportBlend(
        ctx.viewerContext.image as never,
        ctx.win as never,
        () => ws.catalogue,
        cap,
    );
    ws.attachViewport(0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            ...ctx,
            blend,
            localizer: new LocalizerLines(() => []),
            projectionSources: [],
            scale: null,
            pointTarget: { id: null, canEdit: false, reason: null },
        } as never,
    });
    const context = workspaceContext(ws);
    context.set("globalContext", ctx.globalContext);
    render(WorkspaceFrame, {
        props: {
            viewer: snippet,
            tile: snippet,
            titleFor: () => null,
            instanceFor: (id: string) => instance(id),
            onaddimages: vi.fn(),
            onremoveimage: vi.fn(),
            unlinksFrom: () => null,
            emptyMessage: null,
            task: null,
        },
        context,
    });
    await fireEvent.click(screen.getByRole("button", { name: "Overlays" }));
    return { ws, ctx, blend };
}

const overlays = () => screen.getByRole("region", { name: "Overlays" });
const section = () =>
    within(overlays()).queryByRole("button", { name: /^Blend 1$/ });
const row = (name = "Blend, With FAF · 2024-03-12") =>
    within(overlays()).getByRole("group", { name });
const pane = () =>
    overlays().querySelector<HTMLElement>("[data-slot=selected-pane]")!;
const bar = () =>
    document.querySelector<HTMLElement>("[data-slot=tool-options]")!;
const nameIn = (el: HTMLElement) =>
    within(el).getByRole("button", { name: /^Blend, / });

/** Viewport 1 in Overlay with the FAF, its row selected. */
async function selected() {
    const view = await stage();
    view.blend.setMode("overlay");
    await tick();
    await fireEvent.click(nameIn(row()));
    return view;
}

describe("the blend's row in Overlays", () => {
    it("is there only while the viewport has a blend, in an open section, with the mode as its tag", async () => {
        const { blend } = await stage();
        expect(section()).toBeNull();
        blend.setMode("overlay");
        await tick();
        expect(section()).toHaveAttribute("aria-expanded", "true");
        expect(within(row()).getByText("Overlay")).toBeVisible();
        blend.setMode("checker");
        await tick();
        expect(within(row()).getByText("Checker")).toBeVisible();
        blend.setMode("series");
        await tick();
        // This CF and the other one start ticked.
        expect(
            within(row("Blend, Series · 2 images")).getByText("Series"),
        ).toBeVisible();
        blend.toggleTick("img02");
        await tick();
        expect(row("Blend, Series · 3 images")).toBeVisible();
        blend.setMode("off");
        await tick();
        expect(section()).toBeNull();
    });

    it("isn't there when no registration lines another image up", async () => {
        const { blend } = await stage();
        register(2);
        blend.setMode("overlay");
        await tick();
        expect(section()).toBeNull();
    });

    it("selecting it names it on the Cursor's bar with Hide, Remove and Options; its pane has the name, the kind and Remove; passes axe", async () => {
        await selected();
        const target = bar().querySelector("[data-slot=target]");
        expect(target).toHaveTextContent("Blend · With FAF · 2024-03-12");
        expect(
            [...bar().querySelectorAll("[data-option] button")].map((b) =>
                b.getAttribute("aria-label"),
            ),
        ).toEqual(["Hide", "Remove", "Options"]);
        expect(
            within(pane()).getByRole("heading", {
                name: "With FAF · 2024-03-12",
            }),
        ).toBeVisible();
        expect(within(pane()).getByText("Blend")).toBeVisible();
        expect(
            within(pane()).getByRole("button", { name: "Remove" }),
        ).toBeVisible();
        await expectNoAxeViolations(overlays());
    });

    it("Options by keyboard lands on the mode in the pane, never on Remove", async () => {
        const { blend } = await selected();
        blend.setMode("checker");
        await tick();
        const options = within(bar()).getByRole("button", { name: "Options" });
        options.focus();
        await fireEvent.keyDown(options, { key: "Enter" });
        await fireEvent.click(options);
        await waitFor(() =>
            expect(
                within(pane()).getByRole("radio", { name: "Checker" }),
            ).toHaveFocus(),
        );
    });

    it("says it can't draw on the row, and why in the pane, also while hidden", async () => {
        const { blend } = await selected();
        const why =
            "Blend off: Registration [12] has 2 pairs, it needs 3. Add one in Registration (R).";
        const mark = () => within(row()).queryByRole("img", { name: why });
        expect(mark()).toBeNull();
        register(2);
        await tick();
        expect(mark()).toBeVisible();
        expect(pane()).toHaveTextContent(why);
        blend.hidden = true;
        await tick();
        expect(mark()).toBeVisible();
        expect(pane()).toHaveTextContent(why);
    });

    it("the row's eye and the bar's Hide hide the other image and keep the blend", async () => {
        const { blend } = await selected();
        await fireEvent.click(
            within(row()).getByRole("button", { name: "Hide blend" }),
        );
        expect(blend.layers({} as never)).toBeNull();
        expect(blend.mode).toBe("overlay");
        await fireEvent.click(
            within(bar()).getByRole("button", { name: "Show" }),
        );
        expect(blend.layers({} as never)).not.toBeNull();
        expect(
            within(row()).getByRole("button", { name: "Hide blend" }),
        ).toBeVisible();
    });
});

describe("a blend's settings in its pane", () => {
    const mode = (name: string) => within(pane()).getByRole("radio", { name });
    const appearance = () =>
        within(pane()).getByRole("button", { name: "Appearance" });
    const dialog = () =>
        within(pane()).queryByRole("dialog", { name: "Appearance" });

    it("the mode switcher changes the viewport and the row's tag", async () => {
        const { blend } = await selected();
        expect(
            within(pane())
                .getAllByRole("radio")
                .map((r) => r.getAttribute("aria-label")),
        ).toEqual(["Overlay", "Checker", "Flicker", "Series"]);
        expect(mode("Overlay")).toBeChecked();
        await fireEvent.click(mode("Checker"));
        expect(blend.mode).toBe("checker");
        expect(mode("Checker")).toBeChecked();
        expect(within(row()).getByText("Checker")).toBeVisible();
    });

    it("Tile size is there only in Checker: 64 at first, and a typed one draws, up to 512", async () => {
        const { blend } = await selected();
        const field = () =>
            within(pane()).queryByRole("spinbutton", { name: "Tile size" });
        expect(field()).toBeNull();
        await fireEvent.click(mode("Checker"));
        expect(field()).toHaveValue(64);
        expect(
            within(pane()).getByRole("slider", { name: "Tile size" }),
        ).toHaveAttribute("aria-valuetext", "64 px");
        await fireEvent.input(field()!, { target: { value: "128" } });
        await fireEvent.change(field()!);
        expect(blend.tile).toBe(128);
        await fireEvent.input(field()!, { target: { value: "900" } });
        await fireEvent.change(field()!);
        expect(blend.tile).toBe(512);
        await fireEvent.click(mode("Flicker"));
        expect(field()).toBeNull();
    });

    it("Appearance opens a dialog with a section per image and takes focus; Esc closes it and gives focus back; passes axe", async () => {
        const { ctx } = await selected();
        appearance().focus();
        await fireEvent.click(appearance());
        await waitFor(() =>
            expect(dialog()).toContainElement(
                document.activeElement as HTMLElement,
            ),
        );
        const other = within(dialog()!).getByRole("group", {
            name: "Other image FAF · 2024-03-12 · in every blend with this image",
        });
        const own = within(dialog()!).getByRole("group", {
            name: "This image CF · 2022-05-10 · in every blend with this image",
        });
        expect(within(own).queryByText("Render mode")).toBeNull();
        expect(within(other).getByText("Render mode")).toBeVisible();
        await fireEvent.click(
            within(other).getByRole("checkbox", { name: "Invert" }),
        );
        expect(ctx.win.blendStyles.get("img02", "other").invert).toBe(true);
        expect(ctx.win.blendStyles.get("img01", "this").invert).toBe(false);
        await expectNoAxeViolations(overlays());
        await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        await waitFor(() => expect(dialog()).toBeNull());
        expect(appearance()).toHaveFocus();
    });

    it("the other image's Render mode list keeps the dialog open", async () => {
        const { ctx } = await selected();
        await fireEvent.click(appearance());
        const list = within(dialog()!).getByRole("button", {
            name: /^Render mode/,
        });
        list.focus();
        await fireEvent.keyDown(list, { key: "Enter" });
        const option = await screen.findByRole("option", { name: "CLAHE" });
        await fireEvent.pointerUp(option);
        await waitFor(() =>
            expect(ctx.win.blendStyles.get("img02", "other").renderMode).toBe(
                "CLAHE",
            ),
        );
        expect(dialog()).not.toBeNull();
    });

    it("in Series has the ticks, each ticked image with its own Appearance, and the names follow the ticks; passes axe", async () => {
        const { ctx, blend } = await selected();
        await fireEvent.click(mode("Series"));
        expect(mode("Series")).toBeChecked();
        const look = (name: string) =>
            within(pane()).queryByRole("button", { name });
        expect(look("Appearance")).toBeNull();
        const images = within(pane()).getByRole("group", { name: "Images" });
        const faf = within(images).getByRole("checkbox", { name: /^FAF/ });
        // This image and the CF of 2020 at first.
        expect(row("Blend, Series · 2 images")).toBeVisible();
        expect(look("Appearance, CF · 2020-06-03")).toBeVisible();
        expect(look("Appearance, FAF · 2024-03-12")).toBeNull();
        await fireEvent.click(faf);
        expect(row("Blend, Series · 3 images")).toBeVisible();
        expect(
            within(pane()).getByRole("heading", { name: "Series · 3 images" }),
        ).toBeVisible();
        expect(bar()).toHaveTextContent("Blend · Series · 3 images");
        await fireEvent.click(look("Appearance, FAF · 2024-03-12")!);
        const popover = within(pane()).getByRole("dialog", {
            name: "Appearance, FAF · 2024-03-12",
        });
        await fireEvent.click(
            within(popover).getByRole("checkbox", { name: "Invert" }),
        );
        expect(ctx.win.blendStyles.get("img02", "series").invert).toBe(true);
        expect(ctx.win.blendStyles.get("img03", "series").invert).toBe(false);
        await expectNoAxeViolations(overlays());
        expect(blend.mode).toBe("series");
    });

    it("at the device's cap the ticks say so, as their group's description", async () => {
        const { blend } = await stage(2);
        blend.setMode("series");
        await tick();
        await fireEvent.click(nameIn(row("Blend, Series · 2 images")));
        const images = within(pane()).getByRole("group", { name: "Images" });
        expect(images).toHaveAccessibleDescription(
            "At most 2 images at once on this device",
        );
        await fireEvent.click(
            within(images).getByRole("checkbox", { name: /2020-06-03/ }),
        );
        expect(images).toHaveAccessibleDescription("");
    });

    it("a series that no image can leave for a two-image mode says why on those modes", async () => {
        const { blend } = await stage();
        register(2);
        blend.setMode("series");
        await tick();
        await fireEvent.click(nameIn(row("Blend, Series · 2 images")));
        const why =
            "It needs an image with 3 pairs. Add them in Registration (R).";
        for (const name of ["Overlay", "Checker", "Flicker"]) {
            expect(mode(name)).toHaveAttribute("aria-disabled", "true");
            expect(mode(name)).toHaveAccessibleDescription(why);
        }
        await fireEvent.click(mode("Overlay"));
        expect(blend.mode).toBe("series");
        register(3);
        await tick();
        await fireEvent.click(mode("Overlay"));
        expect(row()).toBeVisible();
        // It took the FAF, and says so as a pick does.
        expect(
            within(pane()).getByRole("combobox", { name: /^With/ }),
        ).toHaveTextContent("FAF · 2024-03-12");
        expect(
            await screen.findByText("Blended with FAF and selected"),
        ).toHaveAttribute("aria-live", "polite");
    });

    it("from Series back to two images keeps the image picked before, and announces nothing", async () => {
        const { ws, blend } = await selected();
        reg(13, ME, { img01: tri, img03: tri });
        blend.setWith("img03");
        await fireEvent.click(mode("Series"));
        await fireEvent.click(mode("Checker"));
        await tick();
        expect(blend.other?.image_id).toBe("img03");
        expect(ws.announcement).not.toContain("Blended");
    });
});

describe("Remove on a blend", () => {
    it.each([
        ["its row", row, "Remove blend"],
        ["the pane", pane, "Remove"],
        ["the Cursor's bar", bar, "Remove"],
        ["Del", null, ""],
    ])(
        "from %s ends it at once, gives the keys to the viewport, and row 2 says how to start again",
        async (_, where, name) => {
            const { ws, ctx, blend } = await selected();
            blend.tile = 128;
            if (where)
                await fireEvent.click(
                    within(where()).getByRole("button", { name }),
                );
            else ws.barKeys.remove?.();
            await tick();
            expect(screen.queryByRole("dialog")).toBeNull();
            expect(section()).toBeNull();
            expect(blend.mode).toBe("off");
            expect(ctx.viewerContext.focus).toHaveBeenCalled();
            expect(bar()).toHaveTextContent(
                "Blend with FAF removed · Blend on the rail starts it again",
            );
            expect(
                within(bar()).getByRole("button", { name: /^Undo/ }),
            ).toHaveAttribute("aria-disabled", "true");

            // Starting again picks up the settings, not the selection.
            blend.setMode("checker");
            await tick();
            expect(row()).toBeVisible();
            expect(blend.tile).toBe(128);
            expect(ctx.selection.value).toBeNull();
        },
    );

    it("names a series, keeps its ticks, and leaves another selection alone", async () => {
        const { ctx, blend } = await stage();
        blend.setMode("series");
        blend.toggleTick("img02");
        const line = new Line({ x: 0, y: 0 }, { x: 30, y: 40 }, 0);
        ctx.distance.add(line);
        ctx.selection.select({ kind: "line", line, lines: ctx.distance });
        await tick();
        await fireEvent.click(
            within(row("Blend, Series · 3 images")).getByRole("button", {
                name: "Remove blend",
            }),
        );
        expect(bar()).toHaveTextContent(
            "Series removed · Blend on the rail starts it again",
        );
        expect(ctx.selection.line()).toBe(line);
        blend.setMode("series");
        await tick();
        expect(row("Blend, Series · 3 images")).toBeVisible();
    });

    it("a hidden blend that is removed shows when it starts again", async () => {
        const { blend } = await selected();
        await fireEvent.click(
            within(bar()).getByRole("button", { name: "Hide" }),
        );
        await fireEvent.click(
            within(bar()).getByRole("button", { name: "Remove" }),
        );
        blend.setMode("overlay");
        await tick();
        expect(
            within(row()).getByRole("button", { name: "Hide blend" }),
        ).toBeVisible();
    });

    it("Display's Off does the same", async () => {
        const { ctx, blend } = await selected();
        await fireEvent.click(screen.getByRole("button", { name: "Display" }));
        const display = screen.getByRole("region", { name: "Display" });
        const heading = within(display).getByRole("button", { name: "Blend" });
        if (heading.getAttribute("aria-expanded") === "false")
            await fireEvent.click(heading);
        await fireEvent.click(
            within(display).getByRole("radio", { name: "Off" }),
        );
        expect(blend.mode).toBe("off");
        expect(bar()).toHaveTextContent("Blend with FAF removed");
        blend.setMode("overlay");
        await tick();
        expect(ctx.selection.value).toBeNull();
    });
});

describe("With and Lined up by in the blend's pane", () => {
    const points = (images: Record<string, number>) =>
        Object.fromEntries(
            Object.entries(images).map(([id, n]) => [id, tri.slice(0, n)]),
        );
    /** Overlay with the FAF through 13, not the older 11 or the newer 14; the CF of 2020 has 2 pairs. */
    async function lists() {
        reg(11, 7, points({ img01: 3, img02: 3 }));
        const view = await stage();
        reg(12, 7, points({ img01: 2, img03: 2 }));
        reg(13, ME, points({ img01: 3, img02: 3 }));
        reg(14, ME, points({ img01: 2, img02: 2 }));
        view.blend.setMode("overlay");
        await tick();
        await fireEvent.click(nameIn(row()));
        return view;
    }
    const field = (name: RegExp) =>
        within(pane()).getByRole("combobox", { name });
    const press = async (el: HTMLElement, ...keys: string[]) => {
        for (const key of keys) {
            await fireEvent.keyDown(el, { key });
            await tick();
        }
    };
    const highlighted = (el: HTMLElement) =>
        document.getElementById(el.getAttribute("aria-activedescendant")!);
    const options = () =>
        within(screen.getByRole("listbox")).getAllByRole("option");
    const described = () =>
        options().map((o) => {
            const by = o.getAttribute("aria-describedby")!;
            return [
                o.getAttribute("aria-label"),
                document.getElementById(by)!.textContent,
            ];
        });

    it("With lists this eye's images with what would line each up; an off one is reached by arrow keys and refused; passes axe", async () => {
        const { blend } = await lists();
        const withField = field(/^With/);
        expect(withField).toHaveTextContent("FAF · 2024-03-12");
        withField.focus();
        await press(withField, "ArrowDown");
        expect(screen.getByText("This eye · OD")).toBeVisible();
        expect(described()).toEqual([
            ["FAF · 2024-03-12", "Registration [13] · Yours · 3 pairs"],
            [
                "CF · 2020-06-03",
                "2 pairs: it needs 3 · Registration [12] · Grader 7",
            ],
        ]);
        expect(options()[1]).toHaveAttribute("aria-disabled", "true");
        await expectNoAxeViolations(screen.getByRole("listbox"));
        await expectNoAxeViolations(overlays());
        await waitFor(() => expect(highlighted(withField)).toBe(options()[0]));
        await press(withField, "ArrowDown");
        expect(highlighted(withField)).toBe(options()[1]);
        await press(withField, "Enter", " ");
        await fireEvent.pointerUp(options()[1]!);
        await tick();
        expect(screen.getByRole("listbox")).toBeVisible();
        expect(blend.other?.image_id).toBe("img02");
    });

    it("picking the image already blended takes the registration its line names, keeping the mode", async () => {
        const { blend } = await lists();
        reg(15, ME, points({ img01: 3, img02: 3 }));
        expect(blend.registration?.id).toBe(13);
        blend.setMode("checker");
        const withField = field(/^With/);
        await press(withField, "Enter");
        await waitFor(() => expect(highlighted(withField)).toBe(options()[0]));
        await press(withField, "Enter");
        expect(screen.queryByRole("listbox")).toBeNull();
        expect(blend.registration?.id).toBe(15);
        expect(blend.mode).toBe("checker");
    });

    it("Lined up by lists the registrations of both images, newest first, and a pick lines the blend up again", async () => {
        const { blend } = await lists();
        const by = field(/^Lined up by/);
        expect(by).toHaveTextContent("Registration [13]");
        await press(by, "Enter");
        expect(described()).toEqual([
            ["Registration [14]", "2 pairs: it needs 3 · Yours"],
            ["Registration [13]", "3 pairs · Yours"],
            ["Registration [11]", "3 pairs · Grader 7"],
        ]);
        await fireEvent.pointerUp(options()[0]!);
        expect(blend.registration?.id).toBe(13);
        await fireEvent.pointerUp(options()[2]!);
        await tick();
        expect(blend.registration?.id).toBe(11);
        expect(blend.other?.image_id).toBe("img02");
        expect(by).toHaveTextContent("Registration [11]");
    });

    it("after the registration is deleted another can be picked; with none left the list says so", async () => {
        const { blend } = await lists();
        formAnnotations.delete(13);
        await tick();
        const by = field(/^Lined up by/);
        expect(by).toHaveTextContent("Choose a registration");
        await press(by, "Enter");
        await fireEvent.pointerUp(
            screen.getByRole("option", { name: "Registration [11]" }),
        );
        await tick();
        expect(blend.registration?.id).toBe(11);
        formAnnotations.clear();
        await tick();
        await press(by, "Enter");
        expect(
            screen.getByText("No registration has points on both images"),
        ).toBeVisible();
    });

    it("are not there in Series", async () => {
        const { blend } = await lists();
        expect(field(/^With/)).toBeVisible();
        blend.setMode("series");
        await tick();
        expect(within(pane()).queryByRole("combobox")).toBeNull();
    });
});
