<!--
@component
One line in Carbon's low-contrast notification look that wraps: the options bar's second row, and a refusal's note on a viewport.
-->
<script lang="ts">
    import InformationFilled from "carbon-icons-svelte/lib/InformationFilled.svelte";
    import WarningFilled from "carbon-icons-svelte/lib/WarningFilled.svelte";

    let { text, kind }: { text: string; kind: "warning" | "info" } = $props();
    const Icon = $derived(
        kind === "warning" ? WarningFilled : InformationFilled,
    );
</script>

<p
    class={[
        "flex min-h-8 items-start gap-2 border-l-3 px-4 py-1.75 text-body-compact-01 whitespace-normal text-text-primary",
        kind === "warning"
            ? "border-l-support-warning bg-notification-background-warning [&>svg]:text-support-warning"
            : "border-l-support-info bg-notification-background-info [&>svg]:text-support-info",
    ]}
>
    <Icon aria-hidden="true" class="mt-px shrink-0" />{text}
</p>
