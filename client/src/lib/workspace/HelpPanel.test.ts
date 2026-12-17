import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import HelpPanel from "./HelpPanel.svelte";
import { workspaceContext, workspaceWith } from "./testUtils";

const expanded = () =>
    [
        "Cursor",
        "View",
        "Measure",
        "Make",
        "Magnifier and viewport",
        "Images, layout and panels",
        "Keyboard cursor",
    ].filter(
        (name) =>
            screen
                .queryByRole("button", { name })
                ?.getAttribute("aria-expanded") === "true",
    );

describe("HelpPanel", () => {
    it("opens on the armed tool's band; a search opens every match and counts them; clearing it brings the open sections back", async () => {
        const ws = workspaceWith(1);
        ws.arm("segment");
        render(HelpPanel, {
            props: { shown: true },
            context: workspaceContext(ws),
        });
        await waitFor(() => expect(expanded()).toEqual(["Make"]));

        const box = screen.getByRole("searchbox", { name: "Search keys" });
        await fireEvent.input(box, { target: { value: "space" } });
        expect(screen.getByText("5 results")).toBeInTheDocument();
        expect(expanded()).toEqual(["Make", "Keyboard cursor"]);

        await fireEvent.keyDown(box, { key: "Escape" });
        expect(expanded()).toEqual(["Make"]);
    });
});
