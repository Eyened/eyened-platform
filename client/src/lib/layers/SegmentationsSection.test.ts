import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { modelSegmentations, segmentations } from "$lib/data/stores.svelte";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import { BinaryMask } from "$lib/webgl/mask.svelte";
import {
    graderSegmentation,
    layersContexts,
    ME,
    modelSegmentation,
} from "./testContexts";

vi.mock("$lib/data/api", async (original) => ({
    ...(await original<typeof import("$lib/data/api")>()),
    deleteSegmentation: vi.fn(async (id: number) => {
        segmentations.delete(id);
    }),
}));

const { default: SegmentationsSection } = await import(
    "./SegmentationsSection.svelte"
);

afterEach(() => {
    cleanup();
    segmentations.clear();
    modelSegmentations.clear();
    localStorage.clear();
});

function seed() {
    modelSegmentations.set(11, modelSegmentation(11, "Drusen AI v2"));
    segmentations.set(1, graderSegmentation(1, ME, "Drusen v2"));
    segmentations.set(2, graderSegmentation(2, ME, "Geographic atrophy"));
    segmentations.set(3, graderSegmentation(3, 9, "Hyperreflective foci"));
}

function renderSection(
    over: Parameters<typeof layersContexts>[1] = {},
    open = true,
) {
    const ctx = layersContexts("inst-1", over);
    const ontoggle = vi.fn();
    const view = render(SegmentationsSection, {
        props: { open, ontoggle },
        context: ctx.context,
    });
    return { ...ctx, ontoggle, view };
}

describe("SegmentationsSection", () => {
    it("groups rows AI, Yours, then colleagues by name; AI and Yours start open", async () => {
        seed();
        const { view } = renderSection();
        expect(
            screen.getByRole("button", { name: /Segmentations\s*4/ }),
        ).toHaveAttribute("aria-expanded", "true");
        const groups = screen
            .getAllByRole("heading", { level: 4 })
            .map((h) => h.textContent?.replace(/\s+/g, " ").trim());
        expect(groups).toEqual(["AI 1", "Yours 2", "Grader 9 1"]);
        expect(
            screen.getByRole("button", { name: "Drusen AI v2" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Drusen v2" }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: "Hyperreflective foci" }),
        ).toBeNull();
        await fireEvent.click(screen.getByRole("button", { name: /Grader 9/ }));
        expect(
            screen.getByRole("button", { name: "Hyperreflective foci" }),
        ).toBeInTheDocument();
        await expectNoAxeViolations(view.container);
    });

    it("Area hides the area lines", async () => {
        seed();
        // The BinaryMask constructor only reads the image's size and webgl shaders, so a minimal fake image will do.
        const fakeImage = {
            width: 100,
            height: 100,
            depth: 1,
            webgl: { shaders: {} },
        };
        const mask = new BinaryMask(
            fakeImage as never,
            graderSegmentation(1, ME, "x"),
        );
        mask.pixelArea = 1_000_000;
        renderSection({
            resolution: { x: 1, y: 1, z: 1 },
            getMask: () => mask,
        });
        expect((await screen.findAllByText(/Area this slice/)).length).toBe(3);
        const area = screen.getByRole("switch", { name: "Area" });
        expect(area).toHaveAttribute("aria-checked", "true");
        await fireEvent.click(area);
        expect(screen.queryByText(/Area this slice/)).toBeNull();
        expect(localStorage.getItem("eyened:viewer:layerArea")).toBe("false");
    });

    it("Delete asks first and removes the row on confirm", async () => {
        seed();
        renderSection();
        const row = screen.getByRole("group", {
            name: /Drusen v2 segmentation/,
        });
        await fireEvent.click(
            within(row).getByRole("button", { name: "Delete" }),
        );
        const dialog = await screen.findByRole("dialog");
        expect(
            within(dialog).getByText("Delete segmentation"),
        ).toBeInTheDocument();
        expect(within(dialog).getByText("Drusen v2 [1]")).toBeInTheDocument();
        await fireEvent.click(
            within(dialog).getByRole("button", { name: "Delete" }),
        );
        await vi.waitFor(() =>
            expect(
                screen.queryByRole("button", { name: "Drusen v2" }),
            ).toBeNull(),
        );
    });

    it("deleting the last segmentation puts focus on the section's header", async () => {
        segmentations.set(1, graderSegmentation(1, ME, "Drusen v2"));
        renderSection();
        await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        const dialog = await screen.findByRole("dialog");
        await fireEvent.click(
            within(dialog).getByRole("button", { name: "Delete" }),
        );
        await vi.waitFor(
            () =>
                expect(
                    screen.getByRole("button", { name: /^Segmentations/ }),
                ).toHaveFocus(),
            { timeout: 4000 },
        );
    });

    it("makes nothing itself, and leaves a create and its failure to the options bar", async () => {
        const { segmentationContext, ontoggle, view } = renderSection();
        expect(
            screen.queryByRole("button", { name: "New segmentation" }),
        ).toBeNull();
        segmentationContext.creating = "Drusen";
        segmentationContext.createFailed = "Drusen";
        await tick();
        expect(view.container).not.toHaveTextContent(/Creating|Couldn't/);
        expect(ontoggle).not.toHaveBeenCalled();
    });

    it("shows a running duplicate, then its failure, which opens the collapsed section", async () => {
        const { segmentationContext, ontoggle, view } = renderSection(
            {},
            false,
        );
        segmentationContext.duplicating = true;
        expect(await screen.findByText("Duplicating…")).toBeInTheDocument();
        expect(ontoggle).not.toHaveBeenCalled();
        segmentationContext.duplicating = false;
        segmentationContext.duplicateFailed = true;
        await tick();
        expect(screen.queryByText("Duplicating…")).toBeNull();
        expect(ontoggle).toHaveBeenCalledOnce();
        await view.rerender({ open: true });
        expect(
            screen.getByText("Couldn't duplicate the segmentation"),
        ).toBeInTheDocument();
        await expectNoAxeViolations(view.container);
    });
});
