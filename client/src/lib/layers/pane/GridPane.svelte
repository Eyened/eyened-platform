<!--
@component
The Selected pane for an ETDRS grid: creator, fovea and disc edge as text, and "This task". Edit with arms Place ETDRS grid (G).
-->
<script lang="ts">
    import EditWith from "./EditWith.svelte";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import { formAnnotations } from "$lib/data";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
    import type { TaskContext } from "$lib/tasks/TaskContext.svelte";
    import type { Position2D } from "$lib/types";
    import { authorName } from "$lib/viewer-window/panelSegmentation/segmentationUtils";
    import { getContext, type Snippet } from "svelte";
    import { isThisTask } from "../gridLayers.svelte";
    import PaneFields from "./PaneFields.svelte";
    import PaneHeader from "./PaneHeader.svelte";
    import SyncStatus from "../SyncStatus.svelte";

    let {
        id,
        gridId,
        remove,
    }: { id: string; gridId: number; remove?: Snippet } = $props();
    const globalContext = getContext<GlobalContext>("globalContext");
    const taskContext = getContext<TaskContext | undefined>("taskContext");
    // SelectedPane mounts this only while the grid exists.
    const grid = $derived(formAnnotations.get(gridId)!);
    const author = $derived(authorName(grid, globalContext.user.id));
    // A grid's saver exists once G is bound to it in a viewport on this page.
    const saver = $derived(formAnnotationSavers.get(gridId));
    const data = $derived(
        (grid.form_data ?? {}) as Record<string, Position2D | undefined>,
    );
    const coords = (p: Position2D | undefined) =>
        p ? `${Math.round(p.x)}, ${Math.round(p.y)}` : "—";
    const rows = $derived<[string, string][]>([
        ["Creator", author],
        ["Fovea", coords(data.fovea)],
        ["Disc edge", coords(data.disc_edge)],
    ]);
</script>

<PaneHeader {id} name="ETDRS grid, {author}" type="ETDRS grid" {remove}>
    {#snippet status()}
        {#if isThisTask(grid, taskContext?.subTask?.id)}
            <Tag>This task</Tag>
        {/if}
        {#if saver}
            <SyncStatus
                sync={saver.state}
                onretry={() => void saver?.flush()}
            />
        {/if}
    {/snippet}
</PaneHeader>
<div class="min-h-0 flex-1 overflow-y-auto py-2">
    <PaneFields {rows} />
</div>
{#if remove}<EditWith tool="etdrs" />{/if}
