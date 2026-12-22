<!--
@component
A non-modal popover that opens from a button in the options bar (More, Keys, Scale) or a pane (Appearance). It sits beside its button in the page, so Tab goes from the button through its controls and on. Esc closes it and returns focus to the button; focus moving on closes it too.
-->
<script lang="ts">
    import * as Popover from "$lib/components/ui/popover/index.js";
    import { cn } from "$lib/utils.js";
    import type { Snippet } from "svelte";

    let {
        label,
        open = $bindable(false),
        align = "start",
        side = "bottom",
        moveFocus = false,
        class: className,
        trigger,
        children,
    }: {
        /** The popover's accessible name. */
        label: string;
        open?: boolean;
        align?: "start" | "end";
        side?: "bottom" | "left";
        /** Opening moves focus to the first control; otherwise it stays on the button. */
        moveFocus?: boolean;
        class?: string;
        /** The button; spread `props` on it. */
        trigger: Snippet<[props: Record<string, unknown>]>;
        children: Snippet;
    } = $props();

    let root: HTMLElement | undefined = $state();
    let movedOn = false;

    function onfocusout(e: FocusEvent) {
        const to = e.relatedTarget as Node | null;
        if (!open || !to || root?.contains(to)) return;
        movedOn = true;
        open = false;
    }

    /** Focus goes back to the button, unless it has moved on to something else. */
    function onCloseAutoFocus(e: Event) {
        const at = document.activeElement;
        if (movedOn || (at !== document.body && !root?.contains(at)))
            e.preventDefault();
        movedOn = false;
    }
</script>

<span bind:this={root} class="contents" {onfocusout}>
    <Popover.Root bind:open>
        <Popover.Trigger>
            {#snippet child({ props })}
                {@render trigger(props)}
            {/snippet}
        </Popover.Trigger>
        <Popover.Content
            role="dialog"
            aria-label={label}
            {align}
            {side}
            trapFocus={false}
            portalProps={{ disabled: true }}
            class={cn("whitespace-normal", className)}
            onOpenAutoFocus={(e) => {
                if (!moveFocus) e.preventDefault();
            }}
            {onCloseAutoFocus}
        >
            {@render children()}
        </Popover.Content>
    </Popover.Root>
</span>
