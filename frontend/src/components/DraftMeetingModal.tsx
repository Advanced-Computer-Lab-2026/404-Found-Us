import { useState } from "react";
import { Button, Group, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { ErrorState } from "./ui/index.tsx";
import { ApiError } from "../api/client.ts";
import {
    addScheduleMeeting,
    updateScheduleMeeting,
    type MissingSession,
    type ScheduleMeeting,
    type WeeklySchedule,
} from "../api/schedules.ts";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const START_TIMES = ["08:15", "10:00", "10:30", "12:00", "12:15", "13:45"];
const END_TIMES = ["09:45", "10:15", "11:30", "12:00", "12:30", "13:30", "14:15", "15:15"];

export type DraftMeetingDraft =
    | { mode: "edit"; index: number; meeting: ScheduleMeeting }
    | { mode: "add"; session: MissingSession };

function defaultEnd(sessionType: string, startTime: string): string {
    if (sessionType === "lab") {
        if (startTime === "08:15") return "10:15";
        if (startTime === "10:30") return "12:30";
        if (startTime === "12:15") return "14:15";
        return "10:15";
    }
    if (startTime === "08:15") return "09:45";
    if (startTime === "10:00") return "11:30";
    if (startTime === "12:00") return "13:30";
    if (startTime === "13:45") return "15:15";
    return "11:30";
}

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

export function DraftMeetingModal({
    studentId,
    draft,
    onClose,
    onSaved,
}: {
    studentId: string;
    draft: DraftMeetingDraft;
    onClose: () => void;
    onSaved: (schedule: WeeklySchedule) => void;
}) {
    const sessionType =
        draft.mode === "edit" ? draft.meeting.sessionType : draft.session.sessionType;
    const [day, setDay] = useState(draft.mode === "edit" ? draft.meeting.day : "Wednesday");
    const [startTime, setStartTime] = useState(
        draft.mode === "edit" ? draft.meeting.startTime : sessionType === "lab" ? "08:15" : "10:00",
    );
    const [endTime, setEndTime] = useState(
        draft.mode === "edit"
            ? draft.meeting.endTime
            : defaultEnd(sessionType, sessionType === "lab" ? "08:15" : "10:00"),
    );
    const [location, setLocation] = useState(draft.mode === "edit" ? draft.meeting.location : "");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const title =
        draft.mode === "edit"
            ? `Move ${draft.meeting.courseCode} ${draft.meeting.sessionType}`
            : `Assign ${draft.session.courseCode} ${draft.session.sessionType}`;
    const subtitle = draft.mode === "edit" ? draft.meeting.courseName : draft.session.courseName;

    async function handleSave() {
        if (!location.trim()) {
            setError("Location is required");
            return;
        }

        setSubmitting(true);
        setError(null);
        try {
            const slot = { day, startTime, endTime, location: location.trim() };
            const schedule =
                draft.mode === "edit"
                    ? await updateScheduleMeeting(studentId, draft.index, slot)
                    : await addScheduleMeeting(studentId, {
                          ...slot,
                          courseCode: draft.session.courseCode,
                          sessionType: draft.session.sessionType,
                      });
            onSaved(schedule);
            onClose();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Modal opened onClose={onClose} title={title}>
            <Stack gap={14}>
                <Text fz={13} c="var(--app-text-muted)">
                    {subtitle}
                </Text>
                {error && <ErrorState message={error} />}
                <Select
                    label="Day"
                    data={DAYS}
                    value={day}
                    onChange={(value) => {
                        if (value) setDay(value);
                    }}
                    allowDeselect={false}
                />
                <Group grow>
                    <Select
                        label="Starts"
                        data={START_TIMES}
                        value={startTime}
                        onChange={(value) => {
                            if (!value) return;
                            setStartTime(value);
                            setEndTime(defaultEnd(sessionType ?? "lecture", value));
                        }}
                        allowDeselect={false}
                    />
                    <Select
                        label="Ends"
                        data={END_TIMES}
                        value={endTime}
                        onChange={(value) => {
                            if (value) setEndTime(value);
                        }}
                        allowDeselect={false}
                    />
                </Group>
                <TextInput
                    label="Location"
                    placeholder="H4 or B3.104"
                    value={location}
                    onChange={(event) => setLocation(event.currentTarget.value)}
                />
                <Group justify="flex-end">
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        variant="filled"
                        color="brand"
                        loading={submitting}
                        onClick={() => void handleSave()}
                    >
                        Save timeslot
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
