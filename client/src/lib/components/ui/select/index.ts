import { Select as SelectPrimitive } from "bits-ui";

import Content from "./select-content.svelte";
import Item from "./select-item.svelte";
import Field from "./select-field.svelte";
import Trigger from "./select-trigger.svelte";

const Root = SelectPrimitive.Root;

export {
    Content,
    Field,
    Item,
    Root,
    Trigger,
    //
    Root as Select,
    Content as SelectContent,
    Field as SelectField,
    Item as SelectItem,
    Trigger as SelectTrigger,
};
