import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import { defaultBlendStyle } from "./blendStyles";
import { fakeImage, layersContexts } from "./testContexts";

const fakes = vi.hoisted(() => ({ linked: new Set<string>() }));
vi.mock("$lib/registration/glslPathBetween", () => ({
    glslPathBetween: (_r: unknown, from: string, to: string) =>
        from === to || fakes.linked.has(to) ? `map-${to}` : null,
}));

const { default: BlendSection } = await import("./BlendSection.svelte");
const { ViewportBlend } = await import("./viewportBlend.svelte");

const SCHEMA_NAME = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
const tri = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 0, y: 10 },
];

afterEach(() => {
    cleanup();
    formAnnotations.clear();
    formSchemasByName.delete(SCHEMA_NAME);
    fakes.linked.clear();
    vi.unstubAllGlobals();
});

function renderBlend({
    cap = 16,
    images = [
        fakeImage("inst-2"),
        fakeImage("inst-3", { modality: "ColorFundus", date: "2020-06-03" }),
    ],
} = {}) {
    formSchemasByName.set(SCHEMA_NAME, { id: 4, name: SCHEMA_NAME } as never);
    const ctx = layersContexts("inst-1", { images });
    const blend = new ViewportBlend(
        ctx.viewerContext.image as never,
        ctx.win as never,
        () => ctx.workspace.catalogue,
        cap,
    );
    const view = render(BlendSection, {
        props: { blend, open: true, ontoggle: vi.fn() },
        context: ctx.context,
    });
    return { ...ctx, ...view, blend };
}

describe("BlendSection, pair modes", () => {
    /** Two same-day FAFs from one device in the current registration: inst-3 is "#2" and has 2 pairs. */
    function withTwins() {
        formAnnotations.set(12, {
            id: 12,
            form_schema_id: 4,
            form_data: {
                "inst-1": tri,
                "inst-2": tri,
                "inst-3": [tri[0], tri[1], null],
            },
        } as never);
        const view = renderBlend({
            images: [fakeImage("inst-2"), fakeImage("inst-3")],
        });
        view.blend.setMode("overlay");
        return view;
    }

    it("lists With as radio rows named by the name and device lines, described by the pair count, the first checked", async () => {
        withTwins();
        const first = await screen.findByRole("radio", {
            name: "FAF · 2024-03-12 Heidelberg Spectralis",
        });
        const retake = screen.getByRole("radio", {
            name: "FAF · 2024-03-12 #2 Heidelberg Spectralis",
        });
        expect(first).toBeChecked();
        expect(first).toHaveAccessibleDescription("3 pairs");
        expect(retake).toHaveAccessibleDescription("2 pairs");
    });

    it("a click on a row's thumbnail picks it", async () => {
        const { blend } = withTwins();
        formAnnotations.set(13, {
            id: 13,
            form_schema_id: 4,
            form_data: { "inst-1": tri, "inst-3": tri },
        } as never);
        const retake = await screen.findByRole("radio", { name: /#2/ });
        await vi.waitFor(() => expect(retake).toBeEnabled());
        const thumb = (retake as HTMLInputElement).labels![0]!.querySelector(
            "img",
        )!;
        await fireEvent.click(thumb);
        expect(retake).toBeChecked();
        expect(blend.other?.image_id).toBe("inst-3");
        expect(blend.registration?.id).toBe(13);
    });

    it("an image without 3 pairs in any registration can't be picked", async () => {
        const { blend } = withTwins();
        const retake = await screen.findByRole("radio", { name: /#2/ });
        expect(retake).toBeDisabled();
        expect(blend.other?.image_id).toBe("inst-2");
    });

    it("after the blend's registration is deleted, the same image can be picked again through another", async () => {
        const { blend } = withTwins();
        formAnnotations.set(11, {
            id: 11,
            form_schema_id: 4,
            form_data: { "inst-1": tri, "inst-2": tri },
        } as never);
        formAnnotations.delete(12);
        const row = await screen.findByRole("radio", { name: /^FAF/ });
        await vi.waitFor(() => expect(row).not.toBeChecked());
        await fireEvent.click(row);
        expect(blend.registration?.id).toBe(11);
        expect(row).toBeChecked();
    });

    it("says no registration lines these images up only in pair modes; once one does, With offers its first image; passes axe", async () => {
        const { blend, container } = renderBlend();
        blend.setMode("overlay");
        expect(
            await screen.findByText("No registration lines these images up"),
        ).toBeInTheDocument();
        blend.setMode("series");
        await vi.waitFor(() =>
            expect(
                screen.queryByText("No registration lines these images up"),
            ).toBeNull(),
        );
        formAnnotations.set(12, {
            id: 12,
            form_schema_id: 4,
            form_data: { "inst-1": tri, "inst-2": tri },
        } as never);
        blend.setMode("overlay");
        expect(
            await screen.findByRole("radio", {
                name: "FAF · 2024-03-12 Heidelberg Spectralis",
            }),
        ).toBeChecked();
        expect(
            screen.getByText("Pairs through: Registration [12]"),
        ).toBeInTheDocument();
        await expectNoAxeViolations(container);
    });

    it("disables Swap while the flicker plays, and both buttons under 3 pairs", async () => {
        vi.stubGlobal("matchMedia", () => ({ matches: false }));
        formAnnotations.set(12, {
            id: 12,
            form_schema_id: 4,
            form_data: { "inst-1": tri, "inst-2": tri },
        } as never);
        const { blend } = renderBlend();
        blend.setMode("flicker");
        expect(
            await screen.findByRole("button", { name: "Swap" }),
        ).toBeDisabled();
        await fireEvent.click(
            screen.getByRole("button", { name: "Pause flicker" }),
        );
        expect(screen.getByRole("button", { name: "Swap" })).toBeEnabled();
        blend.pause();
        formAnnotations.set(12, {
            id: 12,
            form_schema_id: 4,
            form_data: { "inst-1": tri, "inst-2": [tri[0]] },
        } as never);
        await vi.waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Play flicker" }),
            ).toBeDisabled(),
        );
        expect(screen.getByRole("button", { name: "Swap" })).toBeDisabled();
    });

    it("Reset gives the other image its starting look back", async () => {
        formAnnotations.set(12, {
            id: 12,
            form_schema_id: 4,
            form_data: { "inst-1": tri, "inst-2": tri },
        } as never);
        const { win, blend } = renderBlend();
        win.blendStyles.set("inst-2", "other", {
            colour: "#ffffff",
            opacity: 0.2,
            invert: true,
        });
        blend.setMode("overlay");
        await fireEvent.click(
            await screen.findByRole("button", { name: "Reset" }),
        );
        expect(win.blendStyles.get("inst-2", "other")).toEqual(
            defaultBlendStyle("other"),
        );
    });
});

describe("BlendSection, Series", () => {
    /** This CF (2022), a CF of 2020 and a FAF of 2024 registered to it; a CF of 2023 that is not. */
    function series(cap = 16) {
        fakes.linked.add("inst-2");
        fakes.linked.add("inst-3");
        const view = renderBlend({
            cap,
            images: [
                fakeImage("inst-2"),
                fakeImage("inst-3", {
                    modality: "ColorFundus",
                    date: "2020-06-03",
                }),
                fakeImage("inst-4", {
                    modality: "ColorFundus",
                    date: "2023-01-01",
                }),
            ],
        });
        view.blend.setMode("series");
        return view;
    }

    it("lists registered images oldest first with this image's modality ticked and this image locked; passes axe", async () => {
        const { container } = series();
        const boxes = await screen.findAllByRole("checkbox");
        expect(boxes.map((b) => b.getAttribute("aria-checked"))).toEqual([
            "true",
            "true",
            "false",
        ]);
        expect(boxes[1]).toBeDisabled();
        expect(
            screen.getByText("Series · 2 registered images"),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Appearance, CF · 2022-05-10" }),
        ).toBeEnabled();
        expect(screen.queryByText(/2023-01-01/)).toBeNull();
        await expectNoAxeViolations(container);
    });

    it("steps with Next, Page Down and Previous, and a double-click on the handle returns to this image", async () => {
        const { blend } = series();
        await fireEvent.click((await screen.findAllByRole("checkbox"))[2]!); // tick the FAF
        const slider = screen.getByRole("slider", { name: "Position" });
        expect(slider).toHaveAttribute("aria-valuetext", "CF · 2022-05-10");
        await fireEvent.keyDown(slider, { key: "PageDown" });
        expect(blend.showing?.image_id).toBe("inst-2");
        await fireEvent.click(
            screen.getByRole("button", { name: "Previous image" }),
        );
        await fireEvent.click(
            screen.getByRole("button", { name: "Previous image" }),
        );
        expect(blend.showing?.image_id).toBe("inst-3");
        await fireEvent.dblClick(slider);
        expect(blend.showing?.image_id).toBe("inst-1");
    });

    it("disables unticked images at the device limit and asks for a second image when only this one is ticked", async () => {
        series(2);
        const boxes = await screen.findAllByRole("checkbox");
        expect(boxes[2]).toBeDisabled();
        expect(
            screen.getByText("At most 2 images at once on this device"),
        ).toBeInTheDocument();
        await fireEvent.click(boxes[0]!); // untick the 2020 CF
        expect(
            await screen.findByText("Tick another image to walk a series."),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Next image" }),
        ).toBeDisabled();
    });

    it("says so when no other loaded image is registered to this one", async () => {
        const { blend } = renderBlend();
        blend.setMode("series");
        expect(
            await screen.findByText(
                "No other loaded image of this eye is registered to this one.",
            ),
        ).toBeInTheDocument();
    });

    it("an Appearance popover changes only its own image", async () => {
        const { win, blend } = series();
        blend.toggleTick("inst-2");
        await fireEvent.click(
            await screen.findByRole("button", {
                name: "Appearance, FAF · 2024-03-12",
            }),
        );
        await fireEvent.click(
            await screen.findByRole("checkbox", { name: "Invert" }),
        );
        expect(win.blendStyles.get("inst-2", "series").invert).toBe(true);
        expect(win.blendStyles.get("inst-3", "series").invert).toBe(false);
    });
});
