<!--
@component
A labelled Carbon Dropdown whose options have a second line, for what a blend is made of. An option that can't be picked stays in reach of the arrow keys and says why; picking the current one counts as a pick too.
-->
<script lang="ts">
    import { Label } from "$lib/components/ui/label/index.js";
    import * as Select from "$lib/components/ui/select/index.js";
    import { Select as SelectPrimitive } from "bits-ui";
    import { onMount, tick } from "svelte";

    interface Option {
        value: string;
        name: string;
        /** The second line; an option that needs none has no line. */
        line?: string;
        off: boolean;
        thumb?: string;
    }

    let {
        label,
        text,
        placeholder = "",
        heading,
        options,
        last,
        value,
        empty,
        describedBy,
        open = $bindable(false),
        onpick,
    }: {
        label: string;
        /** What the field shows. */
        text: string;
        /** Shown while `text` is empty. */
        placeholder?: string;
        /** Over the options, such as "This eye · OD". */
        heading?: string;
        options: Option[];
        /** One more option after the others, outside their heading. */
        last?: Option;
        /** The current option's; empty for none. */
        value: string;
        /** Said in the list when it has no options. */
        empty: string;
        /** Only in the options bar: the id of row 2's text, which says what a pick does. The field is then 24 px high after its label, and takes the focus. */
        describedBy?: string;
        open?: boolean;
        onpick: (value: string) => void;
    } = $props();
    const uid = $props.id();
    const inBar = $derived(describedBy !== undefined);
    let field: HTMLButtonElement | null = $state(null);

    onMount(async () => {
        if (!inBar) return;
        // Below 42rem the bar takes focus once the menu has closed.
        await tick();
        field?.focus();
    });

    /** Enter and Space pick the highlighted option, unless it is off. A key still held from what opened the list picks nothing. */
    function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }) {
        if (!open || (e.key !== "Enter" && e.key !== " ")) return;
        const at = e.currentTarget.getAttribute("aria-activedescendant");
        const option = at ? document.getElementById(at) : null;
        if (e.repeat || option?.getAttribute("aria-disabled") === "true")
            e.preventDefault();
    }

    /** Stops bits-ui from picking an off option. */
    const refuse = (e: Event) => e.preventDefault();

    /** Blend's button on the rail puts Blend away itself; closed by the press, the list would open again at the click. */
    function oninteractoutside(e: Event) {
        if (inBar && (e.target as Element).closest('[data-stop="blend"]'))
            e.preventDefault();
    }
</script>

{#snippet row(option: Option, lineId: string)}
    <Select.Item
        value={option.value}
        label={option.name}
        aria-label={option.name}
        aria-describedby={option.line ? lineId : undefined}
        aria-disabled={option.off ? "true" : undefined}
        onpointerup={option.off ? refuse : undefined}
        class={[
            option.line && "h-auto min-h-12 py-2",
            option.off &&
                "cursor-not-allowed text-text-disabled hover:text-text-disabled data-highlighted:text-text-disabled",
        ]}
    >
        <span class="flex items-center gap-2">
            {#if option.thumb}
                <img
                    src={option.thumb}
                    alt=""
                    class={[
                        "size-6 shrink-0 object-cover",
                        option.off && "opacity-50",
                    ]}
                />
            {/if}
            <!-- Cut with …; whole on hover, in the option's name and in its description. -->
            <span class="min-w-0 flex-1">
                <span title={option.name} class="block truncate"
                    >{option.name}</span
                >
                {#if option.line}
                    <span
                        id={lineId}
                        title={option.line}
                        class="block truncate text-label-01 text-text-secondary tabular-nums"
                        >{option.line}</span
                    >
                {/if}
            </span>
        </span>
    </Select.Item>
{/snippet}

{#snippet rows()}
    {#each options as option, i (option.value)}
        {@render row(option, `${uid}-line-${i}`)}
    {:else}
        <Select.Item value="none" disabled aria-disabled="true"
            >{empty}</Select.Item
        >
    {/each}
{/snippet}

<div class={inBar ? "flex min-w-0 items-center gap-2" : "flex flex-col gap-2"}>
    <Label id="{uid}-label" for="{uid}-field">{label}</Label>
    <!-- Without allowDeselect, bits-ui says nothing when the current option is picked. -->
    <Select.Root
        type="single"
        allowDeselect
        bind:open
        bind:value={
            () => value,
            (picked) => {
                onpick(picked || value);
                open = false;
            }
        }
    >
        <Select.Trigger
            bind:ref={field}
            id="{uid}-field"
            role="combobox"
            aria-labelledby="{uid}-label {uid}-field"
            aria-describedby={describedBy}
            aria-controls={open ? `${uid}-list` : undefined}
            {onkeydown}
            class={inBar ? "h-6 w-auto max-w-80 ps-2 pe-9" : "h-8"}
        >
            {#if text}<span title={text}>{text}</span>{:else}<span
                    class="text-text-helper">{placeholder}</span
                >{/if}
        </Select.Trigger>
        <Select.Content
            id="{uid}-list"
            aria-labelledby="{uid}-label"
            variant={inBar ? "inline" : "default"}
            onInteractOutside={oninteractoutside}
        >
            {#if heading}
                <SelectPrimitive.Group>
                    <SelectPrimitive.GroupHeading
                        class="px-4 pt-2 pb-1 text-label-01 text-text-secondary"
                        >{heading}</SelectPrimitive.GroupHeading
                    >
                    {@render rows()}
                </SelectPrimitive.Group>
            {:else}
                {@render rows()}
            {/if}
            {#if last}{@render row(last, `${uid}-line-last`)}{/if}
        </Select.Content>
    </Select.Root>
</div>
