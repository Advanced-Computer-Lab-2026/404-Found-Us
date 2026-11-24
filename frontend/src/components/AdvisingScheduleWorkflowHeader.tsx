import { Fragment, type ReactNode } from "react";
import { Avatar, Box, Group, Text } from "@mantine/core";
import { IconChevronRight } from "@tabler/icons-react";
import { initials } from "../utils/format.ts";
import "./advisingWorkflow.css";

type Step = 1 | 2;

const STEPS: { label: string; value: Step }[] = [
    { label: "Courses", value: 1 },
    { label: "Slots", value: 2 },
];

/** Whose schedule this is and how far it is, on one line. */
export function AdvisingScheduleWorkflowHeader({
    studentId,
    studentName,
    major,
    semester,
    termName,
    step,
    aside,
}: {
    studentId: string;
    studentName?: string;
    major?: string;
    semester?: number;
    termName?: string;
    step: Step;
    /** What else a step keeps at hand, such as the semester plan. */
    aside?: ReactNode;
}) {
    const name = studentName ?? "Advising student";
    const details = [studentId, major, semester !== undefined && `Semester ${semester}`, termName];

    return (
        <Box className="advising-workflow">
            <Group gap={12} wrap="nowrap" miw={0}>
                <Avatar color="brand" radius="xl" size={38} aria-hidden>
                    {initials(name)}
                </Avatar>
                <Box miw={0}>
                    <Text fw={700} lh={1.3}>
                        {name}
                    </Text>
                    <Text fz="xs" c="dimmed">
                        {details.filter(Boolean).join(" · ")}
                    </Text>
                </Box>
            </Group>
            <Group gap={6} wrap="nowrap" role="list" aria-label="Schedule creation steps">
                {STEPS.map((item, index) => (
                    <Fragment key={item.value}>
                        {index > 0 && (
                            <IconChevronRight
                                size={16}
                                color="var(--mantine-color-gray-5)"
                                aria-hidden
                            />
                        )}
                        <Text
                            className="advising-workflow-step"
                            role="listitem"
                            aria-current={item.value === step ? "step" : undefined}
                            fz="sm"
                        >
                            {item.value} · {item.label}
                        </Text>
                    </Fragment>
                ))}
            </Group>
            {aside}
        </Box>
    );
}
