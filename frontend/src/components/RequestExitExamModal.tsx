import { useEffect, useState } from "react";
import { Alert, Button, Group, Loader, Modal, Select, Stack, Text, Textarea } from "@mantine/core";
import { ApiError } from "../api/client.ts";
import {
    getExitExamEligibility,
    requestExitExam,
    type ExitExamEligibility,
} from "../api/exitExams.ts";

/**
 * Req 108: the Advisor picks one of their 8th-semester students and explains
 * why the student's only failed course cannot be placed. Students who do not
 * qualify are listed but disabled, with the reason, so it is clear why.
 */
export function RequestExitExamModal({
    opened,
    onClose,
    onRequested,
}: {
    opened: boolean;
    onClose: () => void;
    onRequested: () => void;
}) {
    const [students, setStudents] = useState<ExitExamEligibility[] | null>(null);
    const [studentId, setStudentId] = useState<string | null>(null);
    const [justification, setJustification] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    // Mounted only while open (see the requests page), so each opening starts
    // fresh and loads the current eligibility.
    useEffect(() => {
        if (!opened) return;
        let cancelled = false;
        getExitExamEligibility()
            .then(({ items }) => {
                if (cancelled) return;
                setStudents(items);
                // Preselect when exactly one student qualifies.
                const eligible = items.filter((item) => item.canRequest);
                setStudentId(eligible.length === 1 ? eligible[0]!.studentId : null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load your students.");
            });
        return () => {
            cancelled = true;
        };
    }, [opened]);

    const selected = students?.find((item) => item.studentId === studentId) ?? null;
    const eligibleCount = students?.filter((item) => item.canRequest).length ?? 0;

    async function handleSend() {
        if (!selected) return;
        setSending(true);
        setError(null);
        try {
            await requestExitExam(selected.studentId, justification.trim());
            setJustification("");
            setStudentId(null);
            onRequested();
            onClose();
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not send the request.");
        } finally {
            setSending(false);
        }
    }

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            title="Request an exit exam"
            centered
            radius="lg"
            size="lg"
            styles={{ title: { fontWeight: 600 } }}
        >
            <Stack gap={16}>
                <Text fz={14} c="dimmed">
                    For an 8th-semester student whose only remaining failed course cannot be
                    repeated before graduation: it is not offered, or has no valid place, in the
                    next Winter, Spring or Summer term.
                </Text>

                {error && <Alert color="red">{error}</Alert>}

                {!students && !error && (
                    <Group justify="center" py={20}>
                        <Loader color="brand" size="sm" />
                    </Group>
                )}

                {students && students.length === 0 && (
                    <Alert color="gray">You have no advising students in their 8th semester.</Alert>
                )}

                {students && students.length > 0 && (
                    <>
                        <Select
                            label="Student"
                            placeholder={
                                eligibleCount === 0
                                    ? "None of your students qualifies right now"
                                    : "Choose a student"
                            }
                            data={students.map((item) => ({
                                value: item.studentId,
                                label: `${item.fullName} · ${item.studentId}${item.canRequest ? "" : " (not eligible)"}`,
                                disabled: !item.canRequest,
                            }))}
                            value={studentId}
                            onChange={setStudentId}
                            searchable
                            allowDeselect={false}
                        />

                        {/* Why the others cannot get one, so nothing looks broken. */}
                        {students.some((item) => !item.canRequest) && (
                            <Stack gap={4}>
                                {students
                                    .filter((item) => !item.canRequest)
                                    .map((item) => (
                                        <Text key={item.studentId} fz={13} c="dimmed">
                                            <Text span fw={600} c="dark.6">
                                                {item.fullName}:
                                            </Text>{" "}
                                            {item.reason}
                                        </Text>
                                    ))}
                            </Stack>
                        )}

                        {selected?.course && (
                            <Alert color="orange" radius="md" title={`${selected.course.courseCode} · ${selected.course.courseName}`}>
                                {selected.reason}
                            </Alert>
                        )}

                        <Textarea
                            label="Why can this course not be placed?"
                            description="Explain the offering, prerequisite or credit-limit problem. At least 10 characters."
                            placeholder="Write your justification"
                            value={justification}
                            onChange={(event) => setJustification(event.currentTarget.value)}
                            autosize
                            minRows={3}
                            maxRows={8}
                            maxLength={2000}
                            disabled={!selected}
                            required
                        />
                    </>
                )}

                <Group justify="flex-end" gap={10}>
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        color="orange"
                        loading={sending}
                        disabled={!selected || justification.trim().length < 10}
                        onClick={() => void handleSend()}
                    >
                        Send request
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
