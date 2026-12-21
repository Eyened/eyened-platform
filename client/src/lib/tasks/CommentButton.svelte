<!--
@component
The set's comments behind a button: in the header before the set's move and, below md, in Grading's footer. A dot shows when there is a comment.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import CommentsField from "$lib/forms/CommentsField.svelte";
    import type { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";
    import BarPopover from "$lib/workspace/tools/BarPopover.svelte";
    import Chat from "carbon-icons-svelte/lib/Chat.svelte";
    import { MediaQuery } from "svelte/reactivity";

    let {
        setNumber,
        saver,
        text = $bindable(),
        open = $bindable(),
        readonly,
    }: {
        setNumber: number;
        saver: DebouncedSaver<string>;
        /** What was typed last, saved or not. */
        text: string;
        open: boolean;
        readonly: boolean;
    } = $props();

    // Below xlg (82rem) the button is its icon, as Task overview.
    const xlg = new MediaQuery("min-width: 82rem");
    const title = $derived(`Comments on set ${setNumber}`);
    const filled = $derived(text.trim() !== "");
    const name = $derived(filled ? "Comment, has a comment" : "Comment");

    // Crossing md swaps the header's button for the footer's, which starts closed.
    $effect(() => () => {
        open = false;
    });
</script>

{#snippet icon()}
    <span class="relative inline-flex">
        <Chat aria-hidden="true" />
        {#if filled}
            <span
                class="absolute -end-1 -top-1 size-2 rounded-full bg-support-info"
            ></span>
        {/if}
    </span>
{/snippet}

<BarPopover label={title} bind:open align="end" moveFocus class="w-80">
    {#snippet trigger(props)}
        {#if xlg.current}
            <Button
                {...props}
                variant="ghost"
                size="sm"
                aria-label={name}
                data-comment-button
            >
                {@render icon()}
                Comment
            </Button>
        {:else}
            <IconButton
                {...props}
                label={name}
                tooltip="Comment"
                data-comment-button
            >
                {@render icon()}
            </IconButton>
        {/if}
    {/snippet}
    <div data-slot="comment-box">
        <CommentsField label={title} {saver} bind:value={text} {readonly} />
    </div>
</BarPopover>
