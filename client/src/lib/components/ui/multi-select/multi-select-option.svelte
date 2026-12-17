<script lang="ts">
    import { cn } from "$lib/utils.js";
    import { Select as SelectPrimitive } from "bits-ui";

    // An option with a checkbox, 40 px by default, for any bits-ui list whose type is "multiple".
    let {
        value,
        label,
        class: className,
    }: { value: string; label: string; class?: string } = $props();
</script>

<SelectPrimitive.Item
    {value}
    {label}
    data-slot="select-item"
    class={cn(
        "group/item relative h-10 cursor-pointer text-body-compact-01 text-text-secondary select-none hover:bg-layer-hover-01 hover:text-text-primary data-highlighted:text-text-primary data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-focus data-selected:bg-layer-selected-01 data-selected:text-text-primary data-selected:hover:bg-layer-selected-hover-01",
        className,
    )}
>
    {#snippet children({ selected })}
        <span
            class="mx-4 flex h-full items-center gap-2 border-t border-border-subtle-01 group-first/item:border-transparent group-hover/item:border-transparent group-data-highlighted/item:border-transparent group-data-selected/item:border-transparent after-active-item:border-transparent"
        >
            <!-- Drawn like ui/checkbox; the option itself carries aria-selected. -->
            <span
                aria-hidden="true"
                class={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-checkbox border border-icon-primary text-icon-inverse",
                    selected && "bg-icon-primary",
                )}
            >
                {#if selected}
                    <svg
                        viewBox="0 0 14 14"
                        class="size-full"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.5"><path d="M3 7l3 3 5-6" /></svg
                    >
                {/if}
            </span>
            <span class="truncate">{label}</span>
        </span>
    {/snippet}
</SelectPrimitive.Item>
