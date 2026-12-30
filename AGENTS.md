# Daybook

Design for choosing one obligation and acting on it. Follow the Work Board pattern with status navigation, a quiet ranked list and the selected task beside it. Keep deadlines easy to find. Rank Open and Waiting separately using the same rules. Keep the scores and reasons visible in both, alongside the next step or blocker. A table suits dense data comparisons elsewhere. Here it distracted from the task itself.

Open is for actions the user can choose to finish now. Before adding or updating a task, ask what the user could do now to check it off. Keep background observations in history. Schedule a check for when it will be useful even if the result is still pending. Use Waiting when the action itself requires an outside event and name what would unblock it. Rank only after choosing the status.

Write the next step so the user can act without another lookup. For calls, verify the office and number. Give the contact, preparation, question and each likely outcome their own short labeled line. Put the answer the caller might hear first so they can find the right response mid-call.

Group concrete tasks under their long-term goal across all statuses. Only tasks have a rank, status and checkbox. Keep goal names visible in the sidebar, including after the last action is done. At short window heights, make room for goal names before sidebar artwork. Use the same color for a goal and its actions. Reserve Scheduled for tasks with a future start date. A reminder pause alone never defers a task.

Keep the selected task, next action and controls together. Preserve selection, split and scroll on refresh. Keep copy short and use tooltips for secondary context. Keep Daybook visually distinct from Video Manager. Use the active color scheme for all interface surfaces and states. Switching schemes must preserve the workspace.

Use Electron and React with strict TypeScript for the desktop app. Keep the headless task store and CLI independent of the window. Keep code and data updates live in the same window. Preserve the active list, task, focus, scroll positions, divider, theme and undo history across releases. A failed update must leave the working view usable.

Keep the window launcher and preload bridge small. Put data readers and integrations in the reloadable service. Verify that a running window can adopt their changes without restarting.

Use a notebook icon for Dating. Keep date records separate from task exports and link the same actions from the journal, goal and board. Closing an action must leave the date and its debrief intact.

Open the debrief with the selected date. Keep specific moments easy to find under short headings. Separate how the date felt at the time from later outcomes and distinguish shared memories from details of a single outing.

Check the rendered app with a busy list and long titles. Drag both ways through layout changes and inspect the list and details together, including expanded history, short lists and empty states. Use hidden Electron windows and synthetic data. Run bin/test before committing. For local updates, install the tested build with cmake --install build --prefix "$HOME/.local". Leave the open app running.

This repository is public. Never check in real tasks, source excerpts, IDs, private instructions, paths, schedules, logs, credentials or screenshots of user data. Use an isolated DAYBOOK_DIR for tests. Keep personal ranking preferences and integration configuration outside this checkout.
