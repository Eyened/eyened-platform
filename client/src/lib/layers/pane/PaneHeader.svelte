<!--
@component
The Selected pane's fixed header, the same for every kind of item, in the selected row's look: an optional colour chip and the name; the kind, the owner and the save state; then one row of icon actions, always Duplicate, the kind's own, and Delete at the far end, or Remove for what isn't saved and can be made again.
A kind passes only what it has. A read-only item says so and loses its save state and Delete here; the pane leaves out its other edits.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import type { SaveState } from "$lib/saving/saveTracker.svelte";
    import Subtract from "carbon-icons-svelte/lib/Subtract.svelte";
    import TrashCan from "carbon-icons-svelte/lib/TrashCan.svelte";
    import type { Snippet } from "svelte";
    import SyncStatus from "../SyncStatus.svelte";

    let {
        id,
        name,
        kind,
        owner,
        readOnly = false,
        swatch,
        save,
        duplicate,
        own,
        remove,
        takeOff,
    }: {
        /** The heading's id; the pane region is labelled by it. */
        id: string;
        name: string;
        kind: string;
        /** "Yours", "AI" or the grader's name. */
        owner?: string;
        readOnly?: boolean;
        /** A one-class segmentation's colour, drawn as a static chip as on its row. */
        swatch?: string;
        /** Left out for what is never saved. */
        save?: { state: SaveState; retry: () => void };
        duplicate?: Snippet;
        /** The kind's own actions, e.g. Import. */
        own?: Snippet;
        remove?: () => void;
        /** Remove, for a blend: nothing is deleted, so it isn't red. */
        takeOff?: () => void;
    } = $props();

    const kindLine = $derived(
        [kind, owner, readOnly && "read only"].filter(Boolean).join(" · "),
    );
    const ondelete = $derived(readOnly ? undefined : remove);
</script>

<!-- The selected row's look one layer up, on the pane's layer-02, with its 3 px bar; ps-3.25 keeps the text at 16 px. -->
<div
    class="flex-none border-s-3 border-b border-s-border-interactive border-b-border-subtle-01 bg-layer-selected-02 ps-3.25 pe-4 pt-2 pb-1"
>
    <h3
        {id}
        tabindex="-1"
        class="-mx-1 flex items-center gap-2 px-1 text-heading-compact-01 wrap-anywhere text-text-primary"
    >
        {#if swatch}
            <span
                class="size-3 shrink-0 rounded-full border border-border-inverse"
                style:background-color={swatch}
                aria-hidden="true"
            ></span>
        {/if}
        <span class="min-w-0">{name}</span>
    </h3>
    <div
        class="flex flex-wrap items-center gap-x-2 text-helper-text-01 text-text-secondary"
    >
        <span class="min-w-0 wrap-anywhere">{kindLine}</span>
        {#if save && !readOnly}
            <div role="status">
                <SyncStatus sync={save.state} onretry={save.retry} />
            </div>
        {/if}
    </div>
    {#if duplicate || own || ondelete || takeOff}
        <div class="-ms-2 flex items-center" role="group" aria-label="Actions">
            {@render duplicate?.()}
            {@render own?.()}
            {#if ondelete}
                <div class="ms-auto">
                    <IconButton
                        variant="danger"
                        size="icon-xs"
                        label="Delete"
                        onclick={ondelete}><TrashCan /></IconButton
                    >
                </div>
            {:else if takeOff}
                <div class="ms-auto">
                    <IconButton size="icon-xs" label="Remove" onclick={takeOff}
                        ><Subtract /></IconButton
                    >
                </div>
            {/if}
        </div>
    {/if}
</div>
