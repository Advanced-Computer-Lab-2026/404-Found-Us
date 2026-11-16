import { Avatar, Group, Text } from "@mantine/core";
import { Field, PageBack, Panel } from "./ui/index.tsx";

type Step = 1 | 2 | 3;

/*
 * Top of every advising-schedule step: the back link and the student/term
 * summary. The page title and the Courses / Slots / Review progress ribbon are
 * rendered by the shared layout, so they are not repeated here.
 */
export function AdvisingScheduleWorkflowHeader({
    studentId,
    studentName,
    major,
    semester,
    termName,
    backTo,
}: {
    studentId: string;
    studentName?: string;
    major?: string;
    semester?: number;
    termName?: string;
    step: Step;
    backTo: string;
}) {
    const name = studentName ?? "Advising student";
    const initials = name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase();

    return (
        <>
            <PageBack to={backTo} label="Back" />
            <Panel>
                <Group justify="space-between" gap="md" wrap="wrap">
                    <Group gap="sm" wrap="nowrap" miw={0}>
                        <Avatar color="brand" radius="xl" size={40}>
                            {initials}
                        </Avatar>
                        <div style={{ minWidth: 0 }}>
                            <Text fw={650} fz={15} truncate>
                                {name}
                            </Text>
                            <Text fz={13} c="dimmed" truncate>
                                {studentId}
                                {major ? ` · ${major}` : ""}
                            </Text>
                        </div>
                    </Group>
                    <Group gap={32} wrap="wrap">
                        {semester !== undefined && <Field label="Current semester">Semester {semester}</Field>}
                        {termName && <Field label="Academic term">{termName}</Field>}
                    </Group>
                </Group>
            </Panel>
        </>
    );
}
