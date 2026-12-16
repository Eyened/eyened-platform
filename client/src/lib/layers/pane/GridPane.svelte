<!--
@component
The Selected pane for an ETDRS grid: fovea and disc edge as text.
-->
<script lang="ts">
    import { formAnnotations } from "$lib/data";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
    import type { Position2D } from "$lib/types";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { authorName } from "$lib/viewer-window/panelSegmentation/segmentationUtils";
    import { getContext } from "svelte";
    import type { FormAnnotationGET } from "../../../types/openapi_types";
    import { gridRowName } from "../gridLayers.svelte";
    import PaneFields from "./PaneFields.svelte";
    import PaneHeader, { type PaneHistory } from "./PaneHeader.svelte";

    let {
        id,
        gridId,
        grids,
        history,
        remove,
    }: {
        id: string;
        gridId: number;
        /** Every grid in its list, which tells two of one grader apart. */
        grids: FormAnnotationGET[];
        /** Undefined while the grid is read-only. */
        history: PaneHistory | undefined;
        remove: () => void;
    } = $props();
    const globalContext = getContext<GlobalContext>("globalContext");
    const { instance } = getContext<ViewerContext>("viewerContext").image;
    // SelectedPane mounts this only while the grid exists.
    const grid = $derived(formAnnotations.get(gridId)!);
    const owner = $derived(authorName(grid, globalContext.user.id));
    const name = $derived(gridRowName(grid, grids, globalContext.user.id));
    // A grid linked from another image is read-only here, also your own.
    const readOnly = $derived(
        grid.image_id != instance.id || !globalContext.canEdit(grid),
    );
    // A grid's saver exists once G is bound to it or the Cursor has moved it on this page.
    const saver = $derived(formAnnotationSavers.get(gridId));
    const data = $derived(
        (grid.form_data ?? {}) as Record<string, Position2D | undefined>,
    );
    const coords = (p: Position2D | undefined) =>
        p ? `${Math.round(p.x)}, ${Math.round(p.y)}` : "—";
    const rows = $derived<[string, string][]>([
        ["Fovea", coords(data.fovea)],
        ["Disc edge", coords(data.disc_edge)],
    ]);
</script>

<PaneHeader
    {id}
    name="ETDRS grid, {name}"
    kind="ETDRS grid"
    {owner}
    {readOnly}
    save={{
        state: saver?.state ?? "synced",
        retry: () => void saver?.flush(),
    }}
    {history}
    {remove}
/>
<div class="min-h-0 flex-1 overflow-y-auto py-2">
    <PaneFields {rows} />
</div>
