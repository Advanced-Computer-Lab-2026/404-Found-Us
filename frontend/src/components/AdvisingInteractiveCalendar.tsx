import { Alert, Badge, Box, Button, Group, Paper, Stack, Text } from "@mantine/core";
import type { AdvisingCourseSlots, AdvisingOfferingSlot, AdvisingSchedule } from "../api/advisingSchedules.ts";

type Course = { course: string; courseCode: string; courseName: string; creditHours: number };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const types = ["Lecture", "Tutorial", "Lab"] as const;
const toMinutes = (time: string) => { const [hour, minute] = time.split(":").map(Number); return hour * 60 + minute; };
const overlaps = (a: AdvisingOfferingSlot, b: AdvisingOfferingSlot) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

export function AdvisingInteractiveCalendar({ schedule, catalogue, courses, activeCourse, onSlotClick, onAssignedClick, busy, message }: {
    schedule: AdvisingSchedule; catalogue: Record<string, AdvisingCourseSlots>; courses: Course[]; activeCourse: Course | null;
    onSlotClick(slot: AdvisingOfferingSlot): void; onAssignedClick(slotId: string): void; busy?: boolean; message?: string | null;
}) {
    const activeData = activeCourse ? catalogue[activeCourse.course] : undefined;
    const assigned = schedule.selectedSlots.flatMap((entry) => {
        const data = catalogue[entry.course]; const slot = data?.offering.slots.find((item) => item.id === entry.slotId); const course = courses.find((item) => item.course === entry.course);
        return slot && course ? [{ entry, slot, course }] : [];
    });
    const candidates = !activeCourse || !activeData ? [] : activeData.offering.slots.filter((slot) => {
        const required = activeData.course.requiredSessionCounts?.[slot.type] ?? (activeData.course.requiredSessionTypes.includes(slot.type) ? 1 : 0);
        const selected = assigned.filter((item) => item.entry.course === activeCourse.course && item.slot.type === slot.type).length;
        const isSelected = assigned.some((item) => item.entry.slotId === slot.id);
        return required > 0 && (isSelected || selected < required);
    });
    const all = [...assigned.map((item) => ({ ...item, state: "assigned" as const })), ...candidates.filter((slot) => !assigned.some((item) => item.entry.slotId === slot.id)).map((slot) => ({ slot, course: activeCourse!, state: "candidate" as const }))];
    return <Stack gap="sm"><Group gap="md"><Badge color="blue">Assigned</Badge><Badge variant="outline" color="violet">Available slot</Badge><Badge color="red">Full / conflict</Badge><Text size="sm" c="dimmed">Select a course, then click an available calendar session.</Text></Group>{message && <Alert color="red">{message}</Alert>}<Box style={{ overflowX: "auto" }}><Box style={{ display: "grid", gridTemplateColumns: "58px repeat(5, minmax(145px, 1fr))", minWidth: 790 }}><Box />{DAYS.map((day) => <Text key={day} ta="center" fw={600} py="xs">{day}</Text>)}<Box pos="relative" h={720}>{Array.from({ length: 10 }, (_, i) => <Text key={i} size="xs" c="dimmed" pos="absolute" top={i * 72 - 7} right={6}>{`${String(i + 8).padStart(2, "0")}:00`}</Text>)}</Box>{DAYS.map((day) => <Box key={day} pos="relative" h={720} style={{ borderLeft: "1px solid var(--mantine-color-gray-3)", borderTop: "1px solid var(--mantine-color-gray-3)", backgroundImage: "repeating-linear-gradient(to bottom, transparent 0, transparent 71px, var(--mantine-color-gray-2) 72px)" }}>{all.filter((item) => item.slot.day === day).map((item, index) => { const top = ((toMinutes(item.slot.startTime) - 480) / 60) * 72; const height = Math.max(46, ((toMinutes(item.slot.endTime) - toMinutes(item.slot.startTime)) / 60) * 72 - 4); const full = item.state === "candidate" && item.slot.remainingCapacity <= 0; const conflict = item.state === "candidate" && assigned.some((existing) => existing.entry.course !== activeCourse?.course && overlaps(existing.slot, item.slot)); const disabled = full || conflict || busy; return <Paper key={`${item.slot.id}-${index}`} withBorder pos="absolute" top={top + 2} left={4} right={4} p={6} radius="sm" style={{ height, overflow: "hidden", borderStyle: item.state === "candidate" ? "dashed" : "solid", borderColor: full || conflict ? "var(--mantine-color-red-5)" : item.state === "candidate" ? "var(--mantine-color-violet-5)" : "var(--mantine-color-blue-5)", background: full || conflict ? "var(--mantine-color-red-0)" : item.state === "candidate" ? "var(--mantine-color-violet-0)" : "var(--mantine-color-blue-0)", cursor: disabled ? "not-allowed" : "pointer" }} onClick={() => !disabled && (item.state === "assigned" ? onAssignedClick(item.slot.id) : onSlotClick(item.slot))}><Text size="xs" fw={700}>{item.course.courseCode} · {item.slot.type}</Text><Text size="xs">{item.slot.groupNumber} · {item.slot.room}</Text><Text size="xs">{item.slot.startTime}–{item.slot.endTime}</Text>{item.state === "candidate" && <Text size="xs" fw={600}>{full ? "Full" : conflict ? "Conflicts" : `${item.slot.remainingCapacity} seats left`}</Text>}</Paper>; })}</Box>)}</Box></Box></Stack>;
}
