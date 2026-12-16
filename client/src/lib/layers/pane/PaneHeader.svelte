<!--
@component
The Selected pane's fixed header, the same for every kind of item, in the selected row's look: an optional colour chip and the name; the kind, the owner and the save state; then one row of icon actions, always Undo, Redo, Duplicate, the kind's own, and Delete at the far end.
A kind passes only what it has. A read-only item says so and loses its save state, Undo, Redo and Delete here; the pane leaves out its other edits.
-->
<script lang="ts" module>
    /** One item's undo history, as the pane's Undo and Redo show it. */
    export interface PaneHistory {
        canUndo: boolean;
        canRedo: boolean;
        undo: () => void;
        redo: () => void;
        /** What the history covers when it isn't the whole item, e.g. "B-scan 3". */
        scope?: string;
    }
</script>

<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import type { SaveState } from "$lib/saving/saveTracker.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import Redo from "carbon-icons-svelte/lib/Redo.svelte";
    import TrashCan from "carbon-icons-svelte/lib/TrashCan.svelte";
    import Undo from "carbon-icons-svelte/lib/Undo.svelte";
    import { getContext, type Snippet } from "svelte";
    import SyncStatus from "../SyncStatus.svelte";

    let {
        id,
        name,
        kind,
        owner,
        readOnly = false,
        swatch,
        save,
        history,
        duplicate,
        own,
        remove,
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
        history?: PaneHistory;
        duplicate?: Snippet;
        /** The kind's own actions, e.g. Import. */
        own?: Snippet;
        remove?: () => void;
    } = $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    const kindLine = $derived(
        [kind, owner, readOnly && "read only"].filter(Boolean).join(" · "),
    );
    const edits = $derived(readOnly ? undefined : history);
    const ondelete = $derived(readOnly ? undefined : remove);
    const on = $derived(history?.scope ? ` on ${history.scope}` : "");

    // After a mouse click the keys go back to the image; keyboard users stay on the button.
    function step(can: boolean, act: () => void) {
        if (!can) return;
        act();
        viewerContext.returnFocus();
    }
</script>

<!-- The selected row's look one layer up, on the pane's layer-02, with its 3 px bar; ps-3.25 keeps the text at 16 px. -->
<div
    class="flex-none border-s-3 border-b border-s-border-interactive border-b-border-subtle-01 bg-layer-selected-02 ps-3.25 pe-4 pt-2 pb-1"
>
    <h3
        {id}
        class="flex items-center gap-2 text-heading-compact-01 wrap-anywhere text-text-primary"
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
    {#if edits || duplicate || own || ondelete}
        <div class="-ms-2 flex items-center" role="group" aria-label="Actions">
            {#if edits}
                <!-- aria-disabled, not disabled, so focus stays on the button when the history runs out. -->
                <IconButton
                    size="icon-xs"
                    label="Undo{on}"
                    shortcut="⌘Z / Ctrl+Z"
                    aria-keyshortcuts="Control+Z Meta+Z"
                    aria-disabled={!edits.canUndo}
                    onclick={() => step(edits.canUndo, edits.undo)}
                    ><Undo /></IconButton
                >
                <IconButton
                    size="icon-xs"
                    label="Redo{on}"
                    shortcut="⇧⌘Z / Ctrl+Y"
                    aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z"
                    aria-disabled={!edits.canRedo}
                    onclick={() => step(edits.canRedo, edits.redo)}
                    ><Redo /></IconButton
                >
                {#if duplicate || own}
                    <span
                        aria-hidden="true"
                        class="mx-1 h-4 w-px shrink-0 bg-border-subtle-01"
                    ></span>
                {/if}
            {/if}
            {@render duplicate?.()}
            {@render own?.()}
            {#if ondelete}
                <div class="ms-auto">
                    <IconButton size="icon-xs" label="Delete" onclick={ondelete}
                        ><TrashCan /></IconButton
                    >
                </div>
            {/if}
        </div>
    {/if}
</div>
