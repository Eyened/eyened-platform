import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/svelte";
import { afterEach, expect, it } from "vitest";
import BlendAppearance from "./BlendAppearance.svelte";
import { BlendStyles } from "./blendStyles";
import { fakeImage } from "./testContexts";

afterEach(cleanup);

it("gives only the other image Render mode and W/L where asked, and keeps them in Flicker, which has no tint or opacity", async () => {
    const styles = new BlendStyles();
    const { rerender } = render(BlendAppearance, {
        styles,
        mode: "overlay",
        images: [
            {
                label: "This image",
                name: "CF · 2022-05-10",
                image: fakeImage("inst-1") as never,
                role: "this",
            },
            {
                label: "With",
                name: "IR · 2024-03-12",
                image: fakeImage("inst-2") as never,
                role: "other",
            },
        ],
    });
    expect(screen.queryByRole("slider", { name: "Window low" })).toBeNull();
    await rerender({ otherLevels: true });
    const own = within(screen.getByRole("group", { name: /^This image CF/ }));
    const other = within(
        screen.getByRole("group", {
            name: "With IR · 2024-03-12 · in every blend with this image",
        }),
    );
    expect(own.queryByRole("slider", { name: "Window low" })).toBeNull();
    expect(own.queryByText("Render mode")).toBeNull();
    expect(other.getByText("Render mode")).toBeInTheDocument();
    expect(other.getByRole("slider", { name: "Opacity" })).toBeInTheDocument();
    await rerender({ mode: "flicker" });
    expect(screen.queryByRole("slider", { name: "Opacity" })).toBeNull();
    expect(screen.queryByRole("slider", { name: "Tint" })).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    await fireEvent.keyDown(other.getByRole("slider", { name: "Window low" }), {
        key: "End",
    });
    expect(styles.get("inst-2", "other").windowLevel.min).toBeGreaterThan(0);
});
