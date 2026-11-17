import { useState } from "react";
import { Alert, Box, Button, Paper, Stack, Text, Textarea } from "@mantine/core";
import { IconSend } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import type { ScheduleMeeting } from "../api/schedules.ts";
import { requestSlotChange } from "../api/slotChanges.ts";

const NOTE_LIMIT = 500;

const SESSION_LABEL: Record<ScheduleMeeting["sessionType"], string> = {
    lecture: "Lecture",
    tutorial: "Tutorial",
    lab: "Lab",
};

/**
 * Req 40, next to the timetable: the class the student clicked, an optional
 * preference note (a preferred group or day), and Send. The slot itself is not
 * changed; the Advisor or Coordinator picks the replacement.
 */
export function SlotChangePanel({
    meeting,
    deadlineLabel,
    onSent,
}: {
    meeting: ScheduleMeeting | null;
    deadlineLabel: string | null;
    onSent: (meeting: ScheduleMeeting) => void;
}) {
    const [note, setNote] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSend() {
        if (!meeting) {
            setError("Click the class you want to change on your timetable");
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
            onSent(meeting);
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Something went wrong");
        } finally {
            setSending(false);
        }
    }

    return (
        <Paper radius="xl" p={20} className="print-hidden">
            <Stack gap={14}>
                <Text fz={12} fw={700} c="dimmed" tt="uppercase" lts={0.4}>
                    You're changing
                </Text>

                {meeting ? (
                    <Box
                        p="12px 14px"
                        style={{
                            border: "2px solid var(--mantine-color-brand-5)",
                            borderRadius: 16,
                            background: "var(--mantine-color-brand-0)",
                        }}
                    >
                        <Text fz={15} fw={700}>
                            {meeting.courseCode} · {SESSION_LABEL[meeting.sessionType]}
                        </Text>
                        <Text fz={13} c="dimmed" lineClamp={1}>
                            {meeting.courseName}
                        </Text>
                        <Text fz={13} mt={4}>
                            Group {meeting.groupNumber} · {meeting.day} {meeting.startTime}–
                            {meeting.endTime}
                        </Text>
                        <Text fz={12} c="dimmed">
                            {meeting.location}
                            {meeting.instructor ? ` · ${meeting.instructor}` : ""}
                        </Text>
                    </Box>
                ) : (
                    <Box
                        p="16px 14px"
                        style={{
                            border: "1.5px dashed var(--mantine-color-gray-3)",
                            borderRadius: 16,
                        }}
                    >
                        <Text fz={14} c="dimmed" ta="center">
                            Click a lecture, tutorial or lab on your timetable.
                        </Text>
                    </Box>
                )}

                <Textarea
                    label="What would work for you? (optional)"
                    placeholder="For example: group T12, or any slot on Monday"
                    value={note}
                    onChange={(event) => setNote(event.currentTarget.value)}
                    maxLength={NOTE_LIMIT}
                    description={`${note.length}/${NOTE_LIMIT}`}
                    autosize
                    minRows={3}
                />

                <Text fz={12} c="dimmed" bg="gray.0" p="10px 12px" style={{ borderRadius: 12 }}>
                    Your class stays where it is until your advisor approves a new slot. They pick
                    the replacement, and you'll get a notification.
                </Text>

                {error && (
                    <Alert color="red" radius="lg">
                        {error}
                    </Alert>
                )}

                <Button
                    size="md"
                    leftSection={<IconSend size={16} />}
                    loading={sending}
                    disabled={!meeting}
                    onClick={() => void handleSend()}
                >
                    Send request
                </Button>
                {deadlineLabel && (
                    <Text fz={12} c="dimmed" ta="center">
                        Open until {deadlineLabel}
                    </Text>
                )}
            </Stack>
        </Paper>
    );
}
