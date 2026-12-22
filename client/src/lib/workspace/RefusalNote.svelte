<!--
@component
A viewport's note about its last refusal, which fades after about 4 s. The parent places it.
-->
<script lang="ts">
    import { getContext } from "svelte";
    import BarMessage from "./tools/BarMessage.svelte";
    import type { NotePlace, Workspace } from "./workspace.svelte";

    let { at }: { at: NotePlace | null } = $props();

    const workspace = getContext<Workspace>("workspace");
    /** How long the note shows, its fade included. */
    const NOTE_MS = 4000;
    const note = $derived(at === null ? null : workspace.noteIn(at));
    $effect(() => {
        const place = at;
        const shown = note;
        if (place === null || !shown) return;
        const end = () => workspace.endNote(place, shown);
        const timer = setTimeout(end, NOTE_MS);
        // A note that went because its reason did never comes back.
        return () => {
            clearTimeout(timer);
            end();
        };
    });
</script>

{#key note}
    {#if note}
        <!-- Hidden from screen readers: the options bar announces the same text. -->
        <div
            data-slot="refusal-note"
            aria-hidden="true"
            class="note"
            style:animation-duration="{NOTE_MS}ms"
        >
            <BarMessage kind="warning" text={note.text} />
        </div>
    {/if}
{/key}

<style>
    .note {
        max-width: 100%;
        animation: refusal-fade linear forwards;
    }
    @keyframes refusal-fade {
        from,
        94% {
            opacity: 1;
        }
        to {
            opacity: 0;
        }
    }
</style>
