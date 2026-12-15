<!--
@component
A short-rail band slot: the button arms the tool it shows; the chevron, or a long press on the button, opens the band's list. Esc or a pick closes the list and returns focus to the chevron.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { getContext, type Snippet } from "svelte";
    import type { Workspace } from "../workspace.svelte";
    import type { ToolDef, ToolGroup } from "./registry";

    // ASSUMPTION: TradingView's hold time is not published; 500 ms is a common long-press threshold.
    const LONG_PRESS_MS = 500;

    let {
        group,
        tool,
        tabindex,
        listTabindex,
        children,
    }: {
        group: ToolGroup;
        /** The tool the slot shows: the armed one, else the band's last pick. */
        tool: ToolDef;
        tabindex: number;
        listTabindex: number;
        /** The list rows; `close` hides the list and returns focus to the chevron. */
        children: Snippet<[close: () => void]>;
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    const uid = $props.id();
    let open = $state(false);
    let root: HTMLElement | undefined = $state();
    let chevron: HTMLButtonElement | undefined = $state();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let held = false;
    let listStyle = $state("");

    $effect(() => () => clearTimeout(timer));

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

    function onpointerdown(e: PointerEvent) {
        if (e.button !== 0) return;
        clearTimeout(timer);
        held = false;
        timer = setTimeout(() => {
            held = true;
            openList();
        }, LONG_PRESS_MS);
    }

    function cancelHold() {
        clearTimeout(timer);
    }

    function onclick(e: MouseEvent) {
        // The pointer click that ends a long press only leaves the list open; a key click (detail 0) never does.
        const wasHeld = held && e.detail !== 0;
        held = false;
        if (wasHeld) return;
        workspace.toggleTool(tool.id);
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
    <IconButton
        label={tool.name}
        shortcut={tool.key ?? undefined}
        description={tool.does}
        side="right"
        aria-keyshortcuts={tool.key ?? undefined}
        aria-pressed={workspace.armedTool === tool.id}
        class="aria-pressed:selected-look aria-pressed:hover:bg-layer-selected-hover-01"
        data-stop={group}
        {tabindex}
        {onpointerdown}
        onpointerup={cancelHold}
        onpointerleave={cancelHold}
        onpointercancel={cancelHold}
        {onclick}
    >
        <tool.icon />
    </IconButton>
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
        {@render children(close)}
    </div>
</span>
