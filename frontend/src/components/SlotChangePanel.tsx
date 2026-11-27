import { useState } from "react";
import { Alert, Box, Button, Modal, Stack, Text, Textarea } from "@mantine/core";
import { IconSend } from "@tabler/icons-react";
import type { ScheduleMeeting } from "../api/schedules.ts";
import { requestSlotChange } from "../api/slotChanges.ts";
import { errorMessage } from "../utils/errors.ts";

const NOTE_LIMIT = 150;

const SESSION_LABEL: Record<ScheduleMeeting["sessionType"], string> = {
    lecture: "Lecture",
    tutorial: "Tutorial",
    lab: "Lab",
};

/**
 * Req 40, as a pop-up over the timetable: the class the student clicked, an optional
 * preference note (a preferred group or day), and Send. The slot itself is not
 * changed; the Advisor or Coordinator picks the replacement.
 */
export function SlotChangePanel({
    meeting,
    onSent,
    onClose,
}: {
    /** The class to change; the pop-up is open while one is chosen. */
    meeting: ScheduleMeeting | null;
    onSent: (meeting: ScheduleMeeting) => void;
    /** Closing the pop-up (×, Esc or outside) cancels the request. */
    onClose: () => void;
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
            setError(errorMessage(err));
        } finally {
            setSending(false);
        }
    }

    return (
        <Modal
            opened={meeting !== null}
            onClose={() => {
                setNote("");
                setError(null);
                onClose();
            }}
            title="Request a different slot"
            centered
            radius="lg"
            className="print-hidden"
            styles={{
                title: { fontWeight: 600, fontSize: "var(--mantine-font-size-lg)" },
                // A thin line under the title separates it from the class details.
                header: {
                    borderBottom: "1px solid var(--mantine-color-gray-2)",
                    marginBottom: "var(--mantine-spacing-md)",
                },
            }}
        >
            <Stack gap={14}>

                {meeting ? (
                    // The class being changed, as plain text (no card around it).
                    <Box>
                        {/* What, then which session, then when and where. */}
                        <Text fz="sm" fw={700}>
                            {meeting.courseName}{" "}
                            <Text span fz="sm" fw={500} c="dimmed">
                                · {meeting.courseCode}
                            </Text>
                        </Text>
                        <Text fz="sm" mt={2}>
                            {SESSION_LABEL[meeting.sessionType]} · Group {meeting.groupNumber}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            {meeting.day} {meeting.startTime}–{meeting.endTime} · {meeting.location}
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
                        <Text fz="sm" c="dimmed" ta="center">
                            Click a lecture, tutorial or lab on your timetable.
                        </Text>
                    </Box>
                )}

                <Textarea
                    label="What would work for you? (optional)"
                    placeholder="e.g. A Sunday tutorial, or anything after the 2nd slot"
                    value={note}
                    onChange={(event) => setNote(event.currentTarget.value)}
                    maxLength={NOTE_LIMIT}
                    autosize
                    minRows={3}
                />

                <Text fz="xs" c="dimmed">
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
            </Stack>
        </Modal>
    );
}
