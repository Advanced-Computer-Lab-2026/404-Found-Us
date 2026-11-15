
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Group,
    Loader,
    Paper,
    MultiSelect,
    SegmentedControl,
    Stack,
    Text,
} from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { getActiveTerm } from "../api/terms.ts";
import {
    getExtraHoursOptions,
    getDraftExtraHoursRequest,
    type DraftExtraHoursRequest,
    requestExtraHours,
    type ExtraHoursOptions,
    type ExtraHoursRequest,
} from "../api/extraHours.ts";
import { useAuth } from "../context/AuthContext.tsx";

type ExtraHoursRequestType =
    | "regular"
    | "bachelor_project_companions";

export function ExtraHoursRequestPage() {
    const { studentId } = useParams();
    const [params] = useSearchParams();

    const termParam = params.get("termId");
    const courseParam = params.get("courseId");

    const { user } = useAuth();

    const [requestType, setRequestType] =
        useState<ExtraHoursRequestType>("regular");

    const [options, setOptions] =
        useState<ExtraHoursOptions | null>(null);

    const [pendingRequest, setPendingRequest] =
        useState<DraftExtraHoursRequest | null>(null);

    const [termId, setTermId] = useState<string | null>(null);

    const [ids, setIds] = useState<string[]>(
        courseParam ? [courseParam] : [],
    );

    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const [result, setResult] =
        useState<ExtraHoursRequest | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                setError(null);
                setOptions(null);
                setPendingRequest(null);
                setIds([]);

                const term =
                    termParam || (await getActiveTerm())?._id;

                if (!term || !studentId) {
                    throw new Error(
                        "An active term and student are required.",
                    );
                }

                const [data, status] = await Promise.all([
                    getExtraHoursOptions(
                        studentId,
                        term,
                        requestType,
                    ),
                    getDraftExtraHoursRequest(studentId, term),
                ]);

                if (!cancelled) {
                    setOptions(data);
                    setPendingRequest(status.request);
                    setTermId(term);

                    // Preserve a course passed in the URL only
                    // if it is eligible for the selected request type.
                    if (
                        courseParam &&
                        data.courses.some(
                            (course) => course._id === courseParam,
                        )
                    ) {
                        setIds([courseParam]);
                    }
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load request options.",
                    );
                }
            }
        }

        if (user?.role === "Advisor") {
            void load();
        }

        return () => {
            cancelled = true;
        };
    }, [
        studentId,
        termParam,
        user?.role,
        requestType,
        courseParam,
    ]);

    const selected =
        options?.courses.filter((course) =>
            ids.includes(course._id),
        ) ?? [];

    const addedHours = selected.reduce(
        (sum, course) => sum + course.creditHours,
        0,
    );

    const total =
        (options?.selectedHours ?? 0) + addedHours;

    const availableHours = Math.max(
        0,
        (options?.allowance ?? 0) -
            (options?.selectedHours ?? 0),
    );

    const lines = selected.map((course, index) => {
        const previousHours = selected
            .slice(0, index)
            .reduce(
                (sum, item) => sum + item.creditHours,
                0,
            );

        const extra = Math.max(
            0,
            course.creditHours -
                Math.max(0, availableHours - previousHours),
        );

        const rate =
            course.status === "Failed" ? 1000 : 800;

        return {
            ...course,
            extra,
            rate,
            cost: extra * rate,
        };
    });

    const extraHours = lines.reduce(
        (sum, course) => sum + course.extra,
        0,
    );

    const cost = lines.reduce(
        (sum, course) => sum + course.cost,
        0,
    );

    const schedulePath =
        `/advising-students/${encodeURIComponent(
            studentId ?? "",
        )}/advising-schedule/courses${
            termId
                ? `?termId=${encodeURIComponent(termId)}`
                : ""
        }`;

    async function submit() {
        if (
            !options ||
            !termId ||
            !selected.length ||
            total > options.maximum ||
            pendingRequest
        ) {
            return;
        }

        setSubmitting(true);
        setError(null);

        try {
            const response = await requestExtraHours({
                studentId: options.studentId,
                termId,
                requestType,
                courses: selected.map((course) => ({
                    courseId: course._id,
                })),
            });

            setResult(response.request);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to submit request.",
            );
        } finally {
            setSubmitting(false);
        }
    }

    const isCompanionRequest =
        requestType === "bachelor_project_companions";

    return (
        <Stack gap={24}>
            <AppHeader
                title="Request extra hours"
                subtitle="Submit courses for coordinator approval"
            />

            <Button
                component={Link}
                to={schedulePath}
                variant="subtle"
                w="fit-content"
            >
                Back to course selection
            </Button>

            {user?.role !== "Advisor" ? (
                <Alert color="red">
                    Only the assigned advisor can request extra hours.
                </Alert>
            ) : (
                <>
                    {error && (
                        <Alert
                            color="red"
                            title="Request unavailable"
                        >
                            {error}
                        </Alert>
                    )}

                    {result ? (
                        <Paper p={24} radius="xl">
                            <Stack>
                                <Badge
                                    color="orange"
                                    w="fit-content"
                                >
                                    Pending coordinator review
                                </Badge>

                                <Text fw={600}>
                                    Request submitted:{" "}
                                    {result.totalHours} extra hours ·
                                    EGP {result.totalCost}
                                </Text>

                                <Text c="dimmed">
                                    These courses have not been added
                                    to the draft. Coordinator approval
                                    and payment or confirmed deferral
                                    are required before activation.
                                </Text>

                                <Button
                                    component={Link}
                                    to={schedulePath}
                                    w="fit-content"
                                >
                                    Return to draft
                                </Button>
                            </Stack>
                        </Paper>
                    ) : (
                        <>
                            <Paper p={24} radius="xl">
                                <Stack gap={12}>
                                    <Text fw={600}>
                                        Request type
                                    </Text>

                                    <SegmentedControl
                                        fullWidth
                                        value={requestType}
                                        onChange={(value) => {
                                            setRequestType(
                                                value as ExtraHoursRequestType,
                                            );
                                            setIds([]);
                                            setResult(null);
                                        }}
                                        data={[
                                            {
                                                label: "Regular extra hours",
                                                value: "regular",
                                            },
                                            {
                                                label: "Bachelor Project companions",
                                                value: "bachelor_project_companions",
                                            },
                                        ]}
                                    />

                                    {isCompanionRequest ? (
                                        <Alert color="blue">
                                            Select courses to take
                                            alongside the Bachelor
                                            Project. You may select
                                            at most 2 core courses and
                                            2 humanities courses.
                                            Humanities include German,
                                            Seminar, Introduction to
                                            Management, and Project
                                            Management.
                                        </Alert>
                                    ) : (
                                        <Text
                                            fz={13}
                                            c="dimmed"
                                        >
                                            Request approval for
                                            regular courses that
                                            exceed the draft's
                                            credit-hour allowance.
                                        </Text>
                                    )}
                                </Stack>
                            </Paper>

                            {options ? (
                                <Paper p={24} radius="xl">
                                    <Stack gap={20}>
                                        <Group gap={30}>
                                            <Text>
                                                Draft:{" "}
                                                <b>
                                                    {options.selectedHours} h
                                                </b>
                                            </Text>

                                            <Text>
                                                Standard allowance:{" "}
                                                <b>
                                                    {options.allowance} h
                                                </b>
                                            </Text>

                                            <Text>
                                                Maximum:{" "}
                                                <b>
                                                    {options.maximum} h
                                                </b>
                                            </Text>
                                        </Group>

                                        <Text
                                            fz={13}
                                            c="dimmed"
                                        >
                                            {options.graduatingWithinYear
                                                ? "Curriculum projection: remaining courses fit within one year, based on prerequisites and offering seasons. Maximum 34 hours."
                                                : "Graduation within one year is not established by the curriculum projection. The limit is the standard allowance plus 3 hours, capped at 34."}
                                        </Text>

                                        {pendingRequest ? (
                                            <Alert color="blue">
                                                An extra-hours request
                                                for this term is already{" "}
                                                {pendingRequest.status.toLowerCase()}.
                                                You cannot submit another
                                                request.
                                            </Alert>
                                        ) : (
                                            <>
                                                <MultiSelect
                                                    label={
                                                        isCompanionRequest
                                                            ? "Bachelor Project companion courses"
                                                            : "Courses requiring extra hours"
                                                    }
                                                    description={
                                                        isCompanionRequest
                                                            ? "Choose eligible courses to take with the Bachelor Project. The backend will enforce the 2-core and 2-humanities limits."
                                                            : "Already selected courses are excluded. Course hours and the excess above your allowance are calculated automatically."
                                                    }
                                                    placeholder={
                                                        options.courses.length
                                                            ? "Select eligible courses"
                                                            : "No eligible courses available"
                                                    }
                                                    searchable
                                                    clearable
                                                    value={ids}
                                                    onChange={setIds}
                                                    data={options.courses.map(
                                                        (course) => ({
                                                            value: course._id,
                                                            label:
                                                                `${course.courseCode} — ${course.courseName} ` +
                                                                `(${course.creditHours} h) · ${course.status}`,
                                                        }),
                                                    )}
                                                />

                                                {lines.map((line) => (
                                                    <Paper
                                                        key={line._id}
                                                        p={18}
                                                        radius="md"
                                                        bg="brand.0"
                                                    >
                                                        <Stack gap={6}>
                                                            <Text fw={600}>
                                                                {line.courseCode} ·{" "}
                                                                {line.creditHours}{" "}
                                                                course hours
                                                            </Text>

                                                            <Text fz={14}>
                                                                {line.creditHours -
                                                                    line.extra}{" "}
                                                                h within allowance +{" "}
                                                                {line.extra} extra h ×
                                                                EGP {line.rate} = EGP{" "}
                                                                {line.cost}
                                                            </Text>
                                                        </Stack>
                                                    </Paper>
                                                ))}

                                                {!!selected.length && (
                                                    <Text fw={600}>
                                                        Total after request:{" "}
                                                        {total} h · Extra hours:{" "}
                                                        {extraHours} · EGP {cost}
                                                    </Text>
                                                )}

                                                <Text
                                                    fz={13}
                                                    c="dimmed"
                                                >
                                                    Submitting sends the
                                                    request to the coordinator.
                                                    It does not immediately
                                                    add courses or take payment.
                                                </Text>

                                                <Button
                                                    w="fit-content"
                                                    loading={submitting}
                                                    disabled={
                                                        !selected.length ||
                                                        total > options.maximum
                                                    }
                                                    onClick={() =>
                                                        void submit()
                                                    }
                                                >
                                                    Submit for coordinator review
                                                </Button>
                                            </>
                                        )}
                                    </Stack>
                                </Paper>
                            ) : (
                                !error && (
                                    <Loader color="brand" />
                                )
                            )}
                        </>
                    )}
                </>
            )}
        </Stack>
    );
}
