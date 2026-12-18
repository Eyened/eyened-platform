<!--
@component
"Leave the registration view without saving", asked when the grader leaves a New registration whose create failed: Retry saves it and leaves, Discard leaves without it, Stay (focused, also Esc) keeps the view; Discard loses work, so focus starts on Stay.
-->
<script lang="ts">
    import { Modal } from "$lib/components/ui/modal/index.js";
    import { getContext } from "svelte";
    import type { Workspace } from "./workspace.svelte";

    const workspace = getContext<Workspace>("workspace");
    // Mounted per question, so each one starts open.
    let open = $state(true);
    let answered = false;
    function answer(choice: "retry" | "discard" | "stay") {
        if (answered) return;
        answered = true;
        workspace.answerLeaveView(choice);
    }

    async function retry() {
        const saver = workspace.registrationView?.create?.saver;
        await saver?.flush();
        if (saver?.failed) throw new Error("It still couldn't be saved.");
        answer("retry");
    }
</script>

<Modal
    bind:open
    modalHeading="Leave the registration view without saving"
    primaryButtonText="Retry"
    secondaryButtonText="Stay"
    focusSecondary
    otherButton={{ text: "Discard", onclick: () => answer("discard") }}
    primaryButtonLoadingDescription="Saving…"
    successDescription="Saved"
    errorTitle="Couldn't save the new registration"
    onsubmit={retry}
    onCloseAutoFocus={() => answer("stay")}
>
    <p>
        The new registration couldn't be saved. Retry saves it and leaves;
        Discard leaves without it, and its pairs are lost.
    </p>
</Modal>
