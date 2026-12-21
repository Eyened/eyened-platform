<!--
@component
Marks the row of a blend that can't draw; its tooltip and name say why.
-->
<script lang="ts">
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import WarningAltFilled from "carbon-icons-svelte/lib/WarningAltFilled.svelte";

    let { cause }: { cause: string } = $props();
</script>

<Tooltip.Provider delayDuration={100}>
    <Tooltip.Root>
        <Tooltip.Trigger>
            {#snippet child({ props })}
                <span
                    {...props}
                    tabindex="-1"
                    role="img"
                    aria-label={cause}
                    class="flex shrink-0"
                    ><WarningAltFilled
                        aria-hidden="true"
                        class="text-support-warning"
                    /></span
                >
            {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>{cause}</Tooltip.Content>
    </Tooltip.Root>
</Tooltip.Provider>
