<!--
@component
The Selected pane for a pointset: its save state, then its points per image.
-->
<script lang="ts">
    import { formAnnotations } from "$lib/data";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { authorName } from "$lib/viewer-window/panelSegmentation/segmentationUtils";
    import type { Workspace } from "$lib/workspace/workspace.svelte";
    import { getContext } from "svelte";
    import { eyeKey, imageLines, loadedEyeImages } from "../pointsets";
    import PaneHeader from "./PaneHeader.svelte";

    let {
        id,
        pointsetId,
        remove,
    }: { id: string; pointsetId: number; remove: () => void } = $props();
    const globalContext = getContext<GlobalContext>("globalContext");
    const workspace = getContext<Workspace>("workspace");
    const viewerContext = getContext<ViewerContext>("viewerContext");
    const { instance } = viewerContext.image;
    const win = viewerContext.viewerWindowContext;
    const eye = eyeKey(instance);
    // SelectedPane mounts this only while the pointset exists.
    const row = $derived(formAnnotations.get(pointsetId)!);
    const readOnly = $derived(!globalContext.canEdit(row));
    const loaded = $derived(loadedEyeImages(workspace.catalogue, win, eye));
    const lines = $derived(imageLines(row.form_data, instance.id, loaded));
    // A registration's saver exists once R is bound to it in a viewport on this page, or once it is created here.
    const saver = $derived(formAnnotationSavers.get(pointsetId));
</script>

<PaneHeader
    {id}
    name="Registration [{pointsetId}]"
    kind="Registration"
    owner={authorName(row, globalContext.user.id)}
    {readOnly}
    save={{
        state: saver?.state ?? "synced",
        retry: () => void saver?.flush(),
    }}
    {remove}
/>
<div class="min-h-0 flex-1 overflow-y-auto px-4 py-2">
    {#if lines}
        <p id="{id}-points" class="text-label-01 text-text-secondary">
            Points per image
        </p>
        <ul aria-labelledby="{id}-points">
            {#each lines as line, i (i)}
                <li class="flex gap-2 text-body-compact-01">
                    <span class="min-w-0 flex-1 wrap-anywhere">
                        <span class="block text-text-primary">{line.name}</span>
                        {#if line.device}
                            <span
                                class="block text-label-01 text-text-secondary"
                                >{line.device}</span
                            >
                        {/if}
                    </span>
                    <span
                        class="tabular-nums {line.gap
                            ? 'text-text-error'
                            : 'text-text-secondary'}">{line.points}</span
                    >
                </li>
            {/each}
        </ul>
    {:else}
        <p class="text-body-compact-01 text-text-secondary">No points yet</p>
    {/if}
</div>
