import { canSubmit, type StudentRewardTask } from "../../api/rewards.ts";
import { daysUntil, formatDate } from "../../utils/format.ts";

/** Where the student stands on a task, in the order the list puts them. */
export const TASK_STATES = [
    { value: "todo", label: "To do", status: "current" },
    { value: "rejected", label: "Not approved", status: "rejected" },
    { value: "pending", label: "Waiting for review", status: "pending" },
    { value: "approved", label: "Earned", status: "approved" },
] as const;

export function taskState(task: StudentRewardTask) {
    return TASK_STATES.find((state) => state.value === (task.mySubmission?.status ?? "todo"))!;
}

/** When the task closes, in words. */
export function closesText(task: StudentRewardTask): string {
    if (!task.isOpen) return "Closed";
    if (!task.endsAt) return "No end date";
    const days = daysUntil(task.endsAt);
    if (days === null) return formatDate(task.endsAt);
    if (days <= 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days <= 7) return `In ${days} days`;
    return formatDate(task.endsAt);
}

/** Still to do, and closing within three days. */
export function closesSoon(task: StudentRewardTask): boolean {
    return canSubmit(task) && task.endsAt !== null && (daysUntil(task.endsAt) ?? 99) <= 3;
}
