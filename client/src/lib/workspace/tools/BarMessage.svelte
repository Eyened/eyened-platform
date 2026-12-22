<!--
@component
One line in Carbon's low-contrast notification look that wraps: the options bar's second row, and a viewport's notes. Only a note that stays has a Close button (a failed stroke, grid save or pair save, or a blend that can't draw), and only a pair's has Retry.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import Close from "carbon-icons-svelte/lib/Close.svelte";
    import InformationFilled from "carbon-icons-svelte/lib/InformationFilled.svelte";
    import WarningFilled from "carbon-icons-svelte/lib/WarningFilled.svelte";

    let {
        text,
        kind,
        onclose,
        onretry,
        class: className,
    }: {
        text: string;
        kind: "warning" | "info";
        /** Shows a Close button, the one part that takes the pointer over an image. */
        onclose?: () => void;
        /** Shows a Retry button before Close. */
        onretry?: () => void;
        class?: string;
    } = $props();
    const Icon = $derived(
        kind === "warning" ? WarningFilled : InformationFilled,
    );
</script>

<div
    class={[
        "flex min-h-8 items-start gap-2 border-l-3 px-4 py-1.75 text-body-compact-01 whitespace-normal text-text-primary",
        kind === "warning"
            ? "border-l-support-warning bg-notification-background-warning [&>svg]:text-support-warning"
            : "border-l-support-info bg-notification-background-info [&>svg]:text-support-info",
        className,
    ]}
>
    <Icon aria-hidden="true" class="mt-px shrink-0" />
    {text}
    {#if onclose}
        <span
            class="pointer-events-auto -my-0.75 ms-auto -me-2 flex shrink-0 items-center"
        >
            {#if onretry}
                <Button
                    variant="ghost"
                    size="xs"
                    data-note-retry
                    onclick={onretry}>Retry</Button
                >
            {/if}
            <IconButton size="icon-xs" label="Close" onclick={onclose}
                ><Close /></IconButton
            >
        </span>
    {/if}
</div>
