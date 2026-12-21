import type { Workspace } from "$lib/workspace/workspace.svelte";
import type { LayerSelection } from "./layerSelection.svelte";
import type { ViewportBlend } from "./viewportBlend.svelte";

/** Ends a viewport's blend and its selection; row 2 says how to start it again. Its ticks, tile size and looks stay until the image changes. */
export function removeBlend(
    blend: ViewportBlend,
    selection: LayerSelection,
    workspace: Pick<Workspace, "notice">,
): void {
    if (blend.active) {
        const what =
            blend.mode === "series"
                ? "Series"
                : `Blend with ${blend.shortNameOf(blend.other!)}`;
        workspace.notice = `${what} removed · Blend on the rail starts it again`;
    }
    // Dropped here, or the next blend would start selected.
    if (selection.value?.kind === "blend") selection.select(null);
    blend.setMode("off");
}
