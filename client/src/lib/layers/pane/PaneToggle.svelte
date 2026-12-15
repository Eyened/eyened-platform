<!--
@component
A setting in the Selected pane that applies at once: Carbon's default toggle layout, the label above the switch and its On or Off.
-->
<script lang="ts">
    import * as Field from "$lib/components/ui/field/index.js";
    import { Toggle } from "$lib/components/ui/toggle/index.js";

    let {
        label,
        checked,
        onchange,
    }: {
        label: string;
        checked: boolean;
        onchange: (on: boolean) => void;
    } = $props();
    const id = $props.id();
</script>

<Field.Field orientation="vertical" class="w-auto">
    <Field.Label for={id} class="text-label-01 text-text-secondary"
        >{label}</Field.Label
    >
    <div class="flex items-center gap-2">
        <Toggle {id} stateText bind:checked={() => checked, onchange} />
    </div>
</Field.Field>
