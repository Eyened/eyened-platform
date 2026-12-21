<!--
@component
Controls of one kind in a bar, close together, with a thin line before them. The bar sets the 17 px between groups; call markLineStarts once it has wrapped, so no line starts a row.
-->
<script lang="ts" module>
    /** Marks the groups that start a wrapped line. */
    export function markLineStarts(bar: Element) {
        let last: number | null = null;
        for (const el of bar.querySelectorAll("[data-bar-group]")) {
            const { top, height } = el.getBoundingClientRect();
            const middle = top + height / 2;
            // Groups on one line share a middle; the next line is at least 24 px down.
            el.toggleAttribute(
                "data-line-start",
                last !== null && middle - last > 12,
            );
            last = middle;
        }
    }
</script>

<script lang="ts">
    import type { Snippet } from "svelte";
    import type { ClassValue, HTMLAttributes } from "svelte/elements";

    let {
        line = true,
        class: className,
        children,
        ...rest
    }: Omit<HTMLAttributes<HTMLSpanElement>, "class"> & {
        /** The thin line before the group. */
        line?: boolean;
        class?: ClassValue;
        children: Snippet;
    } = $props();
</script>

<span
    {...rest}
    data-bar-group
    class={["relative flex items-center", line && "line", className]}
    >{@render children()}</span
>

<style>
    .line:not([data-line-start])::before {
        content: "";
        position: absolute;
        inset-inline-start: -9px;
        top: calc(50% - 8px);
        width: 1px;
        height: 16px;
        background: var(--color-border-subtle-01);
    }
</style>
