<!--
@component
The Magnifier's view of one source viewport: its own viewer on what that viewport shows, centred on the pointer.
Mount it keyed on the source viewport, with that viewport's view; each mount adds its overlays and removes them on destroy.
-->
<script lang="ts">
    import {
        MagnifierCopy,
        MagnifierMark,
    } from "$lib/viewer/overlays/magnifierOverlays";
    import type { Overlay } from "$lib/viewer/viewer-utils";
    import Viewer from "$lib/viewer/Viewer.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { getContext, onDestroy, setContext, untrack } from "svelte";
    import type { MagnifierSource } from "./magnifier";
    import { sizeKey } from "./paint";
    import type { Workspace } from "./workspace.svelte";

    let {
        source,
        view: given,
    }: { source: MagnifierSource; view: ViewerContext } = $props();

    const workspace = getContext<Workspace>("workspace");
    // Keyed on the source viewport, so it never changes while mounted.
    const from = untrack(() => source.viewerContext);
    const view = untrack(() => given);
    // The pointer is over the source, so the shared crosshair stays out of the panel; the mark shows the centre.
    view.active = true;
    setContext("viewerContext", view);
    // The source's renderer draws here too, so this shows its blend. Looked up at each paint, because a blend swaps it.
    view.imageRenderer = {
        renderImage: (v, target) => from.imageRenderer.renderImage(v, target),
    };

    // Hiding the source's overlays hides these; the copied image stays.
    const unlessHidden = (overlay: Overlay): Overlay => ({
        repaint: (v, target) => {
            if (!from.hideOverlays) overlay.repaint(v, target);
        },
    });
    onDestroy(
        view.addOverlay(unlessHidden(untrack(() => source.mainViewerContext))),
    );
    onDestroy(
        view.addOverlay(
            unlessHidden(
                new MagnifierMark(() =>
                    workspace.armedTool === "segment" &&
                    workspace.method !== "polygon"
                        ? {
                              radius: workspace.paint[
                                  sizeKey(source.viewerContext.image)
                              ],
                              dashed: workspace.remove,
                          }
                        : null,
                ),
            ),
        ),
    );
    // After the source's repaint, which draws the segmentation masks into the shared WebGL canvas, so the copy includes them.
    onDestroy(view.addOverlay(new MagnifierCopy()));

    $effect(() => {
        view.index = from.index;
        view.renderMode = from.renderMode;
        view.angioShown = from.angioDisplayMode !== "structural";
        view.angioMode = from.angioMode;
        view.windowLevel = { ...from.windowLevel };
        view.stretch = from.stretch;
        view.focusFrom(from, source.x, source.y, workspace.magnifier.zoom);
    });
</script>

<Viewer tabbable={false} />
