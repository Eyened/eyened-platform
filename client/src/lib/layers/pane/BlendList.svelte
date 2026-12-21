<!--
@component
A labelled Carbon Dropdown whose options have a second line, for what a blend is made of. An option that can't be picked stays in reach of the arrow keys and says why; picking the current one counts as a pick too.
-->
<script lang="ts">
    import { Label } from "$lib/components/ui/label/index.js";
    import * as Select from "$lib/components/ui/select/index.js";
    import { Select as SelectPrimitive } from "bits-ui";

    let {
        label,
        text,
        placeholder = "",
        heading,
        options,
        value,
        empty,
        onpick,
    }: {
        label: string;
        /** What the field shows. */
        text: string;
        /** Shown while `text` is empty. */
        placeholder?: string;
        /** Over the options, such as "This eye · OD". */
        heading?: string;
        options: {
            value: string;
            name: string;
            line: string;
            off: boolean;
            thumb?: string;
        }[];
        /** The current option's; empty for none. */
        value: string;
        /** Said in the list when it has no options. */
        empty: string;
        onpick: (value: string) => void;
    } = $props();
    const uid = $props.id();
    let open = $state(false);

    /** Enter and Space pick the highlighted option, unless it is off. */
    function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }) {
        if (!open || (e.key !== "Enter" && e.key !== " ")) return;
        const at = e.currentTarget.getAttribute("aria-activedescendant");
        const option = at ? document.getElementById(at) : null;
        if (option?.getAttribute("aria-disabled") === "true")
            e.preventDefault();
    }

    /** Stops bits-ui from picking an off option. */
    const refuse = (e: Event) => e.preventDefault();
</script>

{#snippet rows()}
    {#each options as option, i (option.value)}
        <Select.Item
            value={option.value}
            label={option.name}
            aria-label={option.name}
            aria-describedby="{uid}-line-{i}"
            aria-disabled={option.off ? "true" : undefined}
            onpointerup={option.off ? refuse : undefined}
            class={[
                "h-auto min-h-12 py-2",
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
                    <span
                        id="{uid}-line-{i}"
                        title={option.line}
                        class="block truncate text-label-01 text-text-secondary tabular-nums"
                        >{option.line}</span
                    >
                </span>
            </span>
        </Select.Item>
    {:else}
        <Select.Item value="none" disabled aria-disabled="true"
            >{empty}</Select.Item
        >
    {/each}
{/snippet}

<div class="flex flex-col gap-2">
    <Label id="{uid}-label" for="{uid}-field">{label}</Label>
    <!-- Without allowDeselect, bits-ui says nothing when the current option is picked. -->
    <Select.Root
        type="single"
        allowDeselect
        bind:open
        bind:value={
            () => value,
            (picked) => {
                open = false;
                onpick(picked || value);
            }
        }
    >
        <Select.Trigger
            id="{uid}-field"
            role="combobox"
            aria-labelledby="{uid}-label {uid}-field"
            aria-controls={open ? `${uid}-list` : undefined}
            {onkeydown}
            class="h-8"
        >
            {#if text}<span title={text}>{text}</span>{:else}<span
                    class="text-text-helper">{placeholder}</span
                >{/if}
        </Select.Trigger>
        <Select.Content id="{uid}-list" aria-labelledby="{uid}-label">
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
        </Select.Content>
    </Select.Root>
</div>
