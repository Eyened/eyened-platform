<script module lang="ts">
    export const COMMENTS_ID = "set-comments";
</script>

<!--
@component
The set's comments, saved 500 ms after typing stops and on blur.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { TextArea } from "$lib/components/ui/text-area/index.js";
    import type { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";

    let {
        label,
        saver,
        value = $bindable(),
        readonly = false,
    }: {
        label: string;
        saver: DebouncedSaver<string>;
        value: string;
        /** I may not change this set's comments: still focusable and read. */
        readonly?: boolean;
    } = $props();
</script>

<TextArea
    id={COMMENTS_ID}
    labelText={label}
    bind:value
    rows={6}
    {readonly}
    oninput={(e) => saver.edit(e.currentTarget.value)}
    onblur={() => void saver.flush()}
    invalidText={saver.state === "error" ? "Couldn't save" : undefined}
>
    {#snippet invalidAction()}
        <!-- Retry unmounts once the save works, so focus goes back to the field. -->
        <Button
            variant="ghost"
            size="sm"
            onclick={async () => {
                await saver.flush();
                document.getElementById(COMMENTS_ID)?.focus();
            }}>Retry</Button
        >
    {/snippet}
</TextArea>
