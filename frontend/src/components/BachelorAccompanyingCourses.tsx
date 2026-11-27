import { useState } from "react";
import { Alert, Badge, Button, Checkbox, Group, Stack, Text } from "@mantine/core";
import {
    requestExtraHours,
    type ExtraHoursOptions,
    type DraftExtraHoursRequest,
} from "../api/extraHours.ts";
import { LoadingState } from "./ui/PageStates.tsx";
export function BachelorAccompanyingCourses({
    studentId,
    termId,
    options,
    request,
    loading,
    error,
    readOnly,
    onSubmitted,
}: {
    studentId: string;
    termId: string;
    options: ExtraHoursOptions | null;
    request: DraftExtraHoursRequest | null;
    loading: boolean;
    error: string | null;
    readOnly: boolean;
    onSubmitted: () => Promise<void>;
}) {
    const [ids, setIds] = useState<string[]>([]),
        [saving, setSaving] = useState(false),
        [actionError, setActionError] = useState<string | null>(null),
        [submitted, setSubmitted] = useState(false);
    const selected = options?.courses.filter((c) => ids.includes(c._id)) ?? [];
    const hours = selected.reduce((sum, c) => sum + c.creditHours, 0);
    const requiredCoreCourses = options?.bachelorProject
        ? options.courses.filter(
              (course) =>
                  course.category === "core" &&
                  (course.status === "Failed" || course.status === "Unattended"),
          )
        : [];
    const missingRequiredCoreCourses = request
        ? []
        : requiredCoreCourses.filter((course) => !ids.includes(course._id));
    const cost = selected.reduce(
        (sum, c) => sum + c.creditHours * (c.status === "Failed" ? 1000 : 800),
        0,
    );
    async function submit() {
        if (!selected.length || saving || submitted || request) return;
        setSaving(true);
        setActionError(null);
        try {
            await requestExtraHours({
                studentId,
                termId,
                courses: selected.map((c) => ({ courseId: c._id })),
            });
            setSubmitted(true);
            await onSubmitted();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : "Unable to submit request");
        } finally {
            setSaving(false);
        }
    }
    const shown = request
        ? request.courses.map((c) => ({
              _id: c.id,
              courseCode: c.courseCode,
              courseName: c.courseName,
              creditHours: c.creditHours ?? c.extraHours,
              category: c.category,
              status: "Requested",
          }))
        : (options?.courses ?? []);
    return (
        <div className="course-fill">
            <Text fz="xs" c="dimmed">
                Select up to two core courses and two humanities, then submit one request here. All
                accompanying hours require approval and settlement.
            </Text>
            {request && (
                <Alert
                    py={8}
                    color={request.activated ? "green" : "brand"}
                    title={
                        request.activated
                            ? "Courses active in this schedule"
                            : request.status === "Pending"
                              ? "Awaiting coordinator approval"
                              : "Awaiting settlement"
                    }
                >
                    {request.activated
                        ? "The approved courses are included in your schedule."
                        : "These courses are requested, not yet active. They will be added after successful payment or confirmed deferral. Continue to slots remains locked."}
                </Alert>
            )}
            {(error || actionError) && <Alert color="red">{actionError ?? error}</Alert>}
            <div
                className="course-list course-fill"
                role="region"
                aria-label="Accompanying courses"
                tabIndex={0}
            >
                {loading && !request ? (
                    <LoadingState variant="list" rows={3} />
                ) : (
                    <div className="accompanying-groups">
                        {(["core", "humanities"] as const).map((category) => {
                            const courses = shown.filter((c) => c.category === category);
                            const count = request
                                ? courses.length
                                : selected.filter((c) => c.category === category).length;
                            return (
                                <Stack gap={4} key={category}>
                                    <Group justify="space-between" px={10}>
                                        <Text fw={600} fz="sm">
                                            {category === "core" ? "Core courses" : "Humanities"}
                                        </Text>
                                        <Badge variant="light">
                                            {count} / 2 {request ? "requested" : "chosen"}
                                        </Badge>
                                    </Group>
                                    {category === "core" &&
                                        missingRequiredCoreCourses.length > 0 && (
                                            <Text fz="xs" c="orange.9" px={10}>
                                                Select all failed or unattended core courses to
                                                unlock other core courses and submit for approval.
                                            </Text>
                                        )}
                                    {category === "humanities" && (
                                        <Text fz="xs" c="dimmed" px={10}>
                                            German, Seminar, Introduction to Management and Project
                                            Management.
                                        </Text>
                                    )}
                                    {courses.map((c) => {
                                        const checked = request ? true : ids.includes(c._id);
                                        const isRequiredCore = requiredCoreCourses.some(
                                            (course) => course._id === c._id,
                                        );
                                        const disabled =
                                            readOnly ||
                                            Boolean(request) ||
                                            saving ||
                                            submitted ||
                                            Boolean(error) ||
                                            (category === "core" &&
                                                missingRequiredCoreCourses.length > 0 &&
                                                !isRequiredCore) ||
                                            (!checked &&
                                                (count >= 2 ||
                                                    (options?.selectedHours ?? 0) +
                                                        hours +
                                                        c.creditHours >
                                                        34));
                                        return (
                                            <div
                                                key={c._id}
                                                className="accompanying-course"
                                                data-checked={checked || undefined}
                                            >
                                                <Checkbox
                                                    checked={checked}
                                                    disabled={disabled}
                                                    onChange={() =>
                                                        setIds((current) =>
                                                            checked
                                                                ? current.filter(
                                                                      (id) => id !== c._id,
                                                                  )
                                                                : [...current, c._id],
                                                        )
                                                    }
                                                    label={
                                                        <>
                                                            <Text span fz="sm" fw={600}>
                                                                {c.courseCode}
                                                            </Text>
                                                            <Text fz="xs">{c.courseName}</Text>
                                                        </>
                                                    }
                                                />
                                                <Text fz="xs" c="dimmed" ta="right">
                                                    <Text span fz="sm" fw={600} c="gray.9">
                                                        {c.creditHours} h
                                                    </Text>
                                                    <br />
                                                    {request
                                                        ? request.activated
                                                            ? "Active"
                                                            : "Requested"
                                                        : c.status}
                                                </Text>
                                            </div>
                                        );
                                    })}
                                    {!courses.length && (
                                        <Text fz="sm" c="dimmed" px={10}>
                                            {request
                                                ? "No courses in this category were requested."
                                                : "No eligible courses in this category are currently available."}
                                        </Text>
                                    )}
                                </Stack>
                            );
                        })}
                    </div>
                )}
            </div>
            {request?.courses.some((c) => !c.category) && (
                <Alert color="orange">
                    Some older request courses have no category information. Refresh after the
                    backend updates.
                </Alert>
            )}
            {!request && !readOnly && (
                <div className="course-summary-foot">
                    <Group justify="space-between" gap={12}>
                        <div>
                            <Text fw={600} fz="sm">
                                {selected.length} / 4 courses chosen · {hours} chargeable hours ·
                                EGP {cost.toLocaleString()}
                            </Text>
                            <Text fz="xs" c="dimmed">
                                Submitting requests approval. It does not charge the student or
                                activate the courses.
                            </Text>
                        </div>
                        <Button
                            onClick={() => void submit()}
                            loading={saving}
                            disabled={
                                !selected.length ||
                                loading ||
                                Boolean(error) ||
                                !options ||
                                missingRequiredCoreCourses.length > 0 ||
                                submitted
                            }
                        >
                            {submitted ? "Request submitted" : "Submit for approval"}
                        </Button>
                    </Group>
                </div>
            )}
        </div>
    );
}
