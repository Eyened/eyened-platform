<!--
@component
Plugs today's viewer into the workspace frame: sets the viewer-window context,
loads registrations, renders MainViewer per viewport and StripViewer per strip tile, and hosts the Add images modal.
-->
<script lang="ts">
    import { resolve } from "$app/paths";
    import FormsPanel from "$lib/forms/FormsPanel.svelte";
    import { READY_ATTEMPTED } from "$lib/forms/formContext";
    import {
        formAnnotations,
        formSchemas,
        formSchemasByName,
        subtasks,
    } from "$lib/data/stores.svelte";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import {
        incompleteForms,
        matchForms,
        openImages,
    } from "$lib/forms/formTargets";
    import { taskFormName } from "$lib/forms/taskForm";
    import IncompleteFormsModal from "$lib/tasks/IncompleteFormsModal.svelte";
    import { instances, patients } from "$lib/data";
    import type { RegistrationSet } from "$lib/registration/registrationItem";
    import { collectPatientRegistrationSets } from "$lib/registration/registrationItem";
    import { updateSubTask } from "$lib/data/api";
    import { updateSubTaskComments } from "$lib/data/helpers";
    import { COMMENTS_ID } from "$lib/forms/CommentsField.svelte";
    import { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";
    import { saveTracker } from "$lib/saving/saveTracker.svelte";
    import LeaveSetModal from "$lib/tasks/LeaveSetModal.svelte";
    import HolderControl from "$lib/tasks/HolderControl.svelte";
    import CommentButton from "$lib/tasks/CommentButton.svelte";
    import SetStatusControl from "$lib/tasks/SetStatusControl.svelte";
    import { SetHolder } from "$lib/tasks/holder.svelte";
    import SetStatusTag from "$lib/tasks/SetStatusTag.svelte";
    import {
        parseTaskPanelConfig,
        taskHeaderShows,
    } from "$lib/tasks/taskPanelConfig";
    import type { TaskContext } from "$lib/tasks/TaskContext.svelte";
    import { takeHandoff } from "$lib/tasks/setHandoff";
    import {
        focusSetControl,
        SetNavigation,
    } from "$lib/tasks/setNavigation.svelte";
    import {
        navigateSubtaskIndex,
        TaskNavigation,
    } from "$lib/tasks/taskUtils.svelte";
    import { octPart, viewportTitle } from "$lib/workspace/imageMeta";
    import ImagePlaceholder from "./ImagePlaceholder.svelte";
    import WorkspaceFrame from "$lib/workspace/WorkspaceFrame.svelte";
    import type { TaskHeader } from "$lib/workspace/WorkspaceHeader.svelte";
    import type { Workspace } from "$lib/workspace/workspace.svelte";
    import {
        getAllContexts,
        getContext,
        onMount,
        setContext,
        untrack,
    } from "svelte";
    import { adoptFormWindow } from "$lib/forms/adoptFormWindow";
    import { formWindow } from "$lib/forms/formWindow.svelte";
    import BrowserPicker from "$lib/browser/BrowserPicker.svelte";
    import { imageCount } from "$lib/browser/images";
    import { Checkbox } from "$lib/components/ui/checkbox/index.js";
    import {
        CLIENT_DEFAULTS,
        mergeClientConfig,
    } from "$lib/config/clientDefaults";
    import { addImages, patientConditions, removeImage } from "./addImages";
    import MainViewer from "./MainViewer.svelte";
    import RegistrationItemLoader from "./RegistrationItemLoader.svelte";
    import StripViewer from "./StripViewer.svelte";
    import type { ViewerWindowContext } from "./viewerWindowContext.svelte";
    import { instanceIdFromImageId } from "./viewerViewState";
    import type { SubTaskState } from "../../types/openapi_types";

    interface Props {
        viewerWindowContext: ViewerWindowContext;
    }

    let { viewerWindowContext }: Props = $props();
    const uid = $props.id();
    setContext("viewerWindowContext", viewerWindowContext);
    const registration = viewerWindowContext.registration;

    let registrationSet: RegistrationSet[] = $derived.by(() => {
        const result: RegistrationSet[] = [];
        const patientIds = new Set<number>(
            viewerWindowContext.instanceIds
                .map((id) => instances.get(id)?.patient.id)
                .filter((pid): pid is number => typeof pid === "number"),
        );
        for (const patientId of patientIds) {
            const patient = patients.get(patientId);
            result.push(...collectPatientRegistrationSets(patient?.attrs));
        }
        return result;
    });

    const taskContext = getContext<TaskContext | undefined>("taskContext");
    const workspace = getContext<Workspace>("workspace");
    const globalContext = getContext<GlobalContext>("globalContext");
    // The form window's form sees this page's contexts.
    const contexts = getAllContexts();
    const navigation = taskContext ? new TaskNavigation(taskContext) : null;
    // subTaskIndex is 0-based; people read sets from 1.
    const setNumber = (taskContext?.subTaskIndex ?? 0) + 1;
    // From the set's GET: the index the primary move goes to, or null.
    const nextOpen = $derived(
        taskContext
            ? (subtasks.get(taskContext.subTask.id)?.next_open_index ?? null)
            : null,
    );
    const holder = taskContext
        ? new SetHolder({
              subTaskId: taskContext.subTask.id,
              taskId: taskContext.task.id,
              index: taskContext.subTaskIndex,
              userId: globalContext.user.id,
              tracker: saveTracker,
              focusAfterRace: () => focusSetControl("primary"),
          })
        : null;
    // The set's status saves like any other edit, so ◀ ▶ wait for it.
    const statusSaver = taskContext
        ? new DebouncedSaver<SubTaskState>({
              kind: "status",
              group: "status",
              target: {
                  to: "set control",
                  focus: () => focusSetControl("status"),
              },
              delay: 0,
              send: (state) =>
                  updateSubTask(taskContext.subTask.id, { task_state: state }),
          })
        : null;
    const setNavigation =
        taskContext && statusSaver
            ? new SetNavigation({
                  tracker: saveTracker,
                  status: statusSaver,
                  index: taskContext.subTaskIndex,
                  count: taskContext.task.num_tasks,
                  nextOpen: () => nextOpen,
                  navigate: (index) => {
                      formWindow.leaving(`Loading set ${index + 1}…`);
                      navigateSubtaskIndex(index);
                  },
                  handoff: () => ({
                      selected: workspace.selected,
                      maximised: workspace.maximised,
                  }),
                  focus: focusSetControl,
                  // Read from the stores, so it works with Grading hidden or the column folded.
                  incomplete: () => {
                      const name = taskFormName(
                          taskContext.task.task_definition.config,
                      );
                      const userId = globalContext.user.id;
                      return incompleteForms(
                          matchForms({
                              forms: formAnnotations.values(),
                              images: openImages(
                                  workspace.catalogue,
                                  viewerWindowContext.images,
                              ),
                              schemas: formSchemas,
                              taskSchemaId: name
                                  ? formSchemasByName.get(name)?.id
                                  : undefined,
                              userId,
                              subTaskId: taskContext.subTask.id,
                          }),
                          formSchemas,
                          userId,
                          taskContext.subTask.id,
                      );
                  },
              })
            : null;
    // getAllContexts() above returns this component's own map, so the form window sees this too.
    setContext(READY_ATTEMPTED, () => setNavigation?.readyAttempted ?? false);
    const shows = taskContext
        ? taskHeaderShows(
              parseTaskPanelConfig(taskContext.task.task_definition.config),
          )
        : null;
    // The comment's text and saver live with the page, so closing the box or a failed save loses no words.
    let commentText = $state(taskContext?.subTask.comments ?? "");
    let commentsOpen = $state(false);
    /** Opens the comment box with focus in its text; Esc then goes back to its button. */
    function showComments() {
        if (commentsOpen) {
            document.getElementById(COMMENTS_ID)?.focus();
            return;
        }
        document.querySelector<HTMLElement>("[data-comment-button]")?.focus();
        commentsOpen = true;
    }
    const commentsSaver =
        taskContext && shows?.comments
            ? new DebouncedSaver<string>({
                  kind: "comments",
                  group: "comments",
                  target: {
                      to: "set control",
                      focus: showComments,
                  },
                  delay: 500,
                  send: (text) =>
                      updateSubTaskComments(taskContext.subTask.id, text),
              })
            : null;
    const task: TaskHeader | null = $derived(
        taskContext && navigation && setNavigation && shows && holder
            ? {
                  label: `Set ${setNumber} of ${taskContext.task.num_tasks}`,
                  show: shows,
                  prevDisabled: navigation.prevDisabled,
                  nextDisabled: navigation.nextDisabled,
                  pending: setNavigation.pending,
                  prev: () =>
                      void setNavigation.move("prev", { markReady: false }),
                  next: () =>
                      void setNavigation.move("next", { markReady: false }),
                  overviewHref: resolve("/tasks/[taskid]", {
                      taskid: String(taskContext.task.id),
                  }),
                  tag: shows.status ? statusTag : undefined,
                  holder: holderControl,
                  comment: commentsSaver ? commentButton : undefined,
                  // A set I may change keeps its menu; otherwise only "Go to next set", when an open set follows.
                  status:
                      (shows.status && (holder.canEdit || nextOpen !== null)) ||
                      (shows.goToNext && nextOpen !== null)
                          ? setStatus
                          : undefined,
                  notice: setNavigation.readyNotice,
                  holderNotice: holder.notice,
              }
            : null,
    );

    // The control that left the last set keeps focus here: ▶ when ◀ can't take it.
    // Read once per page; the frame reopens Grading from it below md.
    const handoff = takeHandoff();
    onMount(() => {
        const control = handoff?.control;
        if (!control || !navigation) return;
        focusSetControl(
            control === "prev" && navigation.prevDisabled ? "next" : control,
        );
    });

    // After a page load the hand-back gives the form window to this page; it fills once the set has loaded.
    let adopting: Window | null = $state.raw(null);
    onMount(() => {
        window.adoptFormWindow = (win) => (adopting = win);
        return () => {
            delete window.adoptFormWindow;
            // Left without a page load (an in-app link): no live form stays tied to this viewer.
            formWindow.release();
        };
    });
    $effect(() => {
        const win = adopting;
        if (!win) return;
        // The grader opened a form while the set loaded; that one stays.
        if (win.document.documentElement.dataset.mounted) {
            adopting = null;
            return;
        }
        if (!workspace.loaded) return;
        // The selected viewport's viewer must be up, so the form's point fields get it; a failed image never comes.
        const selectedId = workspace.slots[workspace.selected]?.imageId;
        if (
            selectedId &&
            !viewerWindowContext.failed.has(selectedId) &&
            !workspace.handleAt(workspace.selected)?.layers
        )
            return;
        adopting = null;
        untrack(() =>
            adoptFormWindow(win, {
                workspace,
                // From metadata: a form about an image still loading gets its target.
                images: workspace.catalogue.flatMap((imageId) => {
                    const instance = instanceFor(imageId);
                    return instance ? [{ imageId, instance }] : [];
                }),
                userId: globalContext.user.id,
                subTaskId: taskContext?.subTask.id,
                canEdit: (form) => globalContext.canEdit(form),
                contexts,
            }),
        );
    });

    let browserOpen = $state(false);
    // Each opening starts from the task's setting.
    const saveLinksDefault = mergeClientConfig(
        CLIENT_DEFAULTS,
        taskContext?.task.task_definition.config,
    ).update_subtask_image_links;
    let saveLinks = $state(saveLinksDefault);

    // The images open when the picker opened, kept fixed while it is open.
    let opened = $state<string[]>([]);

    function openAddImages() {
        opened = viewerWindowContext.instanceIds.slice();
        saveLinks = saveLinksDefault;
        browserOpen = true;
    }

    /** "set 12's images" when the task saves them and this image is one; null when Remove changes only the window. */
    function unlinksFrom(imageId: string): string | null {
        if (!taskContext || !saveLinksDefault) return null;
        const id = instanceIdFromImageId(imageId);
        return subtasks
            .get(taskContext.subTask.id)
            ?.images.some((image) => String(image.id) === id)
            ? `set ${setNumber}'s images`
            : null;
    }

    function titleFor(imageId: string) {
        const instance = instanceFor(imageId);
        return instance
            ? {
                  ...viewportTitle(instance, {
                      oct: octPart(imageId, (id) =>
                          workspace.catalogue.includes(id),
                      ),
                  }),
                  twin: viewerWindowContext.twins.get(imageId) ?? "",
              }
            : null;
    }

    function instanceFor(imageId: string) {
        return instances.get(instanceIdFromImageId(imageId)) ?? null;
    }
</script>

{#snippet statusTag()}
    {#if taskContext}
        <SetStatusTag subTaskId={taskContext.subTask.id} />
    {/if}
{/snippet}

{#snippet setStatus(layout: "header" | "stacked")}
    {#if taskContext && setNavigation && statusSaver && shows && holder}
        <SetStatusControl
            subTaskId={taskContext.subTask.id}
            index={taskContext.subTaskIndex}
            showStatus={shows.status}
            navigation={setNavigation}
            status={statusSaver}
            {holder}
            {layout}
        />
    {/if}
{/snippet}

{#snippet commentButton()}
    {#if taskContext && commentsSaver}
        <CommentButton
            {setNumber}
            saver={commentsSaver}
            bind:text={commentText}
            bind:open={commentsOpen}
            readonly={!holder?.canEdit}
        />
    {/if}
{/snippet}

{#snippet holderControl()}
    {#if holder && shows}
        <HolderControl {holder} showStatus={shows.status} />
    {/if}
{/snippet}

<!-- Patient attrs first, then form pointset/affine (pointset wins on conflict). -->
<RegistrationItemLoader {registration} {registrationSet} />

<WorkspaceFrame
    {titleFor}
    failed={(id) => viewerWindowContext.failed.has(id)}
    {instanceFor}
    {task}
    startOnGrading={handoff?.reopenPanel === "forms"}
    onaddimages={openAddImages}
    onremoveimage={(imageId) =>
        removeImage(instanceIdFromImageId(imageId), {
            subTaskId:
                taskContext && unlinksFrom(imageId)
                    ? taskContext.subTask.id
                    : null,
            removeInstance: (id) => viewerWindowContext.removeInstance(id),
            rewriteUrl: !taskContext,
        })}
    {unlinksFrom}
    emptyMessage={viewerWindowContext.instanceIds.length === 0
        ? "No images are open. Use Add images… in the Images panel."
        : null}
>
    {#snippet viewer(imageId: string)}
        {@const image = viewerWindowContext.images.get(imageId)}
        {#if image}
            <MainViewer {image} />
        {:else}
            <ImagePlaceholder {imageId} />
        {/if}
    {/snippet}
    {#snippet tile(imageId: string)}
        {@const image = viewerWindowContext.images.get(imageId)}
        {#if image}
            <StripViewer {image} />
        {:else}
            <ImagePlaceholder {imageId} tile />
        {/if}
    {/snippet}
    {#snippet forms(shown)}
        <FormsPanel onshown={shown} />
    {/snippet}
</WorkspaceFrame>

{#if setNavigation?.question}
    <LeaveSetModal
        {setNumber}
        markReady={setNavigation.question.markReady}
        onanswer={(leave) => setNavigation.answerLeave(leave)}
    />
{/if}

{#if setNavigation?.readyQuestion}
    <IncompleteFormsModal
        {setNumber}
        lines={setNavigation.readyQuestion}
        last={nextOpen === null}
        onanswer={(go) => setNavigation.answerReady(go)}
    />
{/if}

{#if browserOpen}
    <BrowserPicker
        bind:open={browserOpen}
        modalHeading="Add images"
        modalLabel={taskContext ? `Set ${setNumber}` : undefined}
        primaryButtonText={(n) =>
            n === 0 ? "Add images" : `Add ${imageCount(n)}`}
        primaryButtonLoadingDescription="Adding images…"
        successDescription="Images added"
        errorTitle={taskContext
            ? `Images for set ${setNumber} could not be saved`
            : "Images could not be added"}
        initialConditions={patientConditions(opened)}
        openIds={opened}
        onConfirm={(ids) =>
            addImages(ids, {
                subTaskId:
                    taskContext && saveLinks ? taskContext.subTask.id : null,
                opened,
                addInstances: (added) =>
                    viewerWindowContext.addInstances(added),
                rewriteUrl: !taskContext,
            })}
    >
        {#snippet top()}
            {#if taskContext}
                <div class="mb-4 flex items-center gap-2">
                    <Checkbox id="{uid}-save-links" bind:checked={saveLinks} />
                    <label
                        for="{uid}-save-links"
                        class="text-body-compact-01 text-text-primary"
                        >Save to the set's images</label
                    >
                </div>
            {/if}
        {/snippet}
    </BrowserPicker>
{/if}
