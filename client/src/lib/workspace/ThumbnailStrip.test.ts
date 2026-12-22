import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { describe, expect, it, vi } from "vitest";
import type { ImageGET } from "../../types/openapi_types";
import {
    entry,
    expectNoAxeViolations,
    instance,
    NO_URL,
    workspaceContext,
    workspaceWith,
} from "./testUtils";
import { VIEW_POSITIONS, Workspace } from "./workspace.svelte";
import ThumbnailStrip from "./ThumbnailStrip.svelte";

const tile = createRawSnippet((imageId: () => string) => ({
    render: () => `<div data-testid="tile-${imageId()}"></div>`,
}));
const titleFor = (imageId: string) => ({
    patient: "P-000417",
    device: imageId,
});

/** The tiles' buttons, which hold the strip's tab stop. */
const titles = () => [
    ...document.querySelectorAll<HTMLButtonElement>("[data-tile-index]"),
];
/** The viewport numbers a tile shows. */
const badges = (i: number) =>
    within(screen.getAllByRole("listitem")[i])
        .queryAllByText(/^\d+$/)
        .map((badge) => badge.textContent);
const copies = () => screen.getAllByRole("button", { name: "Copy public ID" });

describe("ThumbnailStrip", () => {
    it("tiles follow the catalogue, and their names say which viewports show them; a click loads nothing, a double-click loads into the selected viewport", async () => {
        const ws = workspaceWith(3, { layout: "2x1" });
        const { container } = render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(ws),
        });
        expect(titles()).toHaveLength(3);
        expect(titles()[0]).toHaveAccessibleName(/img01, in viewport 1$/);
        expect(titles()[1]).toHaveAccessibleName(/img02, in viewport 2$/);
        expect(titles()[2]).toHaveAccessibleName(/img03$/);
        ws.select(1);
        await fireEvent.click(screen.getByTestId("tile-img03"), { detail: 1 });
        expect(ws.slots.map((s) => s.imageId)).toEqual(["img01", "img02"]);
        await fireEvent.dblClick(screen.getByTestId("tile-img03"));
        expect(ws.slots.map((s) => s.imageId)).toEqual(["img01", "img03"]);
        await expectNoAxeViolations(container);
    });

    it("a tile shows no title, only a number for each viewport with its image, the selected one marked", async () => {
        const ws = workspaceWith(3, { layout: "2x2" });
        ws.load(3, "img01");
        ws.select(3);
        render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(ws),
        });
        expect(screen.queryByText(/P-000417/)).toBeNull();
        expect([0, 1, 2].map(badges)).toEqual([["1", "4"], ["2"], ["3"]]);
        expect(screen.getByText("4")).toHaveClass("selected");
        expect(screen.getByText("1")).not.toHaveClass("selected");
        expect(titles()[0]).toHaveAccessibleName(/, in viewport 1, 4$/);

        ws.openRegistrationView(7, "img01", "img02");
        await tick();
        expect([0, 1, 2].map(badges)).toEqual([[], [], []]);
    });

    it("in the registration view a tile that can't be Moving dims its picture, says why in its name and tooltip, and refuses a pick", async () => {
        const metas: Record<string, ImageGET> = {
            cf: instance("cf"),
            ir: instance("ir"),
            os: instance("os", { laterality: "L" }),
            oct: instance("oct", { modality: "OCT", nr_of_frames: 128 }),
        };
        const ws = new Workspace({ writeUrl: () => {} });
        ws.hydrate(
            Object.keys(metas).map((id) => entry(id)),
            NO_URL,
        );
        ws.openRegistrationView(7, "cf", "ir");
        ws.setViewTarget("moving");
        const { container } = render(ThumbnailStrip, {
            props: { tile, titleFor, instanceFor: (id: string) => metas[id] },
            context: workspaceContext(ws),
        });
        const tiles = screen.getAllByRole("listitem");
        expect(tiles.map((t) => t.classList.contains("dimmed"))).toEqual([
            true,
            false,
            true,
            true,
        ]);
        expect(titles()[0]).toHaveAccessibleName(/cf, Fixed$/);
        expect(titles()[1]).toHaveAccessibleName(/ir$/);
        expect(titles()[2]).toHaveAccessibleName(/os, Other eye$/);
        await fireEvent.focus(titles()[3]);
        await waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(/oct.*OCT volume/),
        );
        await expectNoAxeViolations(container);

        await fireEvent.dblClick(screen.getByTestId("tile-os"));
        expect(ws.warning).toBe("Other eye");
        await fireEvent.keyDown(titles()[3], { key: "Enter" });
        expect(ws.registrationView?.moving).toBe("ir");
        expect(ws.noteIn(VIEW_POSITIONS.moving)?.text).toBe("OCT volume");
    });

    it("the name says when the image couldn't load", () => {
        render(ThumbnailStrip, {
            props: {
                tile,
                titleFor,
                failed: (imageId: string) => imageId === "img02",
            },
            context: workspaceContext(workspaceWith(2, { layout: "2x1" })),
        });
        expect(titles()[1]).toHaveAccessibleName(
            /img02, in viewport 2 \(couldn't load\)$/,
        );
        expect(titles()[0]).not.toHaveAccessibleName(/couldn't load/);
    });

    it("on focus a tooltip gives the full title and the gestures that show the image", async () => {
        const ws = workspaceWith(3, { layout: "2x1" });
        ws.select(1);
        render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(ws),
        });
        await fireEvent.focus(titles()[2]);
        const tip = await waitFor(() => {
            const open = document.querySelector(
                '[data-slot="tooltip-content"]',
            );
            expect(open).not.toBeNull();
            return open!;
        });
        expect(tip).toHaveTextContent(/P-000417.*img03/);
        expect(tip).toHaveTextContent(
            "Double-click, Enter or drag to show it in viewport 2",
        );
        expect(titles()[2]).toHaveAccessibleDescription(
            "Double-click, Enter or drag to show it in viewport 2",
        );
    });

    it("Enter and Space on a tile load it into the selected viewport", async () => {
        const ws = workspaceWith(3, { layout: "2x1" });
        render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(ws),
        });
        ws.select(1);
        await fireEvent.keyDown(titles()[2], { key: "Enter" });
        expect(ws.slots.map((s) => s.imageId)).toEqual(["img01", "img03"]);
        await fireEvent.keyDown(titles()[0], { key: " " });
        expect(ws.slots.map((s) => s.imageId)).toEqual(["img01", "img01"]);
    });

    it("on a focused tile the tool letters, X and M act as in a viewport; with Ctrl they don't", async () => {
        const ws = workspaceWith(2);
        render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(ws),
        });
        const tile1 = titles()[0];
        await fireEvent.keyDown(tile1, { key: "z", ctrlKey: true });
        expect(ws.armedTool).toBe("cursor");
        await fireEvent.keyDown(tile1, { key: "b" });
        expect(ws.armedTool).toBe("segment");
        await fireEvent.keyDown(tile1, { key: "x" });
        expect(ws.remove).toBe(true);
        await fireEvent.keyDown(tile1, { key: "m" });
        expect(ws.magnifier.on).toBe(true);
        await fireEvent.keyDown(tile1, { key: "v" });
        expect(ws.armedTool).toBe("cursor");
    });

    it("an S that opens the Paint into list isn't typed into it", async () => {
        const ws = workspaceWith(2);
        ws.attachViewport(0, {
            layers: {
                drawTarget: { name: null },
                mainViewerContext: { segmentationContext: {} },
            },
        } as never);
        render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(ws),
        });
        // fireEvent is false when the key's default, typing it, is off.
        expect(await fireEvent.keyDown(titles()[0], { key: "s" })).toBe(false);
        expect(ws.paintInto).toEqual({ typed: "", choosing: false });
    });

    it("a click without a pointer (screen reader, voice control) loads the tile", async () => {
        const ws = workspaceWith(3, { layout: "2x1" });
        render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(ws),
        });
        ws.select(1);
        await fireEvent.click(titles()[2], { detail: 0 });
        expect(ws.slots.map((s) => s.imageId)).toEqual(["img01", "img03"]);
    });

    it("is one tab stop that arrow keys and Home / End move", async () => {
        render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(workspaceWith(3)),
        });
        const tiles = titles();
        expect(tiles.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
        await fireEvent.keyDown(tiles[0], { key: "ArrowRight" });
        await waitFor(() => expect(tiles[1]).toHaveFocus());
        expect(tiles.map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
        expect(copies().map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
        await fireEvent.keyDown(tiles[1], { key: "End" });
        await waitFor(() => expect(tiles[2]).toHaveFocus());
        await fireEvent.keyDown(tiles[2], { key: "Home" });
        await waitFor(() => expect(tiles[0]).toHaveFocus());
    });

    it("copies the tile's public ID without loading the tile", async () => {
        const writeText = vi.fn(() => Promise.resolve());
        Object.assign(navigator, { clipboard: { writeText } });
        const ws = workspaceWith(3, { layout: "2x1" });
        render(ThumbnailStrip, {
            props: { tile, titleFor },
            context: workspaceContext(ws),
        });
        ws.select(1);
        await fireEvent.click(copies()[2]);
        await fireEvent.dblClick(copies()[2]);
        expect(writeText).toHaveBeenCalledWith("img03");
        expect(ws.slots.map((s) => s.imageId)).toEqual(["img01", "img02"]);
    });
});
