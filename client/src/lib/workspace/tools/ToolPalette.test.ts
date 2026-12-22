import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pointArming } from "$lib/forms/pointArming.svelte";
import {
    entries,
    expectNoAxeViolations,
    mockWidth,
    NO_URL,
    workspaceContext,
    workspaceWith,
} from "../testUtils";
import { layersContexts } from "$lib/layers/testContexts";
import { Workspace } from "../workspace.svelte";
import { hiddenTools } from "./registry";
import ToolPalette from "./ToolPalette.svelte";

function renderPalette(ws: Workspace) {
    return render(ToolPalette, { context: workspaceContext(ws) });
}

const button = (name: string) => screen.getByRole("button", { name });
const names = () =>
    screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
const shortWindow = () => mockWidth({ md: true, xlg: true, short: true });

afterEach(() => {
    vi.restoreAllMocks();
    pointArming.session = null;
});

describe("ToolPalette", () => {
    it("the Magnifier toggle shows its state and never arms or disarms a tool", async () => {
        const ws = workspaceWith(1);
        ws.arm("segment");
        renderPalette(ws);
        const magnifier = screen.getByRole("button", { name: "Magnifier" });
        expect(magnifier).toHaveAttribute("aria-pressed", "false");
        await fireEvent.click(magnifier);
        expect(ws.magnifier.on).toBe(true);
        expect(magnifier).toHaveAttribute("aria-pressed", "true");
        expect(ws.armedTool).toBe("segment");
        await fireEvent.click(magnifier);
        expect(ws.magnifier.on).toBe(false);
    });

    it("holds every tool in the order Cursor, View, Measure, Make, with the Cursor pressed and nothing behind a menu", async () => {
        const { container } = renderPalette(workspaceWith(1));
        expect(
            screen
                .getAllByRole("button")
                .map((b) => b.getAttribute("aria-label")),
        ).toEqual([
            "Cursor",
            "Zoom",
            "Cross-hair",
            "Reset view",
            "Distance",
            "ETDRS circle",
            "Segment",
            "Registration",
            "Blend",
            "ETDRS grid",
            "Magnifier",
        ]);
        expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(
            1,
        );
        expect(screen.getByRole("button", { name: "Cursor" })).toHaveAttribute(
            "aria-pressed",
            "true",
        );
        await expectNoAxeViolations(container);
    });

    it("a short window folds View and Measure into split buttons; Reset view and the Make band never fold", async () => {
        const size = shortWindow();
        const { container } = renderPalette(workspaceWith(1));
        expect(names()).toEqual([
            "Cursor",
            "Zoom",
            "View tools",
            "Reset view",
            "Distance",
            "Measure tools",
            "Segment",
            "Registration",
            "Blend",
            "ETDRS grid",
            "Magnifier",
        ]);
        await expectNoAxeViolations(container);

        size.resize({ md: true, xlg: true, short: false });
        expect(
            await screen.findByRole("button", { name: "Cross-hair" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "View tools" })).toBeNull();
    });

    it("the chevron opens the band's list; a pick arms the tool, shows it on the split button and closes the list", async () => {
        shortWindow();
        const ws = workspaceWith(1);
        renderPalette(ws);
        await fireEvent.click(button("View tools"));
        await fireEvent.click(button("Cross-hair"));
        expect(ws.armedTool).toBe("crosshair");
        expect(button("View tools")).toHaveAttribute("aria-expanded", "false");
        expect(button("View tools")).toHaveFocus();
        expect(button("Cross-hair")).toHaveAttribute("aria-pressed", "true");
        expect(screen.queryByRole("button", { name: "Zoom" })).toBeNull();
    });

    it("split layout has one tab stop; ArrowDown moves from the Cursor to the View tool, then its chevron", async () => {
        shortWindow();
        renderPalette(workspaceWith(1));
        const stops = screen
            .getAllByRole("button")
            .filter((b) => b.getAttribute("tabindex") === "0");
        expect(stops).toHaveLength(1);
        stops[0].focus();
        await fireEvent.keyDown(stops[0], { key: "ArrowDown" });
        expect(button("Zoom")).toHaveFocus();
        await fireEvent.keyDown(button("Zoom"), { key: "ArrowDown" });
        expect(button("View tools")).toHaveFocus();
    });

    it("presses the armed tool, and a second click returns to the Cursor", async () => {
        const ws = workspaceWith(1);
        renderPalette(ws);
        const zoom = screen.getByRole("button", { name: "Zoom" });
        await fireEvent.click(zoom);
        expect(zoom).toHaveAttribute("aria-pressed", "true");
        await fireEvent.click(zoom);
        expect(ws.armedTool).toBe("cursor");
        expect(zoom).toHaveAttribute("aria-pressed", "false");
    });

    it("while a form question places points no tool is pressed, and a click on the suspended tool arms it again", async () => {
        const ws = workspaceWith(1);
        ws.arm("segment");
        pointArming.arm({
            key: "form-point",
            persistChanges: vi.fn(),
        } as never);
        renderPalette(ws);
        expect(screen.queryAllByRole("button", { pressed: true })).toEqual([]);
        await fireEvent.click(button("Segment"));
        expect(ws.armedTool).toBe("segment");
        expect(pointArming.session).toBeNull();
        expect(button("Segment")).toHaveAttribute("aria-pressed", "true");
    });

    it("focus opens a tooltip with the tool's name, its key and what it does", async () => {
        renderPalette(workspaceWith(1));
        button("Cursor").focus();
        await waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(
                /^Cursor\s*V\s*Drag to pan, click an object to select it$/,
            ),
        );
    });

    it("Segment's tooltip gives its name, its key and that it paints or erases", async () => {
        renderPalette(workspaceWith(1));
        button("Segment").focus();
        await waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(
                /^Segment\s*S\s*Paints into or erases from a segmentation$/,
            ),
        );
    });

    it("Registration's tooltip gives its name, its key R and that it opens the registration view", async () => {
        renderPalette(workspaceWith(1));
        button("Registration").focus();
        await waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(
                /^Registration\s*R\s*Opens the registration view$/,
            ),
        );
    });

    it("Esc closes a tooltip that focus opened, before it puts the tool away", async () => {
        const ws = workspaceWith(1);
        ws.arm("zoom");
        renderPalette(ws);
        const tooltip = () =>
            document.querySelector('[data-slot="tooltip-content"]');
        button("Reset view").focus();
        await waitFor(() =>
            expect(tooltip()).toHaveTextContent(
                /^Reset view\s*Fits the image in the viewport again$/,
            ),
        );
        // The viewer's keymap asks the window first; the tooltip closes itself.
        const esc = () => {
            ws.escape();
            return fireEvent.keyDown(document.body, { key: "Escape" });
        };
        await esc();
        await waitFor(() => expect(tooltip()).toBeNull());
        expect(ws.armedTool).toBe("zoom");
        await esc();
        expect(ws.armedTool).toBe("cursor");
    });

    it("in the registration view the tools that are off say why, stay in the arrow-key order and don't arm", async () => {
        const ws = workspaceWith(2);
        // A fundus image in viewport 1, which Blend needs.
        ws.attachViewport(0, { layers: layersContexts("img01") } as never);
        ws.openRegistrationView(12, "img01", "img02");
        const { container } = renderPalette(ws);
        const off = () =>
            screen
                .getAllByRole("button")
                .filter((b) => b.getAttribute("aria-disabled") === "true")
                .map((b) => b.getAttribute("aria-label"));
        expect(off()).toEqual([
            "Distance",
            "ETDRS circle",
            "Segment",
            "Blend",
            "ETDRS grid",
        ]);
        expect(button("Distance")).toHaveAccessibleDescription(
            "Not available in the registration view",
        );
        await expectNoAxeViolations(container);

        button("Reset view").focus();
        await fireEvent.keyDown(button("Reset view"), { key: "ArrowDown" });
        expect(button("Distance")).toHaveFocus();
        await waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(
                /^Distance\s*D\s*Not available in the registration view$/,
            ),
        );
        await fireEvent.click(button("Distance"));
        expect(ws.armedTool).toBe("cursor");

        ws.closeRegistrationView();
        await waitFor(() => expect(off()).toEqual([]));
    });

    it("in a short window the Measure list's tools say why they are off in the registration view, and a click arms nothing", async () => {
        shortWindow();
        const ws = workspaceWith(2);
        ws.openRegistrationView(12, "img01", "img02");
        renderPalette(ws);
        await fireEvent.click(button("Measure tools"));
        const circle = button("ETDRS circle");
        expect(circle).toHaveAttribute("aria-disabled", "true");
        expect(circle).toHaveAccessibleDescription(
            "Not available in the registration view",
        );
        await fireEvent.click(circle);
        expect(ws.armedTool).toBe("cursor");
        expect(button("Measure tools")).toHaveAttribute(
            "aria-expanded",
            "true",
        );
    });

    it("a task that hides Measure has no Distance and no ETDRS circle on the rail", () => {
        const ws = new Workspace({ hiddenTools: hiddenTools(["Measure"]) });
        ws.hydrate(entries(1), NO_URL);
        renderPalette(ws);
        expect(screen.queryByRole("button", { name: "Distance" })).toBeNull();
        expect(
            screen.queryByRole("button", { name: "ETDRS circle" }),
        ).toBeNull();
        expect(
            screen.getByRole("button", { name: "Segment" }),
        ).toBeInTheDocument();
    });

    it("a task that hides Segmentation has no Segment on the rail", () => {
        const ws = new Workspace({
            hiddenTools: hiddenTools(["Segmentation"]),
        });
        ws.hydrate(entries(1), NO_URL);
        renderPalette(ws);
        expect(names().slice(-4)).toEqual([
            "Registration",
            "Blend",
            "ETDRS grid",
            "Magnifier",
        ]);
    });
});
