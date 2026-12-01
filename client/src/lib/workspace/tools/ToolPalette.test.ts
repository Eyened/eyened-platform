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

// All tools: 11 slots and 3 gaps between the 4 jobs, plus the Magnifier slot and its gap.
const ALL_TOOLS_FLAT = 12 * 40 + 4 * 12;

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
        renderPalette(ws, ALL_TOOLS_FLAT - 1);
        const magnifier = screen.getByRole("button", { name: "Magnifier" });
        expect(magnifier).toHaveAttribute("aria-pressed", "false");
        await fireEvent.click(magnifier);
        expect(ws.magnifier.on).toBe(true);
        expect(magnifier).toHaveAttribute("aria-pressed", "true");
        expect(ws.armedTool).toBe("brush");
        await fireEvent.click(magnifier);
        expect(ws.magnifier.on).toBe(false);
    });

    it("is flat while every slot fits; a pixel short, each job is a split slot", async () => {
        const ws = workspaceWith(1);
        const flat = renderPalette(ws, ALL_TOOLS_FLAT);
        expect(
            screen.getByRole("toolbar", { name: "Tools" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Polygon" }),
        ).toBeInTheDocument();
        flat.unmount();

        renderPalette(ws, ALL_TOOLS_FLAT - 1);
        expect(screen.queryByRole("button", { name: "Polygon" })).toBeNull();
        expect(
            screen.getByRole("button", { name: "Reset view" }),
        ).toBeInTheDocument();
        await fireEvent.click(screen.getByRole("button", { name: "Brush" }));
        expect(ws.armedTool).toBe("brush");
        await fireEvent.click(
            screen.getByRole("button", { name: "Draw tools" }),
        );
        await fireEvent.click(screen.getByRole("button", { name: "Polygon" }));
        expect(ws.armedTool).toBe("polygon");
        expect(
            screen.getByRole("button", { name: "Polygon" }),
        ).toBeInTheDocument();
    });

    it("split layout has one tab stop; ArrowDown moves from the View tool to its chevron", async () => {
        renderPalette(workspaceWith(1), ALL_TOOLS_FLAT - 1);
        const stops = screen
            .getAllByRole("button")
            .filter((b) => b.getAttribute("tabindex") === "0");
        expect(stops).toHaveLength(1);
        stops[0].focus();
        await fireEvent.keyDown(stops[0], { key: "ArrowDown" });
        expect(
            screen.getByRole("button", { name: "View tools" }),
        ).toHaveFocus();
    });

    it("a long press on a split slot opens its list and leaves the armed tool alone", async () => {
        vi.useFakeTimers();
        try {
            const ws = workspaceWith(1);
            ws.arm("brush");
            renderPalette(ws, ALL_TOOLS_FLAT - 1);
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
            renderPalette(ws, ALL_TOOLS_FLAT - 1);
            const brush = screen.getByRole("button", { name: "Brush" });
            await fireEvent.pointerDown(brush, { button: 0 });
            await vi.advanceTimersByTimeAsync(500);
            await fireEvent.click(brush, { detail: 0 });
            expect(ws.armedTool).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it("presses the armed tool, and a second click returns to No tool", async () => {
        const ws = workspaceWith(1);
        renderPalette(ws, 1000);
        const zoom = screen.getByRole("button", { name: "Zoom" });
        await fireEvent.click(zoom);
        expect(zoom).toHaveAttribute("aria-pressed", "true");
        await fireEvent.click(zoom);
        expect(ws.armedTool).toBeNull();
        expect(zoom).toHaveAttribute("aria-pressed", "false");
    });

    it("a tool's tooltip and accessible description say what it does, on the rail and on a job slot", () => {
        const ws = workspaceWith(1);
        const flat = renderPalette(ws, ALL_TOOLS_FLAT);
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
        renderPalette(ws, ALL_TOOLS_FLAT - 1);
        expect(
            screen.getByRole("button", { name: "Brush" }),
        ).toHaveAccessibleDescription(
            "Paints into or erases from the selected segmentation",
        );
    });

    it("in Browse, ⋯ lists the left-out tools by job and shows the one armed from it", async () => {
        const ws = workspaceWith(1);
        ws.toolMode = "browse";
        const { container } = renderPalette(ws, 1000);
        expect(screen.queryByRole("button", { name: "Brush" })).toBeNull();
        expect(
            screen.getByRole("button", { name: "Distance" }),
        ).toBeInTheDocument();
        await fireEvent.click(
            screen.getByRole("button", { name: "More tools" }),
        );
        expect(screen.getByText("Draw")).toBeInTheDocument();
        const brushRow = screen.getByRole("button", { name: "Brush" });
        expect(brushRow.querySelector("svg")).not.toBeNull();
        await fireEvent.click(brushRow);
        expect(ws.armedTool).toBe("brush");
        expect(
            screen.getByRole("button", { name: "Brush (More tools)" }),
        ).toBeInTheDocument();
        await expectNoAxeViolations(container);
    });

    it("in Browse on /view, ⋯ and All tools end the rail after the Magnifier, in markup and arrow-key order", async () => {
        const ws = workspaceWith(1);
        ws.toolMode = "browse";
        render(ToolPalette, {
            props: { available: 1000, modeToggle: true },
            context: workspaceContext(ws),
        });
        const names = screen
            .getAllByRole("button")
            .map((b) => b.getAttribute("aria-label") ?? b.textContent);
        expect(names.slice(-3)).toEqual([
            "Magnifier",
            "More tools",
            "All tools",
        ]);
        const magnifier = screen.getByRole("button", { name: "Magnifier" });
        magnifier.focus();
        await fireEvent.keyDown(magnifier, { key: "ArrowDown" });
        const more = screen.getByRole("button", { name: "More tools" });
        expect(more).toHaveFocus();
        await fireEvent.keyDown(more, { key: "ArrowDown" });
        expect(screen.getByRole("button", { name: "All tools" })).toHaveFocus();
    });

    it("a task that hides Measure has no Distance on the rail and no ETDRS circle under ⋯", async () => {
        const ws = new Workspace({ hiddenTools: hiddenTools(["Measure"]) });
        ws.hydrate(entries(1), NO_URL);
        ws.toolMode = "browse";
        renderPalette(ws, 1000);
        expect(screen.queryByRole("button", { name: "Distance" })).toBeNull();
        await fireEvent.click(
            screen.getByRole("button", { name: "More tools" }),
        );
        expect(
            screen.queryByRole("button", { name: "ETDRS circle" }),
        ).toBeNull();
        expect(
            screen.getByRole("button", { name: "Brush" }),
        ).toBeInTheDocument();
    });
});
