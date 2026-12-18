<!--
@component
One options-bar control by id. The bar shows it in its row, or in More when the row is short; it works the same in both.
-->
<script lang="ts" module>
    export type OptionId =
        | "zoom"
        | "class"
        | "method"
        | "size"
        | "paintErase"
        | "increaseDecrease"
        | "dilateErode"
        | "questionable"
        | "hardness"
        | "pressure"
        | "scale"
        | "circleSize"
        | "radiusFraction"
        | "delete"
        | "hide"
        | "options"
        | "pointStep"
        | "pairStep"
        | "deletePair";

    /** What the Cursor's bar does with the selected object. */
    export interface ObjectActions {
        shown: boolean;
        toggleShown: () => void;
        remove: () => void;
        options: () => void;
    }
</script>

<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { Checkbox } from "$lib/components/ui/checkbox/index.js";
    import CommitNumberInput from "$lib/layers/CommitNumberInput.svelte";
    import ScalePopover from "$lib/layers/ScalePopover.svelte";
    import {
        CIRCLE_SIZES,
        type CircleSize,
    } from "$lib/viewer/overlays/etdrsCircles";
    import Add from "carbon-icons-svelte/lib/Add.svelte";
    import ChevronLeft from "carbon-icons-svelte/lib/ChevronLeft.svelte";
    import ChevronRight from "carbon-icons-svelte/lib/ChevronRight.svelte";
    import Erase from "carbon-icons-svelte/lib/Erase.svelte";
    import { Dropdown } from "$lib/components/ui/dropdown/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { Slider } from "$lib/components/ui/slider/index.js";
    import { ToggleGroup } from "$lib/components/ui/toggle-group/index.js";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import Subtract from "carbon-icons-svelte/lib/Subtract.svelte";
    import SettingsAdjust from "carbon-icons-svelte/lib/SettingsAdjust.svelte";
    import TrashCan from "carbon-icons-svelte/lib/TrashCan.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import { getContext, tick } from "svelte";
    import { pointArming } from "$lib/forms/pointArming.svelte";
    import { SIZE_MAX, SIZE_MIN, sizeKey } from "../paint";
    import ClassField from "./ClassField.svelte";
    import { METHODS, type SegmentMethod } from "./registry";
    import type { ViewportHandle, Workspace } from "../workspace.svelte";

    let {
        id,
        viewport,
        object = null,
    }: {
        id: OptionId;
        viewport: ViewportHandle | null;
        /** The Cursor's selected object; null with another tool. */
        object?: ObjectActions | null;
    } = $props();
    const uid = $props.id();

    const ZOOM_STEP = 1.25;
    // The size slider runs in even steps on a log scale, since bits-ui snaps to its step grid.
    const SIZE_STEPS = 500;
    const LOG_MIN = Math.log(SIZE_MIN);
    const LOG_SPAN = Math.log(SIZE_MAX) - LOG_MIN;
    const toStep = (size: number) =>
        Math.round(((Math.log(size) - LOG_MIN) / LOG_SPAN) * SIZE_STEPS);
    const fromStep = (step: number) =>
        Math.exp(LOG_MIN + (step / SIZE_STEPS) * LOG_SPAN);

    const workspace = getContext<Workspace>("workspace");
    const layers = $derived(viewport?.layers);
    // An armed form point field steps its own points.
    const stepper = $derived(
        pointArming.session ? layers?.formPointTool : layers?.pointTool,
    );
    const image = $derived(layers?.viewerContext.image);
    const size = $derived(image ? workspace.paint[sizeKey(image)] : null);

    // The stepper's Delete: its current point.
    const remove = $derived.by(() => {
        const points = stepper;
        return points?.hasCurrent ? () => points.deleteCurrent() : null;
    });

    // After a mouse click the keys go back to the image; keyboard users stay on the control.
    function done() {
        layers?.viewerContext.returnFocus();
    }

    /** A pick by mouse leaves focus in the list, which is going: it returns to the field, then as after any click. */
    async function sizeListClosed() {
        await tick();
        const at = document.activeElement;
        const field = document.getElementById(`${uid}-circle-size`);
        // Focus went somewhere else: leave it there.
        if (
            at !== field &&
            at !== document.body &&
            !at?.closest('[role="listbox"]')
        )
            return;
        field?.focus();
        done();
    }
</script>

{#snippet label(text: string, title?: string)}
    <span class="text-label-01 text-text-secondary" aria-hidden="true" {title}
        >{text}</span
    >
{/snippet}

{#if id === "zoom"}
    <div role="group" aria-label="Zoom" class="flex items-center">
        <IconButton
            variant="outline"
            size="icon-xs"
            label="Zoom out"
            disabled={!viewport}
            onclick={() => viewport?.zoomBy(1 / ZOOM_STEP)}
        >
            <Subtract />
        </IconButton>
        <span class="w-12 text-center text-body-compact-01 text-text-primary"
            >{viewport ? `${viewport.zoomPercent} %` : "–"}</span
        >
        <IconButton
            variant="outline"
            size="icon-xs"
            label="Zoom in"
            disabled={!viewport}
            onclick={() => viewport?.zoomBy(ZOOM_STEP)}
        >
            <Add />
        </IconButton>
    </div>
{:else if id === "class" && layers}
    <ClassField {layers} />
{:else if id === "method"}
    <ToggleGroup
        equalWidth
        label="Method"
        value={workspace.method}
        onchange={(value) => {
            workspace.arm("segment", value as SegmentMethod);
            done();
        }}
        items={METHODS.map((method) => ({
            value: method.id,
            label: method.name,
            icon: method.icon,
            shortcut: method.key,
            off:
                method.id === "enhance"
                    ? (workspace.cantEnhanceReason ?? undefined)
                    : undefined,
        }))}
    />
{:else if id === "size" && image && size !== null}
    <div class="flex items-center gap-2">
        <span class="text-label-01 text-text-secondary" title="Size  [ ]"
            >Size</span
        >
        <Slider
            class="w-12"
            values={[toStep(size)]}
            min={0}
            max={SIZE_STEPS}
            onchange={(v) => workspace.setSize(image, fromStep(v[0]))}
            oncommit={done}
            labels={["Size"]}
            valueTexts={[size.toFixed(1)]}
        />
        <span class="w-10 text-end text-label-01 text-text-primary tabular-nums"
            >{size.toFixed(1)}</span
        >
    </div>
{:else if id === "paintErase" || id === "increaseDecrease"}
    {@const [add, cut, cutIcon] =
        id === "paintErase"
            ? ["Paint", "Erase", Erase]
            : ["Increase", "Decrease", Subtract]}
    <ToggleGroup
        equalWidth
        label="{add} or {cut.toLowerCase()}"
        value={workspace.remove ? "remove" : "add"}
        onchange={(value) => {
            workspace.remove = value === "remove";
            done();
        }}
        items={[
            { value: "add", label: add, icon: Add, shortcut: "X" },
            { value: "remove", label: cut, icon: cutIcon, shortcut: "X" },
        ]}
    />
{:else if id === "dilateErode" || id === "questionable"}
    {@const name = id === "dilateErode" ? "Dilate / Erode" : "Questionable"}
    {@const on = workspace[id]}
    <div class="flex items-center gap-2">
        <Checkbox
            id="{uid}-{id}"
            checked={on}
            onCheckedChange={(next) => {
                workspace[id] = next === true;
                done();
            }}
        />
        <label for="{uid}-{id}" class="text-body-compact-01 text-text-primary"
            >{name}</label
        >
    </div>
{:else if id === "hardness" || id === "pressure"}
    {@const name = id === "hardness" ? "Hardness" : "Pressure"}
    {@const percent = Math.round(workspace.paint[id] * 100)}
    <div class="flex items-center gap-2">
        <span class="text-label-01 text-text-secondary">{name}</span>
        <Slider
            class="w-20"
            values={[percent]}
            min={0}
            max={100}
            onchange={(v) =>
                workspace.setPaint(
                    id === "hardness"
                        ? { hardness: v[0] / 100 }
                        : { pressure: v[0] / 100 },
                )}
            oncommit={done}
            labels={[name]}
            valueTexts={[`${percent}%`]}
        />
        <span class="w-10 text-end text-label-01 text-text-primary tabular-nums"
            >{percent}%</span
        >
    </div>
{:else if id === "scale" && layers}
    <div class="flex flex-wrap items-center gap-2">
        {@render label("Scale")}
        <ScalePopover
            {layers}
            empty={workspace.armedTool === "circle"
                ? "No scale"
                : "No scale · lengths in px"}
        />
        <Tag class="shrink-0">this image</Tag>
    </div>
{:else if id === "circleSize"}
    <div class="flex items-center gap-2">
        {@render label("Size", "Size  [ ]")}
        <div class="w-24">
            <Dropdown
                id="{uid}-circle-size"
                labelText="Size"
                hideLabel
                size="xs"
                portal={false}
                items={CIRCLE_SIZES.map((size) => ({ id: size, text: size }))}
                selectedId={workspace.circleSize}
                onselect={(id) => (workspace.circleSize = id as CircleSize)}
                onclose={sizeListClosed}
            />
        </div>
    </div>
{:else if id === "radiusFraction"}
    <!-- One fraction for the viewer: fovea to disc edge × fraction = 3 mm. -->
    <div class="flex items-center gap-2">
        {@render label("Radius fraction")}
        <CommitNumberInput
            labelText="Radius fraction"
            hideLabel
            size="sm"
            value={workspace.etdrsFraction}
            step={0.01}
            min={0.01}
            max={1}
            title="every grid, 0.01 to 1"
            oncommit={(v) => (workspace.etdrsFraction = v)}
            onleave={() => layers?.viewerContext.focus()}
        />
        <Tag class="shrink-0">every grid</Tag>
    </div>
{:else if id === "hide" && object}
    <Button
        variant="outline"
        size="xs"
        onclick={() => {
            object.toggleShown();
            done();
        }}
        >{object.shown ? "Hide" : "Show"}{#if object.shown}<ViewOff
            />{:else}<View />{/if}</Button
    >
{:else if id === "options" && object}
    <Button variant="outline" size="xs" onclick={object.options}
        >Options<SettingsAdjust /></Button
    >
{:else if id === "delete" && object}
    <Button variant="danger-outline" size="xs" onclick={object.remove}
        >Delete<TrashCan /></Button
    >
{:else if id === "delete"}
    <!-- aria-disabled, not disabled, so focus stays on the button once nothing is left to delete. -->
    <Button
        variant="danger-outline"
        size="xs"
        aria-disabled={!remove}
        onclick={() => {
            if (!remove) return;
            remove();
            done();
        }}>Delete<TrashCan /></Button
    >
{:else if id === "pairStep" && layers?.pairs}
    {@const pairs = layers.pairs}
    <!-- The text has no live role; row 2 speaks. -->
    <div role="group" aria-label="Pairs" class="flex items-center gap-1">
        <IconButton
            variant="outline"
            size="icon-xs"
            label="Previous pair"
            shortcut="["
            description={pairs.canStep(-1)
                ? undefined
                : "This is the first pair"}
            aria-disabled={!pairs.canStep(-1) || undefined}
            onclick={() => {
                pairs.step(-1);
                done();
            }}
        >
            <ChevronLeft />
        </IconButton>
        <span
            data-slot="pair-text"
            class="text-body-compact-01 text-text-primary tabular-nums"
            >{pairs.text}</span
        >
        <IconButton
            variant="outline"
            size="icon-xs"
            label="Next pair"
            shortcut="]"
            description={pairs.canStep(1) ? undefined : "This is the last pair"}
            aria-disabled={!pairs.canStep(1) || undefined}
            onclick={() => {
                pairs.step(1);
                done();
            }}
        >
            <ChevronRight />
        </IconButton>
    </div>
{:else if id === "deletePair" && layers?.pairs}
    {@const pairs = layers.pairs}
    {@const reason = pairs.cantDelete}
    <!-- aria-disabled with its reason, so focus stays and Del's refusal reads the same. -->
    <Tooltip.Provider delayDuration={100}>
        <Tooltip.Root>
            <Tooltip.Trigger>
                {#snippet child({ props })}
                    <Button
                        {...props}
                        variant="danger-outline"
                        size="xs"
                        aria-keyshortcuts="Delete"
                        aria-disabled={reason !== null || undefined}
                        aria-describedby={reason
                            ? `${uid}-delete-pair`
                            : undefined}
                        onclick={() => {
                            if (reason !== null) return;
                            pairs.remove();
                            done();
                        }}>Delete pair<TrashCan /></Button
                    >
                {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content
                >Delete pair<kbd class="ms-4 font-sans">Del</kbd
                >{#if reason}<span class="block pb-1 text-helper-text-01"
                        >{reason}</span
                    >{/if}</Tooltip.Content
            >
        </Tooltip.Root>
        {#if reason}<span id="{uid}-delete-pair" hidden>{reason}</span>{/if}
    </Tooltip.Provider>
{:else if id === "pointStep" && stepper && layers}
    {@const points = stepper}
    {@const viewer = layers.viewerContext}
    <div role="group" aria-label="Points" class="flex items-center gap-1">
        <IconButton
            variant="outline"
            size="icon-xs"
            label="Previous point"
            shortcut="["
            onclick={() => {
                points.step(-1, viewer);
                done();
            }}
        >
            <ChevronLeft />
        </IconButton>
        <span class="text-body-compact-01 text-text-primary tabular-nums"
            >Point {points.current === undefined ? "–" : points.current + 1} of {points
                .points.length}</span
        >
        <IconButton
            variant="outline"
            size="icon-xs"
            label="Next point"
            shortcut="]"
            onclick={() => {
                points.step(1, viewer);
                done();
            }}
        >
            <ChevronRight />
        </IconButton>
    </div>
{/if}
