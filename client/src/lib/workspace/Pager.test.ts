import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { describe, expect, it } from "vitest";
import Pager from "./Pager.svelte";
import {
    expectNoAxeViolations,
    workspaceContext,
    workspaceWith,
} from "./testUtils";
import type { Workspace } from "./workspace.svelte";

const renderPager = (ws: Workspace) =>
    render(Pager, { context: workspaceContext(ws) });

describe("Pager", () => {
    it("turns the page from the button named with its shortcut", async () => {
        const ws = workspaceWith(6, { layout: "2x2" });
        renderPager(ws);
        await fireEvent.click(
            screen.getByRole("button", {
                name: "Next page (Shift + Page Down)",
            }),
        );
        expect(ws.page).toBe(2);
    });

    it("in the registration view turns no page and says why, and works again back in the grid", async () => {
        const ws = workspaceWith(12, { layout: "2x2" });
        ws.turnPage(2);
        ws.openRegistrationView(20, "img01", "img02");
        const { container } = renderPager(ws);
        const pages = screen.getByRole("combobox", { name: "Page of 3 pages" });
        const buttons = ["Previous page", "Next page"].map((name) =>
            screen.getByRole("button", { name }),
        );
        for (const control of [...buttons, pages]) {
            expect(control).toHaveAttribute("aria-disabled", "true");
            expect(control).toHaveAccessibleDescription(
                "Not available in the registration view",
            );
            control.focus();
            expect(control).toHaveFocus();
        }
        for (const button of buttons) await fireEvent.click(button);
        expect(ws.page).toBe(2);
        // A press doesn't open the list: its default is prevented.
        expect(await fireEvent.mouseDown(pages)).toBe(false);
        // The list holds only the page it is on, so no key changes it.
        expect(
            within(pages)
                .getAllByRole("option")
                .map((o) => o.textContent?.trim()),
        ).toEqual(["2"]);
        await expectNoAxeViolations(container);

        ws.closeRegistrationView();
        await tick();
        expect(within(pages).getAllByRole("option")).toHaveLength(3);
        expect(pages).toHaveValue("2");
        await fireEvent.click(
            screen.getByRole("button", { name: /^Next page/ }),
        );
        expect(ws.page).toBe(3);
    });
});
