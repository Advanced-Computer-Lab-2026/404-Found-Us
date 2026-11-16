import { useEffect, useState } from "react";
import { Badge, Button, Group, Modal, Stack, Table, Text } from "@mantine/core";
import type { AdvisingSchedule, AdvisingOfferingSlot } from "../api/advisingSchedules.ts";
import {
    assignAdvisingSlot,
    changeAdvisingSlot,
    getAdvisingCourseSlots,
    removeAdvisingSlot,
} from "../api/advisingSchedules.ts";
import { ErrorState, LoadingState, TableFrame } from "./ui/index.tsx";

interface Props {
    studentId: string;
    termId: string;
    schedule: AdvisingSchedule;
    course: { course: string; courseCode: string; courseName: string };
    disabled?: boolean;
    onUpdated(schedule: AdvisingSchedule): void;
}

export function AdvisingSlotManager({
    studentId,
    termId,
    schedule,
    course,
    disabled,
    onUpdated,
}: Props) {
    const [opened, setOpened] = useState(false);
    const [slots, setSlots] = useState<{
        offeringId: string;
        required: string[];
        slots: AdvisingOfferingSlot[];
    } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState<string | null>(null);
    const assigned = schedule.selectedSlots.filter((slot) => slot.course === course.course);

    useEffect(() => {
        if (!opened) return;
        let cancelled = false;
        setError(null);
        setSlots(null);
        void getAdvisingCourseSlots(studentId, termId, course.course)
            .then((result) => {
                if (!cancelled)
                    setSlots({
                        offeringId: result.offering._id,
                        required: result.course.requiredSessionTypes,
                        slots: result.offering.slots,
                    });
            })
            .catch((reason: unknown) => {
                if (!cancelled)
                    setError(reason instanceof Error ? reason.message : "Unable to load slots.");
            });
        return () => {
            cancelled = true;
        };
    }, [opened, studentId, termId, course.course, schedule.updatedAt]);

    async function mutate(slot: AdvisingOfferingSlot, oldSlotId?: string) {
        if (!slots || pending) return;
        setPending(slot.id);
        setError(null);
        try {
            const payload = {
                termId,
                courseId: course.course,
                offeringId: slots.offeringId,
                slotId: slot.id,
            };
            onUpdated(
                oldSlotId
                    ? await changeAdvisingSlot(studentId, oldSlotId, payload)
                    : await assignAdvisingSlot(studentId, payload),
            );
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Slot update failed.");
        } finally {
            setPending(null);
        }
    }
    async function remove(oldSlotId: string) {
        if (pending) return;
        setPending(oldSlotId);
        setError(null);
        try {
            onUpdated(await removeAdvisingSlot(studentId, oldSlotId, termId, course.course));
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Slot removal failed.");
        } finally {
            setPending(null);
        }
    }

    return (
        <>
            <Button
                size="compact-xs"
                variant="light"
                onClick={() => setOpened(true)}
                disabled={disabled}
            >
                Manage slots ({assigned.length})
            </Button>
            <Modal
                opened={opened}
                onClose={() => setOpened(false)}
                title={`Slots · ${course.courseCode}`}
                size="xl"
            >
                <Stack gap="md">
                    <Text fz={13} c="dimmed">
                        Required session types: {slots?.required.join(", ") || "loading…"}. Full
                        slots remain visible but cannot be selected.
                    </Text>
                    {error && <ErrorState message={error} />}
                    {!slots ? (
                        <LoadingState label="Loading slots…" />
                    ) : (
                        <TableFrame>
                            <Table className="ui-table">
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Type</Table.Th>
                                        <Table.Th>Group</Table.Th>
                                        <Table.Th>Time / room</Table.Th>
                                        <Table.Th>Capacity</Table.Th>
                                        <Table.Th>Action</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {slots.slots.map((slot) => {
                                        const current = assigned.find(
                                            (entry) => entry.slotId === slot.id,
                                        );
                                        const sameType = assigned.find(
                                            (entry) =>
                                                slots.slots.find(
                                                    (candidate) => candidate.id === entry.slotId,
                                                )?.type === slot.type,
                                        );
                                        const full = slot.remainingCapacity <= 0 && !current;
                                        return (
                                            <Table.Tr key={slot.id}>
                                                <Table.Td>
                                                    <Badge
                                                        variant="light"
                                                        color={full ? "red" : "brand"}
                                                    >
                                                        {slot.type}
                                                    </Badge>
                                                </Table.Td>
                                                <Table.Td>{slot.groupNumber}</Table.Td>
                                                <Table.Td>
                                                    {slot.day} {slot.startTime}–{slot.endTime}
                                                    <br />
                                                    <Text fz={12} c="dimmed">
                                                        {slot.room}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td>
                                                    {slot.assignedCount}/{slot.maxCapacity}{" "}
                                                    {full ? (
                                                        <Badge
                                                            variant="light"
                                                            color="red"
                                                            size="sm"
                                                        >
                                                            Full
                                                        </Badge>
                                                    ) : (
                                                        <Text span c="dimmed">
                                                            ({slot.remainingCapacity} left)
                                                        </Text>
                                                    )}
                                                </Table.Td>
                                                <Table.Td>
                                                    <Group gap="xs">
                                                        {current ? (
                                                            <Button
                                                                variant="light"
                                                                color="red"
                                                                size="compact-xs"
                                                                loading={pending === slot.id}
                                                                onClick={() => void remove(slot.id)}
                                                            >
                                                                Remove
                                                            </Button>
                                                        ) : (
                                                            <Button
                                                                variant="filled"
                                                                color="brand"
                                                                size="compact-xs"
                                                                loading={pending === slot.id}
                                                                disabled={disabled || full}
                                                                onClick={() =>
                                                                    void mutate(
                                                                        slot,
                                                                        sameType?.slotId,
                                                                    )
                                                                }
                                                            >
                                                                {" "}
                                                                {sameType ? "Change" : "Assign"}
                                                            </Button>
                                                        )}
                                                    </Group>
                                                </Table.Td>
                                            </Table.Tr>
                                        );
                                    })}
                                </Table.Tbody>
                            </Table>
                        </TableFrame>
                    )}
                </Stack>
            </Modal>
        </>
    );
}
