<!--
@component
One end of W/L as a number on the view bar. Enter or leaving the field applies it, snapped to the nearest allowed number;
anything else puts the last one back.
-->
<script lang="ts">
    import { flushSync, getContext } from "svelte";
    import type { ViewerContext } from "./viewerContext.svelte";

    let {
        label,
        value,
        min,
        max,
        digits,
        onchange,
    }: {
        label: string;
        value: number;
        min: number;
        max: number;
        /** The length of the largest number; sets the width. */
        digits: number;
        onchange: (value: number) => void;
    } = $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    /** The text being typed; null while the field shows the current number. */
    let typed = $state<string | null>(null);

    function commit() {
        const text = typed?.trim() ?? "";
        typed = null;
        if (/^\d+$/.test(text))
            onchange(Math.max(min, Math.min(max, Number(text))));
    }

    function onkeydown(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
        if (e.key === "Enter") {
            const input = e.currentTarget;
            commit();
            flushSync(); // writing the new number drops a selection made before it
            input.select();
        } else if (e.key === "Escape") {
            typed = null;
            // In a popover, Esc closes it and focus goes back to its button.
            if (!e.currentTarget.closest("[role=dialog]"))
                viewerContext.canvas2D.parentElement?.focus();
        }
    }
</script>

<input
    type="text"
    inputmode="numeric"
    autocomplete="off"
    aria-label={label}
    value={typed ?? String(value)}
    oninput={(e) => (typed = e.currentTarget.value)}
    onfocus={(e) => e.currentTarget.select()}
    onclick={(e) => e.currentTarget.select()}
    onblur={commit}
    {onkeydown}
    style:width="calc({digits}ch + 0.625rem)"
    class="h-6 border-0 border-b border-border-strong-01 bg-field-01 px-1 text-end text-label-01 text-text-primary tabular-nums hover:bg-field-hover-01 in-dialog:border-border-strong-02 in-dialog:bg-field-02 in-dialog:hover:bg-field-hover-02"
/>
