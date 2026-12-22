<!--
@component
A number field that applies a positive, in-range value on Enter, blur or a step, and otherwise puts the last value back. Esc puts back what isn't applied and leaves the field; in a popover it closes the popover.
-->
<script lang="ts">
    import { flushSync } from "svelte";
    import { NumberInput } from "$lib/components/ui/number-input/index.js";

    let {
        labelText,
        hideLabel = false,
        size = "md",
        value,
        step,
        min,
        max,
        title,
        oncommit,
        onleave,
    }: {
        labelText: string;
        hideLabel?: boolean;
        size?: "sm" | "md";
        value: number;
        step: number;
        min?: number;
        max?: number;
        /** The tooltip; screen readers read it as the field's description. */
        title?: string;
        oncommit: (value: number) => void;
        /** Esc outside a popover: moves the focus on. */
        onleave?: () => void;
    } = $props();

    function commit(input: HTMLInputElement) {
        const next = Number(input.value);
        const valid =
            input.value.trim() !== "" &&
            Number.isFinite(next) &&
            next > 0 &&
            (min === undefined || next >= min) &&
            (max === undefined || next <= max);
        if (valid) oncommit(next);
        else input.value = String(value);
    }

    function onkeydown(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
        const input = e.currentTarget;
        if (e.key === "Enter") {
            commit(input);
            flushSync(); // writing the new number drops a selection made before it
            input.select();
        } else if (e.key === "Escape") {
            // In a popover, Esc closes it and focus goes back to its button.
            const inPopover = input.closest("[role=dialog]");
            // Handled, so an edit put back doesn't also close the panel over the images.
            if (!inPopover && input.value !== String(value)) e.preventDefault();
            input.value = String(value);
            if (!inPopover) onleave?.();
        }
    }
</script>

<NumberInput
    {labelText}
    {hideLabel}
    {size}
    value={String(value)}
    step={String(step)}
    min={min === undefined ? undefined : String(min)}
    max={max === undefined ? undefined : String(max)}
    onchange={(e) => commit(e.currentTarget)}
    {title}
    onfocus={(e) => e.currentTarget.select()}
    onclick={(e) => e.currentTarget.select()}
    {onkeydown}
/>
