<script lang="ts">
    import { mergeProps, ToggleGroup as ToggleGroupPrimitive } from "bits-ui";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import { cn } from "$lib/utils.js";
    import type { Component } from "svelte";

    // Single-select toggle group (Carbon has none): one Tab stop on the selected option, arrow keys inside.
    // No item is selected when `value` matches none; pressing the selected item keeps it selected.
    // An option with an icon shows only that, with its label, its key and, when it is off, the reason in an icon tooltip.
    // In a narrow column a label with a tooltip truncates; one without keeps its full text.
    let {
        value,
        onchange,
        items,
        label,
        describedby,
        equalWidth = false,
        class: className,
    }: {
        value: string;
        onchange: (value: string) => void;
        items: {
            value: string;
            /** What the option shows when it has no icon. */
            text?: string;
            label: string;
            tooltip?: string;
            icon?: Component;
            /** The key that picks an option with an icon. */
            shortcut?: string;
            /** Why an option with an icon can't be picked now; it stays focusable, so its tooltip can say so. */
            off?: string;
        }[];
        label: string;
        /** The id of the element that describes the group. */
        describedby?: string;
        /** Every option as wide as the widest, as Carbon's content switcher. */
        equalWidth?: boolean;
        class?: string;
    } = $props();
    const uid = $props.id();

    // bits-ui moves its Tab stop only on click or arrow, so a value set in code would leave it behind.
    // Inside the group the focused option holds the stop, so Tab leaves the group from any option.
    let focused = $state<string | null>(null);
    const tabStop = $derived(
        focused ??
            (items.some((item) => item.value === value)
                ? value
                : items[0]?.value),
    );
</script>

<ToggleGroupPrimitive.Root
    type="single"
    bind:value={
        () => value,
        (next) => {
            const item = items.find(({ value }) => value === next);
            if (item && !item.off) onchange(next);
        }
    }
    aria-label={label}
    aria-describedby={describedby}
    onfocusout={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            focused = null;
    }}
    class={cn(
        "flex border border-border-strong-01 in-dialog:border-border-strong-02 in-layer-02:border-border-strong-03",
        equalWidth && "grid auto-cols-fr grid-flow-col",
        className,
    )}
>
    {#each items as item (item.value)}
        <ToggleGroupPrimitive.Item
            value={item.value}
            aria-label={item.label}
            class="{item.tooltip || item.icon
                ? ''
                : 'shrink-0'} flex h-6 min-w-6 cursor-pointer items-center justify-center px-1 text-label-01 text-text-secondary hover:bg-content-switcher-background-hover hover:text-text-primary aria-disabled:cursor-not-allowed aria-disabled:text-text-disabled aria-disabled:hover:bg-transparent aria-disabled:hover:text-text-disabled data-[state=on]:bg-content-switcher-selected data-[state=on]:text-text-primary data-[state=on]:shadow-content-switcher-selected"
        >
            {#snippet child({ props })}
                {#if item.tooltip || item.icon}
                    <!-- A short label carries its full name as a tooltip, on hover and on focus. -->
                    <Tooltip.Provider delayDuration={100}>
                        <Tooltip.Root>
                            <Tooltip.Trigger>
                                {#snippet child({ props: tip })}
                                    <button
                                        {...mergeProps(tip, props, {
                                            onfocus: () =>
                                                (focused = item.value),
                                        })}
                                        tabindex={item.value === tabStop
                                            ? 0
                                            : -1}
                                        aria-keyshortcuts={item.shortcut}
                                        aria-disabled={item.off
                                            ? true
                                            : undefined}
                                        aria-describedby={item.off
                                            ? `${uid}-${item.value}-off`
                                            : (tip["aria-describedby"] as
                                                  | string
                                                  | undefined)}
                                    >
                                        {#if item.icon}
                                            <item.icon />
                                        {:else}
                                            <span class="min-w-0 truncate"
                                                >{item.text}</span
                                            >
                                        {/if}
                                    </button>
                                {/snippet}
                            </Tooltip.Trigger>
                            {#if item.icon}
                                <Tooltip.Content size="icon"
                                    >{item.label}{#if item.shortcut}<kbd
                                            class="ms-4 font-sans"
                                            >{item.shortcut}</kbd
                                        >{/if}{#if item.off}<span
                                            class="block pb-1 text-helper-text-01"
                                            >{item.off}</span
                                        >{/if}</Tooltip.Content
                                >
                            {:else}
                                <Tooltip.Content>{item.tooltip}</Tooltip.Content
                                >
                            {/if}
                        </Tooltip.Root>
                    </Tooltip.Provider>
                    <!-- The reason on focus, before the tooltip opens; hidden elements still describe. -->
                    {#if item.off}<span id="{uid}-{item.value}-off" hidden
                            >{item.off}</span
                        >{/if}
                {:else}
                    <button
                        {...props}
                        tabindex={item.value === tabStop ? 0 : -1}
                        onfocus={() => (focused = item.value)}
                    >
                        <span class="min-w-0 truncate">{item.text}</span>
                    </button>
                {/if}
            {/snippet}
        </ToggleGroupPrimitive.Item>
    {/each}
</ToggleGroupPrimitive.Root>
