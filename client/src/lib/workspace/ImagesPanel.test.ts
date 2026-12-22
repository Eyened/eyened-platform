import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formAnnotations } from "$lib/data/stores.svelte";
import { ME, reg } from "$lib/layers/testContexts";
import type { ImageGET } from "../../types/openapi_types";
import { IMAGE_MIME } from "./dragTypes";
import ImagesPanel from "./ImagesPanel.svelte";
import {
    entry,
    expectNoAxeViolations,
    instance,
    NO_URL,
    workspaceContext,
} from "./testUtils";
import { VIEW_POSITIONS, Workspace } from "./workspace.svelte";

function renderPanel(
    entries = [
        entry("img01"),
        entry("img02", { date: "2024-01-09" }),
        entry("img03", { patient: "P-000502" }),
    ],
    over: Record<string, unknown> = {},
) {
    const ws = new Workspace({ writeUrl: () => {} });
    ws.hydrate(entries, { ...NO_URL, layout: "2x1" });
    const props = {
        titleFor: (id: string) => ({ patient: "x", device: id }),
        instanceFor: (id: string) =>
            instance(id, {
                etdrs_field:
                    ({ img02: "F2", img03: "F3" } as const)[id as "img02"] ??
                    "F1",
            }),
        onaddimages: vi.fn(),
        onloaded: vi.fn(),
        unlinksFrom: (): string | null => null,
        // As the viewer does: the image leaves the window.
        onremove: vi.fn(async (id: string) => ws.removeImage(id)),
        ...over,
    };
    const { container } = render(ImagesPanel, {
        props,
        context: workspaceContext(ws),
    });
    return { ws, props, container };
}

/** A row's main button: its name ends with the viewports that show it. */
const ROW = /in viewport \d$|not in view$/i;
const rows = () => screen.getAllByRole("button", { name: ROW });
const hidden = () => screen.getByRole("button", { name: /not in view$/i });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("ImagesPanel", () => {
    it("is a list per patient and visit, named by its two headings, whose rows hold buttons", async () => {
        const { container } = renderPanel();
        expect(screen.getAllByRole("list")).toHaveLength(3);
        // The second visit's list borrows the first one's patient heading.
        const later = screen.getByRole("list", {
            name: "P-000417 2024-01-09",
        });
        expect(within(later).getAllByRole("listitem")).toHaveLength(1);
        expect(
            screen.getByRole("list", { name: "P-000502 2023-05-04" }),
        ).toBeInTheDocument();
        await expectNoAxeViolations(container);
    });

    it("a row's name says which viewport shows it, or that none does", () => {
        renderPanel();
        expect(button(/OD · CF F2.*in viewport 2$/)).toBeInTheDocument();
        expect(hidden()).toBeInTheDocument();
    });

    it("has one tab stop per list, on the selected viewport's image; arrows move across lists without loading, Enter loads", async () => {
        const { ws, props } = renderPanel();
        const all = rows();
        expect(all.filter((o) => o.tabIndex === 0)).toEqual([all[0]]);
        expect(all[0]).toHaveAttribute("aria-current", "true");

        all[0].focus();
        await fireEvent.keyDown(all[0], { key: "ArrowDown" });
        await waitFor(() => expect(all[1]).toHaveFocus());
        await fireEvent.keyDown(all[1], { key: "End" });
        await waitFor(() => expect(all[2]).toHaveFocus());
        expect(all.filter((o) => o.tabIndex === 0)).toEqual([all[2]]);
        expect(ws.slots[0].imageId).toBe("img01");

        await fireEvent.keyDown(all[2], { key: "Enter" });
        expect(ws.slots[0].imageId).toBe("img03");
        expect(props.onloaded).toHaveBeenCalled();
    });

    it("a click loads nothing; a double-click loads into the selected viewport", async () => {
        const { ws, props } = renderPanel();
        const row = hidden();
        await fireEvent.click(row, { detail: 1 });
        expect(ws.slots[0].imageId).toBe("img01");
        expect(props.onloaded).not.toHaveBeenCalled();
        await fireEvent.dblClick(row);
        expect(ws.slots[0].imageId).toBe("img03");
        expect(props.onloaded).toHaveBeenCalled();
    });

    it("a click without a pointer (screen reader, voice control) loads the image", async () => {
        const { ws, props } = renderPanel();
        await fireEvent.click(hidden(), { detail: 0 });
        expect(ws.slots[0].imageId).toBe("img03");
        expect(props.onloaded).toHaveBeenCalled();
    });

    it("dragging an image carries its id", async () => {
        renderPanel();
        const setData = vi.fn();
        await fireEvent.dragStart(button(/in viewport 2$/), {
            dataTransfer: { setData, effectAllowed: "" },
        });
        expect(setData).toHaveBeenCalledWith(IMAGE_MIME, "img02");
    });

    it("a row's tooltip names the gestures and where the image will show", async () => {
        const { ws } = renderPanel();
        ws.select(1);
        rows()[0].focus();
        expect(
            await screen.findByText(
                "Double-click, Enter or drag to show it in viewport 2",
            ),
        ).toBeInTheDocument();
    });

    it("the focused row's Show in n and Remove are tab stops of their own, the other rows' aren't", async () => {
        renderPanel();
        const stops = () =>
            screen
                .getAllByRole("button", { name: /^(Show in|Remove from)/ })
                .filter((b) => b.tabIndex === 0)
                .map((b) => b.getAttribute("aria-label"));
        hidden().focus();
        await waitFor(() =>
            expect(stops()).toEqual([
                "Show in 1, OD CF F3",
                "Remove from this window, OD CF F3",
            ]),
        );
    });

    it("Show in n shows the image in the selected viewport with one click, then leaves the row, where keyboard focus stays", async () => {
        const { ws, props } = renderPanel();
        ws.select(1);
        const show = await screen.findByRole("button", {
            name: "Show in 2, OD CF F3",
        });
        show.focus();
        await fireEvent.click(show, { detail: 0 });
        expect(ws.slots.map((s) => s.imageId)).toEqual(["img01", "img03"]);
        expect(props.onloaded).toHaveBeenCalled();
        expect(
            screen.queryByRole("button", { name: /Show in 2.*F3/ }),
        ).toBeNull();
        await waitFor(() => expect(rows()[2]).toHaveFocus());
    });

    it("in the registration view a pick shows in Fixed or Moving, and says so", async () => {
        const { ws } = renderPanel();
        const third = rows()[2];
        ws.openRegistrationView(7, "img01", null);
        const show = await screen.findByRole("button", {
            name: "Show in Moving, OD CF F3",
        });
        // The view covers the grid, so no row names a viewport; Fixed and Moving are in view.
        expect(screen.queryAllByRole("button", { name: ROW })).toEqual([]);
        third.focus();
        expect(
            await screen.findByText(
                "Double-click or Enter to show it in Moving",
            ),
        ).toBeInTheDocument();
        await fireEvent.click(show, { detail: 1 });
        expect(ws.registrationView?.moving).toBe("img03");
    });

    describe("in the registration view", () => {
        const P2 = { id: 2, identifier: "P-000502" };
        const metas: Record<string, ImageGET> = {
            cf: instance("cf"),
            ir: instance("ir", { modality: "InfraredReflectance" }),
            faf: instance("faf", { modality: "Autofluorescence" }),
            uwf: instance("uwf", { etdrs_field: "F2" }),
            oct: instance("oct", { modality: "OCT", nr_of_frames: 128 }),
            os: instance("os", { laterality: "L" }),
            p2: instance("p2", { patient: P2 } as never),
        };
        const ids = ["cf", "ir", "faf", "uwf", "oct_proj", "oct", "os", "p2"];
        const P = { x: 1, y: 1 };

        afterEach(() => formAnnotations.clear());

        /** Five images of OD, an OCT's B-scans, the other eye and another patient; registration 7 has Fixed cf and Moving ir, Moving selected. */
        function renderView() {
            reg(7, ME, {
                cf: [P, P, P, P],
                ir: [P, P, P, null],
                faf: [null, P, null, P],
                oct: [P],
            });
            const out = renderPanel(
                ids.map((id) => entry(id)),
                {
                    instanceFor: (id: string) =>
                        metas[id.replace(/_proj$/u, "")],
                },
            );
            out.ws.openRegistrationView(7, "cf", "ir");
            out.ws.setViewTarget("moving");
            return out;
        }
        const row = (id: string) =>
            document.querySelector<HTMLElement>(
                `[data-index="${ids.indexOf(id)}"]`,
            )!;
        const thumb = (id: string) => row(id).querySelector("img")!;

        it("each row says Fixed, Moving or its pairs with Fixed; those that can't be Moving dim their picture and say why", async () => {
            const { container } = renderView();
            await tick();
            const slots = ids.map((id) =>
                row(id).lastElementChild?.textContent?.trim(),
            );
            expect(slots).toEqual([
                "Fixed",
                "Moving",
                "2 pairs",
                "",
                "1 pair",
                "OCT volume",
                "Other eye",
                "Other patient",
            ]);
            const dimmed = ids.filter((id) =>
                thumb(id).classList.contains("dimmed"),
            );
            expect(dimmed).toEqual(["cf", "oct", "os", "p2"]);
            expect(row("os")).toHaveAccessibleDescription("Other eye");
            expect(row("cf")).toHaveAccessibleDescription("Fixed");
            expect(row("faf")).toHaveAccessibleName(/2 pairs$/);
            await expectNoAxeViolations(container);
        });

        it("a pick on a row that can't be Moving is refused with its reason", async () => {
            const { ws, props } = renderView();
            await fireEvent.dblClick(row("os"));
            await fireEvent.keyDown(row("p2"), { key: "Enter" });
            expect(ws.registrationView?.moving).toBe("ir");
            expect(ws.warning).toBe("Other patient");
            expect(ws.noteIn(VIEW_POSITIONS.moving)?.text).toBe(
                "Other patient",
            );
            expect(props.onloaded).not.toHaveBeenCalled();

            await fireEvent.dblClick(row("faf"));
            expect(ws.registrationView?.moving).toBe("faf");
        });
    });

    describe("Remove", () => {
        it("takes the image out and empties its viewport; keyboard focus goes to the next row", async () => {
            const { ws } = renderPanel();
            const remove = button("Remove from this window, OD CF F2");
            remove.focus();
            await fireEvent.click(remove, { detail: 0 });
            await waitFor(() => expect(rows()).toHaveLength(2));
            expect(ws.slots.map((s) => s.imageId)).toEqual(["img01", null]);
            await waitFor(() =>
                expect(button(/OD · CF F3.*not in view$/i)).toHaveFocus(),
            );
        });

        it("after the last image keyboard focus goes to Add images…", async () => {
            renderPanel([entry("img01")]);
            const remove = button("Remove from this window, OD CF F1");
            remove.focus();
            await fireEvent.click(remove, { detail: 0 });
            await waitFor(() => expect(button("Add images…")).toHaveFocus());
        });

        it("ignores the second click of a double-click, which lands on the next row", async () => {
            const { props } = renderPanel();
            await fireEvent.click(button(/^Remove.*F2$/), { detail: 2 });
            expect(props.onremove).not.toHaveBeenCalled();
        });

        it("a second press while the first is still running sends nothing", async () => {
            const onremove = vi.fn(() => new Promise<void>(() => {}));
            renderPanel(undefined, { onremove });
            await fireEvent.click(button(/^Remove.*F2$/), { detail: 1 });
            await fireEvent.click(button(/^Remove.*F2$/), { detail: 1 });
            expect(onremove).toHaveBeenCalledOnce();
        });

        it("says when it also unlinks the image from the set", () => {
            renderPanel(undefined, {
                unlinksFrom: (id: string) =>
                    id === "img02" ? "set 12's images" : null,
            });
            expect(
                button(
                    "Remove from this window and from set 12's images, OD CF F2",
                ),
            ).toBeInTheDocument();
            expect(
                button("Remove from this window, OD CF F1"),
            ).toBeInTheDocument();
        });

        it("an image that has to stay keeps its row, and the notice says why until the next try", async () => {
            const onremove = vi
                .fn()
                .mockRejectedValueOnce(
                    new Error(
                        "Its latest changes couldn't be saved, so the image stays open. Try again.",
                    ),
                )
                .mockReturnValue(new Promise(() => {}));
            const { container } = renderPanel(undefined, {
                onremove,
                unlinksFrom: () => "set 12's images",
            });
            await fireEvent.click(button(/^Remove.*F2,?/), { detail: 1 });
            const alert = await screen.findByRole("alert");
            expect(alert).toHaveTextContent("OD · CF F2 couldn't be removed");
            expect(alert).toHaveTextContent(
                "Its latest changes couldn't be saved, so the image stays open. Try again.",
            );
            expect(rows()).toHaveLength(3);
            await expectNoAxeViolations(container);
            await fireEvent.click(button(/^Remove.*F2,?/), { detail: 1 });
            expect(screen.queryByRole("alert")).toBeNull();
        });

        it("on an OCT says that its other row goes too", () => {
            renderPanel([entry("img01_proj"), entry("img01"), entry("img02")]);
            expect(
                button(/^Remove from this window, .*en-face/),
            ).toHaveAccessibleDescription("Also removes its B-scans");
            expect(
                button(/^Remove from this window, .*B-scans/),
            ).toHaveAccessibleDescription("Also removes its en-face image");
            expect(
                button(/^Remove from this window, .*F2/),
            ).not.toHaveAccessibleDescription();
        });
    });
});
