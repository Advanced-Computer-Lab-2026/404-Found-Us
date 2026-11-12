import { useEffect, useState } from "react";
import { useParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Checkbox,
    Group,
    NumberInput,
    Paper,
    Select,
    Stack,
    Text,
} from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { ApiError } from "../api/client.ts";
import { listCourses, type Course } from "../api/courses.ts";
import { getActiveTerm, type Term } from "../api/terms.ts";
import {
    EXTRA_HOURS_STATUS_BADGES,
    requestExtraHours,
    type ExtraHoursRequest,
} from "../api/extraHours.ts";
import { useAuth } from "../context/AuthContext.tsx";

interface CourseLine {
    courseId: string | null;
    hours: number | string;
}

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

// Req 83: an advisor requests extra credit hours for an advising student.
export function ExtraHoursRequestPage() {
    const { user } = useAuth();
    const { studentId } = useParams<{ studentId: string }>();

    const [courses, setCourses] = useState<Course[]>([]);
    const [term, setTerm] = useState<Term | null>(null);
    const [lines, setLines] = useState<CourseLine[]>([{ courseId: null, hours: 1 }]);
    const [graduatingWithinYear, setGraduatingWithinYear] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<ExtraHoursRequest | null>(null);

    useEffect(() => {
        let cancelled = false;
        listCourses()
            .then((list) => {
                if (!cancelled) setCourses(list);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        getActiveTerm()
            .then((active) => {
                if (!cancelled) setTerm(active);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, []);

    function updateLine(index: number, change: Partial<CourseLine>) {
        setLines((current) =>
            current.map((line, i) => (i === index ? { ...line, ...change } : line)),
        );
    }

    function removeLine(index: number) {
        setLines((current) => current.filter((_, i) => i !== index));
    }

    function courseOptions(index: number) {
        const chosen = lines
            .filter((_, i) => i !== index)
            .map((line) => line.courseId);
        return courses
            .filter((course) => !chosen.includes(course._id))
            .map((course) => ({
                value: course._id,
                label: `${course.courseCode} - ${course.courseName} (${course.creditHours} h)`,
            }));
    }

    async function handleSubmit() {
        setError(null);
        setResult(null);

        if (!studentId) {
            setError("No student selected");
            return;
        }
        if (!term) {
            setError("There is no active academic term");
            return;
        }

        const payload: { courseId: string; hours: number }[] = [];
        for (const line of lines) {
            const hours = Number(line.hours);
            if (!line.courseId || !Number.isInteger(hours) || hours < 1) {
                setError("Each line needs a course and a whole number of hours (1 or more)");
                return;
            }
            payload.push({ courseId: line.courseId, hours });
        }

        setSubmitting(true);
        try {
            const { request } = await requestExtraHours({
                studentId,
                termId: term._id,
                graduatingWithinYear,
                courses: payload,
            });
            setResult(request);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSubmitting(false);
        }
    }

    if (user?.role !== "Advisor") {
        return <Alert color="red">Only advisors can request extra hours.</Alert>;
    }

    const badge = result ? EXTRA_HOURS_STATUS_BADGES[result.status] : null;

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Request extra hours"
                subtitle="Choose the courses and hours to request above the student's allowance"
            />

            {error && <Alert color="red">{error}</Alert>}

            {!result && (
                <Paper radius="xl" p={24}>
                    <Stack gap={16}>
                        <Text fz={14} c="dimmed">
                            Term: {term ? term.name : "loading..."}
                        </Text>

                        <Checkbox
                            label="Student is graduating within one year"
                            checked={graduatingWithinYear}
                            onChange={(event) => setGraduatingWithinYear(event.currentTarget.checked)}
                        />

                        {lines.map((line, index) => (
                            <Group key={index} align="flex-end" wrap="nowrap">
                                <Select
                                    label="Course"
                                    placeholder="Select a course"
                                    searchable
                                    style={{ flex: 1 }}
                                    data={courseOptions(index)}
                                    value={line.courseId}
                                    onChange={(value) => updateLine(index, { courseId: value })}
                                />
                                <NumberInput
                                    label="Hours"
                                    min={1}
                                    allowDecimal={false}
                                    w={110}
                                    value={line.hours}
                                    onChange={(value) => updateLine(index, { hours: value })}
                                />
                                {lines.length > 1 && (
                                    <Button
                                        variant="light"
                                        color="red"
                                        onClick={() => removeLine(index)}
                                    >
                                        Remove
                                    </Button>
                                )}
                            </Group>
                        ))}

                        <Group>
                            <Button
                                variant="light"
                                onClick={() =>
                                    setLines((current) => [...current, { courseId: null, hours: 1 }])
                                }
                            >
                                Add another course
                            </Button>
                            <Button loading={submitting} onClick={() => void handleSubmit()}>
                                Submit request
                            </Button>
                        </Group>
                    </Stack>
                </Paper>
            )}

            {result && badge && (
                <Paper radius="xl" p={24}>
                    <Stack gap={10}>
                        <Group justify="space-between">
                            <Text fw={600}>Request sent to the Coordinator</Text>
                            <Badge variant="light" color={badge.color}>
                                {badge.label}
                            </Badge>
                        </Group>

                        {result.courses.map((line) => {
                            const course = courses.find((c) => c._id === line.course);
                            return (
                                <Text key={line.course} fz={14}>
                                    {course?.courseCode ?? line.course}: {line.hours} h ·{" "}
                                    {line.isRepeated ? "repeated" : "new"} course · EGP{" "}
                                    {line.pricePerHour} per hour = EGP {line.subtotal}
                                </Text>
                            );
                        })}

                        <Text fw={600}>
                            Total: {result.totalHours} extra hours · EGP {result.totalCost}
                        </Text>
                        <Text fz={13} c="dimmed">
                            Student allowance {result.eligibilityChecks.allowance} h, total after
                            request {result.eligibilityChecks.totalAfterRequest} h.
                        </Text>

                        <Button
                            variant="light"
                            w="fit-content"
                            onClick={() => {
                                setResult(null);
                                setLines([{ courseId: null, hours: 1 }]);
                            }}
                        >
                            Send another request
                        </Button>
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
}