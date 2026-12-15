<!--
@component
The Selected pane for something an OCT draws on an image: what it is, then its one setting. It isn't an object, so it has no actions and no Delete.
-->
<script lang="ts" generics="Mode extends string">
    import { ToggleGroup } from "$lib/components/ui/toggle-group/index.js";
    import type { Snippet } from "svelte";
    import PaneHeader from "./PaneHeader.svelte";

    let {
        id,
        name,
        kind,
        label,
        value,
        onchange,
        items,
        children,
    }: {
        id: string;
        name: string;
        kind: string;
        /** The setting's label. */
        label: string;
        value: Mode;
        onchange: (mode: Mode) => void;
        items: {
            value: Mode;
            text: string;
            label: string;
            tooltip?: string;
        }[];
        /** What follows the setting. */
        children?: Snippet;
    } = $props();
</script>

<PaneHeader {id} {name} {kind} />
<div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-2">
    <div class="flex flex-col gap-1">
        <span class="text-label-01 text-text-secondary" aria-hidden="true"
            >{label}</span
        >
        <ToggleGroup
            {label}
            {value}
            onchange={(mode) => onchange(mode as Mode)}
            {items}
            class="self-start"
        />
    </div>
    {@render children?.()}
</div>
