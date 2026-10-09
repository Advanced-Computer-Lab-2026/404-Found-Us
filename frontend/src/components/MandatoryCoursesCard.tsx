import { useEffect, useState } from "react";

import {
    Alert,
    Badge,
    Flex,
    Loader,
    Paper,
    Stack,
    ScrollArea,
    Text,
    Box,
} from "@mantine/core";

import { IconAlertCircle } from "@tabler/icons-react";

import {
    getMandatoryCourseCandidates,
    type MandatoryCourseCandidate,
} from "../api/advisors.ts";

/*
 * Failed and unattended courses as mandatory-course candidates (Req 61).
 * Shown on the student details page and reusable on the schedule page.
 */
export function MandatoryCoursesCard({
    studentId,
    compact = false,
}: {
    studentId: string;
    compact?: boolean;
}) {
    const [courses, setCourses] = useState<MandatoryCourseCandidate[]>(
        [],
    );
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                setLoading(true);
                setError(null);

                const data = await getMandatoryCourseCandidates(studentId);

                if (!cancelled) {
                    setCourses(data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load courses.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
        };
    }, [studentId]);

    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Text fz={18} fw={600}>
                Failed &amp; Unattended Courses
            </Text>

            <Text fz={13} fw={700} c="red.7" mt={4} mb={16}>
                Mandatory Courses
            </Text>

            {loading && (
                <Flex justify="center" py={24}>
                    <Loader size="sm" color="brand" />
                </Flex>
            )}

            {error && !loading && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to load courses"
                >
                    {error}
                </Alert>
            )}

            {!loading && !error && courses.length === 0 && (
                <Text fz={14} c="dimmed">
                    No failed or unattended courses.
                </Text>
            )}

            {!loading && !error && courses.length > 0 && (
                <ScrollArea.Autosize mah={360} type="auto">
                    <Stack gap={8} pr={4}>
                        {courses.map((course) => (
                          <Flex
    key={course.courseCode}
    align="center"
    justify="space-between"
    gap={10}
    px={14}
    py={compact ? 8 : 10}
    style={{
        border: "1px solid var(--mantine-color-gray-2)",
        borderRadius: 14,
    }}
>
    {compact ? (
        <>
            <Text
                fz={14}
                fw={600}
                style={{ flexShrink: 0 }}
            >
                {course.courseCode}
            </Text>

            <Text
                fz={13}
                c="dimmed"
                style={{ flex: 1 }}
            >
                {course.courseName} · {course.creditHours} credit hrs
            </Text>

            <Badge
                variant="light"
                radius="xl"
                size="md"
                tt="none"
                fw={500}
                color={course.status === "failed" ? "red" : "orange"}
                style={{ flexShrink: 0 }}
            >
                {course.status === "failed"
                    ? "Failed"
                    : "Unattended"}
            </Badge>
        </>
    ) : (
        <>
            <Box style={{ minWidth: 0 }}>
                <Text fz={14} fw={600}>
                    {course.courseCode}
                </Text>

                <Text fz={13} c="dimmed" mt={2}>
                    {course.courseName} · {course.creditHours} credit hrs
                </Text>
            </Box>

            <Badge
                variant="light"
                radius="xl"
                size="md"
                tt="none"
                fw={500}
                color={course.status === "failed" ? "red" : "orange"}
                style={{ flexShrink: 0 }}
            >
                {course.status === "failed"
                    ? "Failed"
                    : "Unattended"}
            </Badge>
        </>
    )}
</Flex>
                        ))}
                    </Stack>
                </ScrollArea.Autosize>
            )}

            <Text fz={12} c="dimmed" mt={10}>
                Mandatory unless an approved removal applies.
            </Text>
        </Paper>
    );
}