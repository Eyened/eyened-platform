import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import {
    entries,
    expectNoAxeViolations,
    NO_URL,
    workspaceContext,
    workspaceWith,
} from "../testUtils";
import { Workspace } from "../workspace.svelte";
import { hiddenTools } from "./registry";
import ToolPalette from "./ToolPalette.svelte";

// 11 tools and 3 gaps between the 4 bands, plus the Magnifier slot and its gap.
const FLAT = 12 * 40 + 4 * 12;

function renderPalette(ws: Workspace, available: number) {
    return render(ToolPalette, {
        props: { available },
        context: workspaceContext(ws),
    });
}

describe("ToolPalette", () => {
    it("the Magnifier toggle shows its state and never arms or disarms a tool", async () => {
        const ws = workspaceWith(1);
        ws.arm("brush");
        renderPalette(ws, FLAT - 1);
        const magnifier = screen.getByRole("button", { name: "Magnifier" });
        expect(magnifier).toHaveAttribute("aria-pressed", "false");
        await fireEvent.click(magnifier);
        expect(ws.magnifier.on).toBe(true);
        expect(magnifier).toHaveAttribute("aria-pressed", "true");
        expect(ws.armedTool).toBe("brush");
        await fireEvent.click(magnifier);
        expect(ws.magnifier.on).toBe(false);
    });

    it("holds every tool in the order Cursor, View, Measure, Make, with the Cursor pressed and nothing behind a menu", async () => {
        const { container } = renderPalette(workspaceWith(1), FLAT);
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
            "Brush",
            "Polygon",
            "Enhance",
            "Point",
            "Place ETDRS grid",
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

    it("is flat while every slot fits; a pixel short, each band is a split slot", async () => {
        const ws = workspaceWith(1);
        const flat = renderPalette(ws, FLAT);
        expect(
            screen.getByRole("toolbar", { name: "Tools" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Polygon" }),
        ).toBeInTheDocument();
        flat.unmount();

        renderPalette(ws, FLAT - 1);
        expect(screen.queryByRole("button", { name: "Polygon" })).toBeNull();
        expect(
            screen.getByRole("button", { name: "Reset view" }),
        ).toBeInTheDocument();
        await fireEvent.click(screen.getByRole("button", { name: "Brush" }));
        expect(ws.armedTool).toBe("brush");
        await fireEvent.click(
            screen.getByRole("button", { name: "Make tools" }),
        );
        await fireEvent.click(screen.getByRole("button", { name: "Polygon" }));
        expect(ws.armedTool).toBe("polygon");
        expect(
            screen.getByRole("button", { name: "Polygon" }),
        ).toBeInTheDocument();
    });

    it("split layout has one tab stop; ArrowDown moves from the Cursor to the View tool, then its chevron", async () => {
        renderPalette(workspaceWith(1), FLAT - 1);
        const stops = screen
            .getAllByRole("button")
            .filter((b) => b.getAttribute("tabindex") === "0");
        expect(stops).toHaveLength(1);
        stops[0].focus();
        await fireEvent.keyDown(stops[0], { key: "ArrowDown" });
        const zoom = screen.getByRole("button", { name: "Zoom" });
        expect(zoom).toHaveFocus();
        await fireEvent.keyDown(zoom, { key: "ArrowDown" });
        expect(
            screen.getByRole("button", { name: "View tools" }),
        ).toHaveFocus();
    });

    it("a long press on a split slot opens its list and leaves the armed tool alone", async () => {
        vi.useFakeTimers();
        try {
            const ws = workspaceWith(1);
            ws.arm("brush");
            renderPalette(ws, FLAT - 1);
            const brush = screen.getByRole("button", { name: "Brush" });
            await fireEvent.pointerDown(brush, { button: 0 });
            await vi.advanceTimersByTimeAsync(500);
            await fireEvent.pointerUp(brush);
            await fireEvent.click(brush, { detail: 1 });
            expect(
                screen.getByRole("button", { name: "Polygon" }),
            ).toBeInTheDocument();
            expect(ws.armedTool).toBe("brush");
        } finally {
            vi.useRealTimers();
        }
    });

    it("a long press released off the button does not swallow a later key click", async () => {
        vi.useFakeTimers();
        try {
            const ws = workspaceWith(1);
            ws.arm("brush");
            renderPalette(ws, FLAT - 1);
            const brush = screen.getByRole("button", { name: "Brush" });
            await fireEvent.pointerDown(brush, { button: 0 });
            await vi.advanceTimersByTimeAsync(500);
            await fireEvent.click(brush, { detail: 0 });
            expect(ws.armedTool).toBe("cursor");
        } finally {
            vi.useRealTimers();
        }
    });

    it("presses the armed tool, and a second click returns to the Cursor", async () => {
        const ws = workspaceWith(1);
        renderPalette(ws, 1000);
        const zoom = screen.getByRole("button", { name: "Zoom" });
        await fireEvent.click(zoom);
        expect(zoom).toHaveAttribute("aria-pressed", "true");
        await fireEvent.click(zoom);
        expect(ws.armedTool).toBe("cursor");
        expect(zoom).toHaveAttribute("aria-pressed", "false");
    });

    it("a tool's tooltip and accessible description say what it does, on the rail and on a split slot", () => {
        const ws = workspaceWith(1);
        const flat = renderPalette(ws, FLAT);
        expect(
            screen.getByRole("button", { name: "Brush" }),
        ).toHaveAccessibleDescription(
            "Paints into or erases from the selected segmentation",
        );
        expect(
            screen.getByRole("button", { name: "Magnifier" }),
        ).toHaveAccessibleDescription(
            "Shows the area under the pointer magnified in a floating panel",
        );
        flat.unmount();
        renderPalette(ws, FLAT - 1);
        expect(
            screen.getByRole("button", { name: "Brush" }),
        ).toHaveAccessibleDescription(
            "Paints into or erases from the selected segmentation",
        );
    });

    it("a task that hides Measure has no Distance and no ETDRS circle on the rail", () => {
        const ws = new Workspace({ hiddenTools: hiddenTools(["Measure"]) });
        ws.hydrate(entries(1), NO_URL);
        renderPalette(ws, 1000);
        expect(screen.queryByRole("button", { name: "Distance" })).toBeNull();
        expect(
            screen.queryByRole("button", { name: "ETDRS circle" }),
        ).toBeNull();
        expect(
            screen.getByRole("button", { name: "Brush" }),
        ).toBeInTheDocument();
    });
});
