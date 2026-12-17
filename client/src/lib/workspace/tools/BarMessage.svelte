<!--
@component
One line in Carbon's low-contrast notification look that wraps: the options bar's second row, and a viewport's notes. Only the note of a failed stroke or a failed grid save has a Close button.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import Close from "carbon-icons-svelte/lib/Close.svelte";
    import InformationFilled from "carbon-icons-svelte/lib/InformationFilled.svelte";
    import WarningFilled from "carbon-icons-svelte/lib/WarningFilled.svelte";

    let {
        text,
        kind,
        onclose,
    }: {
        text: string;
        kind: "warning" | "info";
        /** Shows a Close button, the one part that takes the pointer over an image. */
        onclose?: () => void;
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
    ]}
>
    <Icon aria-hidden="true" class="mt-px shrink-0" />
    {text}
    {#if onclose}
        <span class="pointer-events-auto -my-0.75 ms-auto -me-2 flex shrink-0">
            <IconButton size="icon-xs" label="Close" onclick={onclose}
                ><Close /></IconButton
            >
        </span>
    {/if}
</div>
