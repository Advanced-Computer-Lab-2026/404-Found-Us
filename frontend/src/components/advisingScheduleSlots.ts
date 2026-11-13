export const ADVISING_SCHEDULE_SLOTS = [
    { label: "Slot 1", startTime: "08:15", endTime: "09:45" },
    { label: "Slot 2", startTime: "10:00", endTime: "11:30" },
    { label: "Slot 3", startTime: "11:45", endTime: "13:15" },
    { label: "Slot 4", startTime: "13:45", endTime: "15:15" },
    { label: "Slot 5", startTime: "15:45", endTime: "17:15" },
] as const;

export type AdvisingScheduleSlot = (typeof ADVISING_SCHEDULE_SLOTS)[number];

export function findAdvisingScheduleSlot(startTime: string, endTime: string) {
    return ADVISING_SCHEDULE_SLOTS.find(
        (slot) => slot.startTime === startTime && slot.endTime === endTime,
    );
}
