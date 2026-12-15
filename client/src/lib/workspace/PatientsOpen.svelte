<!--
@component
"N patients open": a status region, always mounted and empty with one patient, so a second patient is announced; not dismissible.
From xlg it reads "⚠ 2 patients open"; below, or when `compact`, "⚠ 2 pts", a 40 px high button whose tooltip, on hover and on focus, says it in full. Below md there is no room for "pts".
-->
<script lang="ts">
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import WarningAltFilled from "carbon-icons-svelte/lib/WarningAltFilled.svelte";
    import { MediaQuery } from "svelte/reactivity";

    let {
        count,
        compact = false,
        narrow = false,
    }: {
        count: number;
        /** "⚠ 2 pts" from xlg too. */
        compact?: boolean;
        /** Below md: only "⚠ 2". */
        narrow?: boolean;
    } = $props();

    const xlg = new MediaQuery("min-width: 82rem");
    const words = $derived(xlg.current && !compact);
    const text = $derived(count > 1 ? `${count} patients open` : "");
</script>

<span
    role="status"
    class={words
        ? "flex shrink-0 items-center gap-2 px-2 text-body-compact-01 whitespace-nowrap text-text-primary"
        : "sr-only"}
    >{#if text}{#if words}<WarningAltFilled
                aria-hidden="true"
                class="shrink-0 text-support-warning"
            />{/if}{text}{/if}</span
>
{#if text && !words}
    <!-- Outside the status region: it is the way to read the words without a screen reader (WCAG 1.4.13). -->
    <Tooltip.Provider delayDuration={100}>
        <Tooltip.Root>
            <Tooltip.Trigger
                aria-label={text}
                class="flex h-10 shrink-0 items-center gap-1 px-2 text-body-compact-01 text-text-primary hover:bg-background-hover"
            >
                <WarningAltFilled
                    aria-hidden="true"
                    class="text-support-warning"
                />{narrow ? count : `${count} pts`}
            </Tooltip.Trigger>
            <Tooltip.Content size="icon">{text}</Tooltip.Content>
        </Tooltip.Root>
    </Tooltip.Provider>
{/if}
