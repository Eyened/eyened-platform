<!--
@component
Marks a row whose save failed, until it saves. Retry sits in the Selected pane, or in the form.
-->
<script lang="ts">
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import ErrorFilled from "carbon-icons-svelte/lib/ErrorFilled.svelte";
</script>

<Tooltip.Provider delayDuration={100}>
    <Tooltip.Root>
        <Tooltip.Trigger>
            {#snippet child({ props })}
                <span
                    {...props}
                    tabindex="-1"
                    role="img"
                    aria-label="Couldn't save"
                    class="flex shrink-0"
                    ><ErrorFilled
                        aria-hidden="true"
                        class="text-status-red"
                    /></span
                >
            {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content size="icon">Couldn't save</Tooltip.Content>
    </Tooltip.Root>
</Tooltip.Provider>
