<script lang="ts">
    import { Select as SelectPrimitive } from "bits-ui";
    import type { WithoutChild } from "$lib/utils.js";
    import Field from "./select-field.svelte";

    let {
        ref = $bindable(null),
        class: className,
        children,
        variant = "default",
        ...restProps
    }: WithoutChild<SelectPrimitive.TriggerProps> & {
        variant?: "default" | "inline";
    } = $props();
</script>

<SelectPrimitive.Trigger bind:ref {...restProps}>
    {#snippet child({ props })}
        <Field {...props} {variant} class={className} {children} />
    {/snippet}
</SelectPrimitive.Trigger>
