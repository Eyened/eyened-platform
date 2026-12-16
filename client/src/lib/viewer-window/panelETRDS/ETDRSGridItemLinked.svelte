<!--
@component
A grid on a registered image, read-only in Layers: Yours or the creator's name (selects it) with the image and grid IDs under it, "This task", and the eye.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import LayerRow from "$lib/layers/LayerRow.svelte";
    import { isThisTask } from "$lib/layers/gridLayers.svelte";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import type { TaskContext } from "$lib/tasks/TaskContext.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import { authorName } from "$lib/viewer-window/panelSegmentation/segmentationUtils";
    import { getContext } from "svelte";
    import type { FormAnnotationGET } from "../../../types/openapi_types";

    let {
        formAnnotation,
        name,
        shown,
        current,
        ontoggleshown,
        ontogglecurrent,
    }: {
        formAnnotation: FormAnnotationGET;
        /** The owner, with the grid's number when they have several here. */
        name: string;
        shown: boolean;
        current: boolean;
        ontoggleshown: () => void;
        ontogglecurrent: () => void;
    } = $props();

    const globalContext = getContext<GlobalContext>("globalContext");
    const taskContext = getContext<TaskContext | undefined>("taskContext");
    const author = $derived(authorName(formAnnotation, globalContext.user.id));
</script>

<LayerRow
    label="ETDRS grid, {author} [{formAnnotation.id}]"
    {name}
    nameLabel="ETDRS grid, {name}"
    tooltip="ETDRS grid, {author} [{formAnnotation.id}]"
    selected={current}
    visible={shown}
    onselect={ontogglecurrent}
>
    {#snippet tags()}
        {#if isThisTask(formAnnotation, taskContext?.subTask?.id)}
            <Tag>This task</Tag>
        {/if}
    {/snippet}
    {#snippet icons()}
        <IconButton
            size="icon-xs"
            label={shown ? "Hide" : "Show"}
            data-sticky="true"
            onclick={ontoggleshown}
        >
            {#if shown}<View />{:else}<ViewOff />{/if}
        </IconButton>
    {/snippet}
    <p
        class="ps-(--row-indent) pe-2 pb-1 text-helper-text-01 text-text-secondary"
    >
        [{formAnnotation.image_id}] [{formAnnotation.id}]
    </p>
</LayerRow>
