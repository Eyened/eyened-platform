<script lang="ts">
    import { cn } from "$lib/utils.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import * as NativeSelect from "$lib/components/ui/native-select/index.js";
    import CaretLeft from "carbon-icons-svelte/lib/CaretLeft.svelte";
    import CaretRight from "carbon-icons-svelte/lib/CaretRight.svelte";
    import { tick } from "svelte";

    // Carbon Pagination, size lg, directly below a data table (so no top border). Outside a table, pass a top border (class="border-t border-border-subtle-01 in-dialog:border-border-subtle-02"), as Carbon draws one. Prop names from
    // carbon-components-svelte; strings and focus moves from @carbon/react 1.118.0 Pagination;
    // values from @carbon/styles 1.117.0 pagination/_pagination.scss. size="sm" is Carbon's 32 px pagination.
    const uid = $props.id();
    let {
        page,
        pageSize,
        pageSizes,
        totalItems,
        onchange,
        class: className,
        size = "lg",
        rangeText,
        backwardHint,
        forwardHint,
        off = null,
    }: {
        page: number;
        pageSize: number;
        /** Omit for a fixed page size: no page-size select. */
        pageSizes?: number[];
        totalItems: number;
        onchange: (detail: { page: number; pageSize: number }) => void;
        class?: string;
        size?: "lg" | "sm";
        /** Replaces "{first}–{last} of {total} items". */
        rangeText?: string;
        /** Added to an enabled button's label and tooltip, e.g. its shortcut. */
        backwardHint?: string;
        forwardHint?: string;
        /** Why no page can be turned now: the buttons and the page list stay focusable and say it. */
        off?: string | null;
    } = $props();

    let root = $state<HTMLElement | null>(null);

    const totalPages = $derived(Math.max(1, Math.ceil(totalItems / pageSize)));
    const pagesText = $derived(
        `${totalPages} ${totalPages === 1 ? "page" : "pages"}`,
    );
    const first = $derived(Math.min((page - 1) * pageSize + 1, totalItems));
    const last = $derived(Math.min(page * pageSize, totalItems));
    const atStart = $derived(page <= 1);
    const atEnd = $derived(page >= totalPages);

    // The end buttons stay focusable (aria-disabled); as in Carbon React, reaching an end
    // moves focus to the other button.
    async function step(delta: -1 | 1) {
        if (off || (delta < 0 ? atStart : atEnd)) return;
        const next = page + delta;
        onchange({ page: next, pageSize });
        const target =
            next === totalPages ? "backward" : next === 1 ? "forward" : null;
        if (target) {
            await tick();
            root?.querySelector<HTMLElement>(
                `[data-pagination="${target}"]`,
            )?.focus();
        }
    }

    const label = (base: string, hint: string | undefined, atLimit: boolean) =>
        hint && !off && !atLimit ? `${base} (${hint})` : base;
    const height = $derived(size === "sm" ? "h-8" : "h-12");
    const select = $derived(
        cn(
            height,
            "border-0 bg-transparent pe-9 hover:bg-layer-hover-01 in-dialog:hover:bg-layer-hover-02",
            "aria-disabled:cursor-not-allowed aria-disabled:text-text-disabled aria-disabled:hover:bg-transparent",
        ),
    );
    const button = $derived(
        cn(
            size === "sm" ? "size-8" : "size-12",
            "border-s-border-subtle-01 hover:bg-layer-hover-01 in-dialog:border-s-border-subtle-02 in-dialog:hover:bg-layer-hover-02",
        ),
    );
</script>

<div
    bind:this={root}
    class={cn(
        "@container flex items-center justify-between bg-layer-01 text-body-compact-01 in-dialog:bg-layer-02",
        height,
        className,
    )}
>
    <div class="flex h-full items-center ps-4">
        {#if pageSizes?.length}
            <label
                for="{uid}-size"
                class="whitespace-nowrap text-text-primary @max-[42rem]:hidden"
            >
                Items per page:
            </label>
            <div
                class="h-full border-e border-border-subtle-01 @max-[42rem]:hidden in-dialog:border-border-subtle-02"
            >
                <NativeSelect.Root
                    id="{uid}-size"
                    class={select}
                    value={String(pageSize)}
                    onchange={(e) =>
                        onchange({
                            page: 1,
                            pageSize: Number(e.currentTarget.value),
                        })}
                >
                    {#each pageSizes as count (count)}
                        <NativeSelect.Option value={String(count)}>
                            {count}
                        </NativeSelect.Option>
                    {/each}
                </NativeSelect.Root>
            </div>
        {/if}
        <span
            class={cn(
                "whitespace-nowrap text-text-secondary @max-[42rem]:ms-0",
                pageSizes?.length && "ms-4",
            )}
        >
            {rangeText ?? `${first}–${last} of ${totalItems} items`}
        </span>
    </div>
    <div
        class="flex h-full items-center border-s border-border-subtle-01 @max-[42rem]:border-s-0 in-dialog:border-border-subtle-02"
    >
        <label for="{uid}-page" class="sr-only">Page of {pagesText}</label>
        <div class="h-full @max-[42rem]:hidden">
            <Tooltip.Provider delayDuration={100}>
                <Tooltip.Root disabled={!off}>
                    <Tooltip.Trigger id="{uid}-page">
                        {#snippet child({ props })}
                            <!-- Off, a press doesn't open it, and it holds only the page it is on, so no key changes it. -->
                            <NativeSelect.Root
                                {...props}
                                class={select}
                                aria-disabled={off ? true : undefined}
                                onmousedown={(e) => off && e.preventDefault()}
                                aria-describedby={off
                                    ? `${uid}-off`
                                    : undefined}
                                value={String(page)}
                                onchange={(e) =>
                                    onchange({
                                        page: Number(e.currentTarget.value),
                                        pageSize,
                                    })}
                            >
                                {#each off ? [page] : Array.from({ length: totalPages }, (_, i) => i + 1) as n (n)}
                                    <NativeSelect.Option value={String(n)}>
                                        {n}
                                    </NativeSelect.Option>
                                {/each}
                            </NativeSelect.Root>
                        {/snippet}
                    </Tooltip.Trigger>
                    <Tooltip.Content>{off}</Tooltip.Content>
                </Tooltip.Root>
            </Tooltip.Provider>
            {#if off}<span id="{uid}-off" hidden>{off}</span>{/if}
        </div>
        <span
            class="me-4 whitespace-nowrap text-text-primary @max-[42rem]:hidden"
        >
            of {pagesText}
        </span>
        <IconButton
            label={label("Previous page", backwardHint, atStart)}
            data-pagination="backward"
            class={button}
            description={off ?? undefined}
            aria-disabled={off || atStart ? true : undefined}
            onclick={() => step(-1)}
        >
            <CaretLeft />
        </IconButton>
        <IconButton
            label={label("Next page", forwardHint, atEnd)}
            data-pagination="forward"
            class={button}
            description={off ?? undefined}
            aria-disabled={off || atEnd ? true : undefined}
            onclick={() => step(1)}
        >
            <CaretRight />
        </IconButton>
    </div>
</div>
