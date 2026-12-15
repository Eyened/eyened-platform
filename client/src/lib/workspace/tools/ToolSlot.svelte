<!--
@component
A folded band's slot: its tool button, and a chevron that opens the band's list. Esc or a pick closes the list and returns focus to the chevron.
-->
<script lang="ts">
    import type { Snippet } from "svelte";
    import type { ToolGroup } from "./registry";

    let {
        group,
        listTabindex,
        button,
        list,
    }: {
        group: ToolGroup;
        listTabindex: number;
        button: Snippet;
        /** The list rows; `close` hides the list and returns focus to the chevron. */
        list: Snippet<[close: () => void]>;
    } = $props();

    const uid = $props.id();
    let open = $state(false);
    let root: HTMLElement | undefined = $state();
    let chevron: HTMLButtonElement | undefined = $state();
    let listStyle = $state("");

    // The list is fixed at the slot's right edge so the scrolling rail cannot clip it.
    function openList() {
        const rect = root?.getBoundingClientRect();
        if (rect) listStyle = `left: ${rect.right}px; top: ${rect.top}px`;
        open = true;
    }

    function close() {
        open = false;
        chevron?.focus();
    }

    function onfocusout(e: FocusEvent) {
        const to = e.relatedTarget as Node | null;
        if (to && !root?.contains(to)) open = false;
    }

    function onkeydown(e: KeyboardEvent) {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        close();
    }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<span bind:this={root} class="relative flex" {onfocusout} {onkeydown}>
    {@render button()}
    <button
        bind:this={chevron}
        type="button"
        class="flex h-10 w-2 cursor-pointer items-center justify-center text-icon-secondary hover:bg-background-hover hover:text-icon-primary focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-focus aria-expanded:bg-background-hover aria-expanded:text-icon-primary"
        aria-label="{group} tools"
        aria-expanded={open}
        aria-controls="{uid}-list"
        data-stop="{group}-list"
        tabindex={listTabindex}
        onclick={() => (open ? (open = false) : openList())}
    >
        <!-- A glyph narrower than Carbon's 16 px icons, to fit the 8 px chevron. -->
        <svg width="6" height="10" viewBox="0 0 6 10" aria-hidden="true"
            ><path
                d="M1 1l4 4-4 4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
            /></svg
        >
    </button>
    <div
        id="{uid}-list"
        data-slot="overflow-menu"
        class="fixed z-50 flex min-w-max flex-col bg-layer-01 shadow-popover"
        style={listStyle}
        hidden={!open}
    >
        {@render list(close)}
    </div>
</span>
