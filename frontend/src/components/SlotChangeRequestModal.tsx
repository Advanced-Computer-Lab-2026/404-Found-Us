import { useState } from "react";
import { Alert, Button, Group, Modal, Select, Stack, Text, Textarea } from "@mantine/core";
import { IconSend } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import type { ScheduleMeeting } from "../api/schedules.ts";
import { requestSlotChange } from "../api/slotChanges.ts";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function meetingKey(meeting: ScheduleMeeting): string {
    return `${meeting.courseCode}|${meeting.sessionType}|${meeting.day}|${meeting.startTime}`;
}

function meetingLabel(meeting: ScheduleMeeting): string {
    return `${meeting.courseCode} ${meeting.sessionType} · ${meeting.day} ${meeting.startTime}-${meeting.endTime} · Group ${meeting.groupNumber}`;
}

/**
 * Req 40: the advising student picks one lecture, tutorial or lab slot from
 * their completed schedule and asks for it to be changed. The slot itself is
 * not changed; the Advisor or Coordinator reviews the request.
 */
export function SlotChangeRequestModal({
    meetings,
    opened,
    onClose,
    onSubmitted,
    initialMeeting,
}: {
    meetings: ScheduleMeeting[];
    opened: boolean;
    onClose: () => void;
    onSubmitted: () => void;
    // Pre-selects the slot when the dialog is opened from that slot on the timetable;
    // the caller remounts the dialog (key) for each opening.
    initialMeeting?: ScheduleMeeting | null;
}) {
    const [selected, setSelected] = useState<string | null>(
        initialMeeting ? meetingKey(initialMeeting) : null,
    );
    const [note, setNote] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function handleClose() {
        setSelected(null);
        setNote("");
        setError(null);
        onClose();
    }

    async function handleSubmit() {
        const meeting = meetings.find((item) => meetingKey(item) === selected);
        if (!meeting) {
            setError("Choose the slot you want to change");
            return;
        }

        setSending(true);
        setError(null);
        try {
            await requestSlotChange({
                courseCode: meeting.courseCode,
                sessionType: meeting.sessionType,
                day: meeting.day,
                startTime: meeting.startTime,
                note: note.trim() || undefined,
            });
            handleClose();
            onSubmitted();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSending(false);
        }
    }

    return (
        <Modal opened={opened} onClose={handleClose} title="Request a slot change" radius="lg">
            <Stack gap={16}>
                <Text fz={13} c="dimmed">
                    Your advisor reviews the request. The slot stays the same until they approve a
                    replacement.
                </Text>

                {error && <Alert color="red">{error}</Alert>}

                <Select
                    label="Slot to change"
                    placeholder="Choose a lecture, tutorial or lab"
                    data={meetings.map((meeting) => ({
                        value: meetingKey(meeting),
                        label: meetingLabel(meeting),
                    }))}
                    value={selected}
                    onChange={setSelected}
                    searchable
                />

                <Textarea
                    label="Preference note (optional)"
                    placeholder="For example: group 3, or any slot on Monday"
                    value={note}
                    onChange={(event) => setNote(event.currentTarget.value)}
                    maxLength={500}
                    autosize
                    minRows={2}
                />

                <Group justify="flex-end">
                    <Button variant="subtle" color="gray" onClick={handleClose}>
                        Cancel
                    </Button>
                    <Button
                        leftSection={<IconSend size={16} />}
                        loading={sending}
                        onClick={() => void handleSubmit()}
                    >
                        Send request
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
