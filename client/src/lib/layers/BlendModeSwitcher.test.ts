import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import BlendModeSwitcher from "./BlendModeSwitcher.svelte";

afterEach(cleanup);

it("offers Series after the two-image modes only where asked, and a click picks it", async () => {
    const onchange = vi.fn();
    const { rerender } = render(BlendModeSwitcher, {
        mode: "overlay",
        onchange,
    });
    expect(screen.queryByRole("radio", { name: "Series" })).toBeNull();
    await rerender({ series: true });
    expect(
        screen.getAllByRole("radio").map((r) => r.getAttribute("aria-label")),
    ).toEqual(["Overlay", "Checker", "Flicker", "Series"]);
    await fireEvent.click(screen.getByRole("radio", { name: "Series" }));
    expect(onchange).toHaveBeenCalledWith("series");
});
