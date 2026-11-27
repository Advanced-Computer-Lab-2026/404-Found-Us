import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Box,
    Button,
    Divider,
    Group,
    Radio,
    Stack,
    // Table,
    Text,
    Textarea,
} from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import {
    approveSlotChangeRequest,
    getSlotAlternatives,
    rejectSlotChangeRequest,
    type SlotComparison,
    type SlotOption,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import { errorMessage } from "../utils/errors.ts";
import { LoadingState } from "./ui/PageStates.tsx";
import { Paged } from "./ui/Paged.tsx";

/** "Tutorial 2", "Lab 1", "Lecture group 1": the session and its number. */
function sessionLabel(sessionType: string, number: number | string | undefined): string {
    const name =
        sessionType === "lecture" ? "Lecture group" : sessionType === "lab" ? "Lab" : "Tutorial";
    return number === undefined ? name : `${name} ${number}`;
}

/**
 * Req 47: compare the student's current slot with the other slots of the same
 * component, their remaining seats and clashes with the student's timetable.
 * Req 48: approve onto one exact slot, or reject, with an optional note.
 */
export function SlotChangeDecisionPanel({
    request,
    onDecided,
    onSelect,
}: {
    request: StaffSlotChangeRequest;
    onDecided: (request: StaffSlotChangeRequest) => void;
    /** Told which alternative is picked (or none), so a timetable can preview it. */
    onSelect?: (slot: SlotOption | null) => void;
}) {
    const [comparison, setComparison] = useState<SlotComparison | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [message, setMessage] = useState("");
    const [sending, setSending] = useState<"approve" | "reject" | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let cancelled = false;
        getSlotAlternatives(request.id)
            .then((result) => {
                if (!cancelled) setComparison(result);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [request.id, reloadKey]);

    function choose(slotId: string | null) {
        setSelected(slotId);
        onSelect?.(comparison?.alternatives.find((slot) => slot.slotId === slotId) ?? null);
    }

    async function decide(decision: "approve" | "reject") {
        if (decision === "approve" && !selected) {
            setError("Choose the replacement slot first");
            return;
        }

        setSending(decision);
        setError(null);
        try {
            const note = message.trim() || undefined;
            const result =
                decision === "approve"
                    ? await approveSlotChangeRequest(request.id, {
                          replacementSlotId: selected!,
                          message: note,
                      })
                    : await rejectSlotChangeRequest(request.id, { message: note });
            onDecided(result.request);
        } catch (err) {
            setError(errorMessage(err));
            // Seats or the schedule may have changed; show the latest numbers.
            choose(null);
            setReloadKey((key) => key + 1);
        } finally {
            setSending(null);
        }
    }

    const current = comparison?.current;

    return (
        <Stack gap={12}>
            <Divider label="Compare and decide" labelPosition="left" />

            {!comparison && !error && (
                <LoadingState variant="list" rows={3} />
            )}
            {comparison?.warning && <Alert color="orange">{comparison.warning}</Alert>}

            {comparison && current && !comparison.warning && (
                <>
                    {/* <Text fz="sm">
                        <b>Current:</b> {current.day} {current.startTime}-{current.endTime} · Group{" "}
                        {current.groupNumber} · {current.location}
                        {current.seatsRemaining !== null &&
                            ` · ${current.seatsRemaining} seats left`}
                    </Text> */}
                    <div>
                        <Text fz="xxs" fw={600} c="gray.7" tt="uppercase" lts={0.5}>
                            Current
                        </Text>
                        <Text fz="sm" fw={600}>
                            {current.day} {current.startTime}–{current.endTime}
                        </Text>
                        <Text fz="xs" c="gray.7">
                            {sessionLabel(request.sessionType, current.groupNumber)} ·{" "}
                            {current.location}
                            {current.seatsRemaining !== null &&
                                ` · ${current.seatsRemaining} seats left`}
                        </Text>
                    </div>

                    {comparison.alternatives.length === 0 ? (
                        <Text c="dimmed" fz="sm">
                            There is no other {request.sessionType} slot for {request.courseCode}.
                        </Text>
                    ) : (
                        <Radio.Group value={selected} onChange={choose}>
                            <Paged items={comparison.alternatives} noun="slot">
                                {(shown) => (
                                    // One row per slot: the panel is too narrow for a table.
                                    <Stack gap={0} className="slot-option-list">
                                        {shown.map((slot) => (
                                            <Group
                                                key={slot.slotId}
                                                className="slot-option"
                                                data-disabled={!slot.available || undefined}
                                                wrap="nowrap"
                                                align="flex-start"
                                                gap={10}
                                            >
                                                <Radio
                                                    value={slot.slotId}
                                                    disabled={!slot.available}
                                                    mt={2}
                                                    aria-label={`${slot.day} ${slot.startTime}, ${sessionLabel(request.sessionType, slot.tutorialNumber ?? slot.lectureGroupNumber ?? slot.groupNumber)}`}
                                                />
                                                <Box miw={0} style={{ flex: 1 }}>
                                                    <Text fz="sm" fw={600}>
                                                        {slot.day} {slot.startTime}–{slot.endTime}
                                                    </Text>
                                                    <Text fz="xs" c="gray.7">
                                                        {sessionLabel(
                                                            request.sessionType,
                                                            slot.tutorialNumber ??
                                                                slot.lectureGroupNumber ??
                                                                slot.groupNumber,
                                                        )}{" "}
                                                        · {slot.location}
                                                    </Text>
                                                    {slot.clashes.length === 0 ? (
                                                        <Text fz="xs" c="green.8">
                                                            No clash
                                                        </Text>
                                                    ) : (
                                                        slot.clashes.map((clash) => (
                                                            <Text
                                                                key={`${clash.courseCode}-${clash.sessionType}-${clash.day}-${clash.startTime}`}
                                                                fz="xs"
                                                                c="red.8"
                                                            >
                                                                Clashes with {clash.courseCode}{" "}
                                                                {clash.sessionType} (
                                                                {clash.day.slice(0, 3)}{" "}
                                                                {clash.startTime})
                                                            </Text>
                                                        ))
                                                    )}
                                                </Box>
                                                <Badge
                                                    variant="light"
                                                    color={slot.seatsRemaining > 0 ? "green" : "red"}
                                                    style={{ flexShrink: 0 }}
                                                >
                                                    {slot.seatsRemaining} / {slot.maxCapacity}
                                                </Badge>
                                            </Group>
                                        ))}
                                    </Stack>
                                )}
                            </Paged>
                        </Radio.Group>
                    )}
                    {/* The table this list replaced:
                    {comparison.alternatives.length === 0 ? (
                        <Text c="dimmed" fz="sm">
                            There is no other {request.sessionType} slot for {request.courseCode}.
                        </Text>
                    ) : (
                        <Radio.Group value={selected} onChange={choose}>
                            <Paged items={comparison.alternatives} noun="slot">
                                {(shown) => (
                                    <Table>
                                        <Table.Thead>
                                            <Table.Tr>
                                                <Table.Th />
                                                <Table.Th>Slot</Table.Th>
                                                <Table.Th>Seats left</Table.Th>
                                                <Table.Th>Timetable</Table.Th>
                                            </Table.Tr>
                                        </Table.Thead>
                                        <Table.Tbody>
                                            {shown.map((slot) => (
                                                <Table.Tr key={slot.slotId}>
                                                    <Table.Td>
                                                        <Radio
                                                            value={slot.slotId}
                                                            disabled={!slot.available}
                                                            aria-label={
                                                                slot.tutorialNumber
                                                                    ? `Tutorial ${slot.tutorialNumber}`
                                                                    : `Lecture Group ${slot.lectureGroupNumber ?? slot.groupNumber}`
                                                            }
                                                        />
                                                    </Table.Td>
                                                    <Table.Td>
                                                        <Text fz="sm" fw={600}>
                                                            {slot.day} {slot.startTime}-{slot.endTime}
                                                        </Text>
                                                        <Text fz="xs" c="dimmed">
                                                            {slot.tutorialNumber
                                                                ? `Tutorial ${slot.tutorialNumber} · Lecture Group ${slot.lectureGroupNumber}`
                                                                : `Lecture Group ${slot.lectureGroupNumber ?? slot.groupNumber}`}{" "}
                                                            · {slot.location}
                                                        </Text>
                                                    </Table.Td>
                                                    <Table.Td>
                                                        <Badge
                                                            variant="light"
                                                            color={
                                                                slot.seatsRemaining > 0 ? "green" : "red"
                                                            }
                                                        >
                                                            {slot.seatsRemaining} / {slot.maxCapacity}
                                                        </Badge>
                                                    </Table.Td>
                                                    <Table.Td>
                                                        {slot.clashes.length === 0 ? (
                                                            <Text fz="xs" c="green">
                                                                No clash
                                                            </Text>
                                                        ) : (
                                                            slot.clashes.map((clash) => (
                                                                <Text
                                                                    key={`${clash.courseCode}-${clash.sessionType}-${clash.day}-${clash.startTime}`}
                                                                    fz="xs"
                                                                    c="red"
                                                                >
                                                                    Clashes with {clash.courseCode}{" "}
                                                                    {clash.sessionType} ({clash.day}{" "}
                                                                    {clash.startTime})
                                                                </Text>
                                                            ))
                                                        )}
                                                    </Table.Td>
                                                </Table.Tr>
                                            ))}
                                        </Table.Tbody>
                                    </Table>
                                )}
                            </Paged>
                        </Radio.Group>
                    )} */}
                </>
            )}

            {error && <Alert color="red">{error}</Alert>}

            <Textarea
                label="Response note (optional)"
                placeholder="Shown to the student with your decision"
                value={message}
                onChange={(event) => setMessage(event.currentTarget.value)}
                maxLength={1000}
                autosize
                minRows={2}
            />

            <Group justify="flex-end">
                <Button
                    variant="light"
                    color="red"
                    leftSection={<IconX size={16} />}
                    loading={sending === "reject"}
                    disabled={sending !== null}
                    onClick={() => void decide("reject")}
                >
                    Reject
                </Button>
                <Button
                    color="green"
                    leftSection={<IconCheck size={16} />}
                    loading={sending === "approve"}
                    disabled={sending !== null || !selected}
                    onClick={() => void decide("approve")}
                >
                    Approve
                </Button>
            </Group>
        </Stack>
    );
}
