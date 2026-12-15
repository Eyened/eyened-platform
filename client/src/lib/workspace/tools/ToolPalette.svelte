<!--
@component
The tool palette: one toolbar in the rail's bands, then the Magnifier. In a short window View and Measure each fold into one slot with a list of their tools.
-->
<script lang="ts">
    import { pointArming } from "$lib/forms/pointArming.svelte";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import WatsonHealthMagnify from "carbon-icons-svelte/lib/WatsonHealthMagnify.svelte";
    import { getContext } from "svelte";
    import { MediaQuery } from "svelte/reactivity";
    import { rovingIndex } from "../rovingIndex";
    import type { Workspace } from "../workspace.svelte";
    import { GROUPS, TOOLS, type ToolDef, type ToolGroup } from "./registry";
    import ToolSlot from "./ToolSlot.svelte";

    let {
        orientation = "vertical",
    }: {
        /** Horizontal in the narrow menu, which never folds. */
        orientation?: "vertical" | "horizontal";
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    const vertical = $derived(orientation === "vertical");
    // In the rail, tooltips open beside the column so they never cover the next button.
    const tooltipSide = $derived(vertical ? "right" : undefined);
    // 776 px at the default font size: the unfolded rail needs 775 px, so a lower limit hides Help.
    const short = new MediaQuery("height < 48.5rem");
    const FOLDING: readonly ToolGroup[] = ["View", "Measure"];

    const modal = (tools: ToolDef[]) => tools.filter((t) => t.kind === "modal");
    const actions = (tools: ToolDef[]) =>
        tools.filter((t) => t.kind === "action");

    /** The bands with a tool this task shows, and whether each is folded. */
    const bands = $derived(
        GROUPS.map((group) => {
            const tools = TOOLS.filter(
                (t) =>
                    t.group === group && !workspace.hiddenTools.includes(t.id),
            );
            const folded =
                vertical &&
                short.current &&
                FOLDING.includes(group) &&
                modal(tools).length > 1;
            return { group, tools, folded };
        }).filter((b) => b.tools.length > 0),
    );

    /** A folded band's slot shows its armed tool, else its last pick, else its first tool. */
    function shown(group: ToolGroup, tools: ToolDef[]): ToolDef {
        return (
            tools.find((t) => t.id === workspace.armedTool) ??
            tools.find((t) => t.id === workspace.lastPick[group]) ??
            tools[0]
        );
    }

    /** An armed form point field takes the clicks, so no tool is pressed meanwhile. */
    const pressed = (tool: ToolDef) =>
        workspace.armedTool === tool.id && !pointArming.session;

    /** One Tab stop; arrow keys move between slots in markup order. */
    const stops = $derived([
        ...bands.flatMap((b) =>
            b.folded
                ? [
                      b.group,
                      `${b.group}-list`,
                      ...actions(b.tools).map((t) => t.id),
                  ]
                : b.tools.map((t) => t.id),
        ),
        "magnifier",
    ]);
    let current = $state("");
    const active = $derived(stops.includes(current) ? current : stops[0]);
    let toolbar: HTMLElement | undefined = $state();

    function focusStop(key: string) {
        const el = toolbar?.querySelector<HTMLElement>(`[data-stop="${key}"]`);
        (el?.matches("button") ? el : el?.querySelector("button"))?.focus();
    }

    function onkeydown(e: KeyboardEvent) {
        if ((e.target as Element).closest('[data-slot="overflow-menu"]'))
            return;
        const keys = vertical
            ? { prev: ["ArrowUp"], next: ["ArrowDown"] }
            : { prev: ["ArrowLeft"], next: ["ArrowRight"] };
        const next = rovingIndex(
            e.key,
            stops.indexOf(active),
            stops.length,
            keys,
        );
        if (next === null) return;
        e.preventDefault();
        current = stops[next];
        focusStop(current);
    }

    function onfocusin(e: FocusEvent) {
        const target = e.target as Element;
        if (target.closest('[data-slot="overflow-menu"]')) return;
        const key = target.closest<HTMLElement>("[data-stop]")?.dataset.stop;
        if (key) current = key;
    }

    const tab = (key: string) => (key === active ? 0 : -1);
</script>

<!-- A tool that can't be armed stays focusable, so its tooltip can say why. -->
{#snippet toolButton(tool: ToolDef, stop: string)}
    {@const off = workspace.cantArmReason(tool.id)}
    <IconButton
        label={tool.name}
        shortcut={tool.key ?? undefined}
        description={off ?? tool.does}
        side={tooltipSide}
        aria-keyshortcuts={tool.key === "Esc"
            ? "Escape"
            : (tool.key ?? undefined)}
        aria-pressed={tool.kind === "modal" ? pressed(tool) : undefined}
        aria-disabled={off ? true : undefined}
        class="aria-pressed:selected-look aria-pressed:hover:bg-layer-selected-hover-01"
        data-stop={stop}
        tabindex={tab(stop)}
        onclick={() => workspace.toggleTool(tool.id)}
    >
        <tool.icon />
    </IconButton>
{/snippet}

{#snippet menuRow(tool: ToolDef, close: () => void)}
    {@const off = workspace.cantArmReason(tool.id)}
    <IconButton
        label={tool.name}
        shortcut={tool.key ?? undefined}
        description={off ?? tool.does}
        side="right"
        class="h-8 w-full justify-between gap-8 px-4"
        aria-keyshortcuts={tool.key ?? undefined}
        aria-pressed={pressed(tool)}
        aria-disabled={off ? true : undefined}
        onclick={() => {
            if (off) return;
            workspace.arm(tool.id);
            close();
        }}
    >
        <span class="flex items-center gap-2"
            ><tool.icon aria-hidden="true" />{tool.name}</span
        >
        {#if tool.key}<kbd
                aria-hidden="true"
                class="font-sans {off ? '' : 'text-text-secondary'}"
                >{tool.key}</kbd
            >{/if}
    </IconButton>
{/snippet}

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
    bind:this={toolbar}
    role="toolbar"
    aria-label="Tools"
    aria-orientation={orientation}
    class={vertical
        ? "flex flex-col items-center gap-3"
        : "flex flex-wrap gap-3 px-4 py-2"}
    {onkeydown}
    {onfocusin}
>
    {#each bands as band (band.group)}
        <div class={vertical ? "flex flex-col" : "flex"}>
            {#if band.folded}
                {@const tools = modal(band.tools)}
                <ToolSlot
                    group={band.group}
                    listTabindex={tab(`${band.group}-list`)}
                >
                    {#snippet button()}
                        {@render toolButton(
                            shown(band.group, tools),
                            band.group,
                        )}
                    {/snippet}
                    {#snippet list(close)}
                        {#each tools as tool (tool.id)}
                            {@render menuRow(tool, close)}
                        {/each}
                    {/snippet}
                </ToolSlot>
                {#each actions(band.tools) as action (action.id)}
                    {@render toolButton(action, action.id)}
                {/each}
            {:else}
                {#each band.tools as tool (tool.id)}
                    {@render toolButton(tool, tool.id)}
                {/each}
            {/if}
        </div>
    {/each}
    <!-- Not a tool: a toggle that shows a panel and leaves the armed tool alone, so it gets a fill and no blue bar. -->
    <div
        class={vertical
            ? "flex justify-center self-stretch border-t border-border-subtle-01 pt-3"
            : "flex"}
    >
        <IconButton
            label="Magnifier"
            shortcut="M"
            description="Shows the area under the pointer magnified in a floating panel"
            side={tooltipSide}
            aria-keyshortcuts="M"
            aria-pressed={workspace.magnifier.on}
            class="aria-pressed:bg-layer-selected-01 aria-pressed:hover:bg-layer-selected-hover-01"
            data-stop="magnifier"
            tabindex={tab("magnifier")}
            onclick={() =>
                workspace.setMagnifier({ on: !workspace.magnifier.on })}
        >
            <WatsonHealthMagnify />
        </IconButton>
    </div>
</div>
