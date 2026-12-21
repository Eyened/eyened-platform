<script lang="ts">
    import { Label, LabelText } from "$lib/components/ui/label/index.js";
    import * as Select from "$lib/components/ui/select/index.js";
    import { DismissibleTag } from "$lib/components/ui/tag/index.js";
    import { cn } from "$lib/utils.js";
    import { Combobox } from "bits-ui";
    import ChevronDown from "carbon-icons-svelte/lib/ChevronDown.svelte";
    import WarningFilled from "carbon-icons-svelte/lib/WarningFilled.svelte";
    import { flushSync, tick } from "svelte";
    import MultiSelectOption from "./multi-select-option.svelte";

    // Carbon FilterableMultiSelect, md (40 px); field values as ui/combo-box, strings from Carbon React
    // MultiSelect. A pick toggles a stored value: the menu stays open and the typed filter stays.
    const uid = $props.id(); // $props.id() is not allowed as a destructuring default
    let {
        titleText,
        options,
        values = $bindable([]),
        placeholder,
        helperText,
        invalidText,
        id = uid,
    }: {
        titleText: string;
        options: { value: string; label: string }[];
        values?: string[];
        placeholder?: string;
        helperText?: string;
        /** Carbon invalid: a red outline, the warning icon and the error in place of the helper. */
        invalidText?: string;
        id?: string;
    } = $props();

    let open = $state(false);
    let filter = $state("");
    let input = $state<HTMLInputElement | null>(null);

    const query = $derived(filter.trim().toLowerCase());
    const shown = $derived(
        query
            ? options.filter((o) => o.label.toLowerCase().includes(query))
            : options,
    );
    const helperId = $derived(`${id}-helper`);
    const selectionId = $derived(`${id}-selection`);
    const describedBy = $derived(
        [
            invalidText || helperText ? helperId : "",
            values.length ? selectionId : "",
        ]
            .filter(Boolean)
            .join(" ") || undefined,
    );

    // bits-ui writes the toggled label into the input; put the filter back after that.
    async function restoreFilter() {
        await tick();
        if (input) input.value = filter;
    }

    function clearAll() {
        values = [];
        filter = "";
        input?.focus();
    }

    function onkeydown(e: KeyboardEvent) {
        if (open || !values.length) return;
        if (e.key === "Delete" || (e.key === "Backspace" && !filter)) {
            e.preventDefault(); // stops bits-ui opening the menu
            clearAll();
        }
    }
</script>

<div class="flex flex-col gap-2">
    <Label for={id}><LabelText text={titleText} /></Label>
    <Combobox.Root
        type="multiple"
        bind:open
        bind:value={values}
        inputValue={filter}
        items={options}
        onValueChange={restoreFilter}
    >
        <div class="relative">
            {#if values.length}
                <span class="absolute start-2 top-1/2 z-1 -translate-y-1/2">
                    <DismissibleTag
                        text={String(values.length)}
                        title="Clear selection"
                        ondismiss={clearAll}
                    />
                </span>
                <span id={selectionId} class="sr-only">
                    Total items selected: {values.length}. To clear selection,
                    press Delete or Backspace.
                </span>
            {/if}
            <Combobox.Input
                bind:ref={input}
                {id}
                {placeholder}
                aria-describedby={describedBy}
                aria-invalid={invalidText ? "true" : undefined}
                oninput={(e) => {
                    filter = e.currentTarget.value;
                    open = true;
                    flushSync(); // render the filtered list before bits-ui highlights its first option
                }}
                {onkeydown}
                class={cn(
                    "h-10 w-full border-0 border-b border-border-strong-01 bg-field-01 pe-12 text-body-compact-01 text-text-primary placeholder:text-text-placeholder hover:bg-field-hover-01 aria-invalid:pe-16 aria-invalid:outline-2 aria-invalid:-outline-offset-2 aria-invalid:outline-support-error in-dialog:border-border-strong-02 in-dialog:bg-field-02 in-dialog:hover:bg-field-hover-02 in-layer-02:border-border-strong-03 in-layer-02:bg-field-03 in-layer-02:hover:bg-field-hover-03",
                    values.length ? "ps-16" : "ps-4",
                )}
            />
            {#if invalidText}
                <!-- Carbon puts the warning icon just before the chevron. -->
                <WarningFilled
                    aria-hidden="true"
                    class="pointer-events-none absolute end-10 top-1/2 -translate-y-1/2 text-support-error"
                />
            {/if}
            <Combobox.Trigger
                tabindex={-1}
                aria-label={open ? "Close" : "Open"}
                title={open ? "Close" : "Open"}
                class="absolute end-3 top-1/2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center text-icon-primary"
            >
                <ChevronDown
                    aria-hidden="true"
                    class={cn("transition-transform", open && "rotate-180")}
                />
            </Combobox.Trigger>
        </div>
        <Select.Content class="max-h-55 w-(--bits-combobox-anchor-width)">
            {#each shown as option (option.value)}
                <MultiSelectOption value={option.value} label={option.label} />
            {/each}
        </Select.Content>
    </Combobox.Root>
    {#if invalidText}
        <p id={helperId} class="text-helper-text-01 text-text-error">
            {invalidText}
        </p>
    {:else if helperText}
        <p id={helperId} class="text-helper-text-01 text-text-helper">
            {helperText}
        </p>
    {/if}
</div>
