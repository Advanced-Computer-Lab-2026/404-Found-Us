import { getMandatoryCourseCandidates, type MandatoryCourseCandidate } from "../../api/advisors.ts";
import { BachelorTopicAssignment } from "../../components/BachelorTopicAssignment.tsx";
import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams, useNavigate, useBlocker } from "react-router";
import {
    Alert,
    ActionIcon,
    Badge,
    Box,
    Button,
    Divider,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Text,
    Title,
    Tooltip,
    Tabs,
    Table,
    TextInput,
} from "@mantine/core";
import {
    IconSearch,
    IconDeviceFloppy,
    IconLock,
    IconX,
    IconArrowRight,
    IconCheck,
    IconAlertTriangle,
} from "@tabler/icons-react";

import { AdvisingScheduleWorkflowHeader } from "../../components/AdvisingScheduleWorkflowHeader.tsx";
import { getStudentById, type StudentDetails } from "../../api/students.ts";
import { getActiveTerm, getTerm, type Term } from "../../api/terms.ts";
import {
    getAdvisingScheduleDetails,
    type AdvisingSchedule,
    type CreditSummary,
    addMandatoryCourse,
    getEligibleAdditionalCourses,
    addAdditionalCourse,
    type EligibleAdditionalCoursesResponse,
    removeAdditionalCourse,
    saveDraftCourses,
} from "../../api/advisingSchedules.ts";
import { MandatoryCoursesCard } from "../../components/MandatoryCoursesCard.tsx";
import { BachelorProjectCard } from "../../components/BachelorProjectCard.tsx";
import { BachelorAccompanyingCourses } from "../../components/BachelorAccompanyingCourses.tsx";
import { WithdrawExtraHoursButton } from "../../components/WithdrawExtraHoursButton.tsx";
import "./courseSelection.css";
import { AppHeader } from "../../components/AppHeader.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import {
    getExtraHoursOptions,
    getDraftExtraHoursRequest,
    type DraftExtraHoursRequest,
    type ExtraHoursOptions,
} from "../../api/extraHours.ts";
import { continueCourseDraftToSlots } from "../../api/schedules.ts";
import { LoadingState } from "../../components/ui/PageStates.tsx";
import { BACHELOR_SEMESTER } from "../../utils/bachelor.ts";

interface PageData {
    student: StudentDetails;
    term: Term;
    schedule: AdvisingSchedule;
    creditSummary: CreditSummary;
    creditAllowanceError: string | null;
}

interface SelectedCourse {
    course: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    category: "Mandatory" | "Additional";
}
function getSavedCourses(schedule: AdvisingSchedule): SelectedCourse[] {
    return [
        ...schedule.mandatoryCourses.map((course) => ({
            ...course,
            category: "Mandatory" as const,
        })),
        ...schedule.additionalCourses.map((course) => ({
            ...course,
            category: "Additional" as const,
        })),
    ];
}
const courseSignature = (courses: SelectedCourse[]) =>
    courses
        .map((course) => course.category + ":" + course.course)
        .sort()
        .join("|");

const statusLabels = {
    draft: "Draft",
    ready_for_review: "Ready for Student Review",
    processed: "Processed",
};

function formatSavedTime(value: string): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Saved time unavailable";
    }

    const time = date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
    });

    if (date.toDateString() === new Date().toDateString()) {
        return `Saved at ${time}`;
    }

    const day = date.toLocaleDateString([], {
        day: "numeric",
        month: "short",
        year: "numeric",
    });

    return `Saved ${day} at ${time}`;
}

interface AdvisingCourseSelectionPageProps {
    slotsPath?: string;
}

export function AdvisingCourseSelectionPage({
    slotsPath: providedSlotsPath,
}: AdvisingCourseSelectionPageProps = {}) {
    const navigate = useNavigate();
    const [draftAction, setDraftAction] = useState<"save" | "continue" | null>(null);
    const [draftError, setDraftError] = useState<string | null>(null);
    const { studentId } = useParams<{ studentId: string }>();
    const slotsPath =
        providedSlotsPath ??
        `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule/slots`;
    const [searchParams] = useSearchParams();
    const termId = searchParams.get("termId");
    const [activeTab, setActiveTab] = useState<string | null>("mandatory");
    // Folded on a small laptop, where it would push the selected courses out of view.
    const [extraHoursOpen, setExtraHoursOpen] = useState(() => window.innerHeight >= 860);
    const { user } = useAuth();
    const [extraHoursOptions, setExtraHoursOptions] = useState<ExtraHoursOptions | null>(null);
    const [draftExtraHoursRequest, setDraftExtraHoursRequest] =
        useState<DraftExtraHoursRequest | null>(null);
    const [requestStatusError, setRequestStatusError] = useState<string | null>(null);
    const [data, setData] = useState<PageData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [normalChoice, setNormalChoice] = useState<string | null>(null);
    const [addingCourseId, setAddingCourseId] = useState<string | null>(null);
    const [removingCourseId, setRemovingCourseId] = useState<string | null>(null);
    const [addError, setAddError] = useState<string | null>(null);
    const [additionalOptions, setAdditionalOptions] =
        useState<EligibleAdditionalCoursesResponse | null>(null);
    const [additionalLoading, setAdditionalLoading] = useState(true);
    const [additionalError, setAdditionalError] = useState<string | null>(null);
    const [additionalSearch, setAdditionalSearch] = useState("");
    const [additionalAttempt, setAdditionalAttempt] = useState(0);

    const [localDraft, setLocalDraft] = useState<{ key: string; courses: SelectedCourse[] } | null>(
        null,
    );
    const [mandatoryCandidates, setMandatoryCandidates] = useState<MandatoryCourseCandidate[]>([]);
    const allowNavigation = useRef(false);
    const draftKey = data ? data.student.studentId + ":" + data.term._id : "";
    const savedCourses = data ? getSavedCourses(data.schedule) : [];
    const workingCourses = localDraft?.key === draftKey ? localDraft.courses : savedCourses;
    const dirty = Boolean(
        data &&
        !data.schedule.bachelorProject &&
        courseSignature(workingCourses) !== courseSignature(savedCourses),
    );
    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            dirty &&
            !allowNavigation.current &&
            (currentLocation.pathname !== nextLocation.pathname ||
                currentLocation.search !== nextLocation.search),
    );
    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);
    useEffect(() => {
        if (!data?.student.studentId) return;
        let cancelled = false;
        getMandatoryCourseCandidates(data.student.studentId)
            .then((courses) => {
                if (!cancelled) setMandatoryCandidates(courses);
            })
            .catch(() => {
                if (!cancelled) setMandatoryCandidates([]);
            });
        return () => {
            cancelled = true;
        };
    }, [data?.student.studentId]);

    const loadedStudentId = data?.student.studentId;
    const loadedTermId = data?.term._id;
    const scheduleUpdatedAt = data?.schedule.updatedAt;
    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            setError(null);
            setData(null);

            try {
                if (!studentId) {
                    throw new Error("Student ID is missing.");
                }

                const [student, term] = await Promise.all([
                    getStudentById(studentId),
                    termId !== null ? getTerm(termId) : getActiveTerm(),
                ]);

                if (!term) {
                    throw new Error("No active academic term is configured.");
                }

                const details = await getAdvisingScheduleDetails(studentId, term._id);

                if (!details) {
                    throw new Error(
                        "No advising schedule exists for this student and term. Return to the student profile to create a draft.",
                    );
                }

                if (!cancelled) {
                    setData({
                        student,
                        term,
                        schedule: details.schedule,
                        creditSummary: details.creditSummary,
                        creditAllowanceError: details.creditAllowanceError,
                    });
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load the advising schedule.",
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
    }, [studentId, termId, attempt]);

    useEffect(() => {
        let cancelled = false;
        async function loadOptions() {
            setAdditionalError(null);

            if (!loadedStudentId || !loadedTermId) {
                setAdditionalOptions(null);
                setAdditionalLoading(false);
                return;
            }
            const targetStudent = loadedStudentId;
            const targetTerm = loadedTermId;
            setAdditionalLoading(true);
            try {
                const [options, extra, requestStatus] = await Promise.all([
                    getEligibleAdditionalCourses(targetStudent, targetTerm),
                    user?.role === "Advisor" || user?.role === "Coordinator"
                        ? getExtraHoursOptions(targetStudent, targetTerm).catch(() => null)
                        : Promise.resolve(null),
                    getDraftExtraHoursRequest(targetStudent, targetTerm)
                        .then((result) => ({ ...result, error: null }))
                        .catch((err: unknown) => ({
                            request: null,
                            error:
                                err instanceof Error
                                    ? err.message
                                    : "Unable to load extra-hours request status.",
                        })),
                ]);
                if (!cancelled) {
                    setAdditionalOptions(options);
                    setExtraHoursOptions(extra);
                    setDraftExtraHoursRequest(requestStatus.request);
                    setRequestStatusError(requestStatus.error);
                }
            } catch (err) {
                if (!cancelled)
                    setAdditionalError(
                        err instanceof Error ? err.message : "Unable to load additional courses.",
                    );
            } finally {
                if (!cancelled) setAdditionalLoading(false);
            }
        }
        void loadOptions();
        return () => {
            cancelled = true;
        };
    }, [loadedStudentId, loadedTermId, scheduleUpdatedAt, additionalAttempt, user?.role]);

    useEffect(() => {
        const refreshRequest = () => setAdditionalAttempt((value) => value + 1);
        window.addEventListener("focus", refreshRequest);
        return () => window.removeEventListener("focus", refreshRequest);
    }, []);

    const requiredMandatoryIds = new Set([
        ...(additionalOptions?.unselectedMandatoryCourseIds ?? []),
        ...(data?.schedule.mandatoryCourses.map((course) => course.course) ?? []),
    ]);
    const mandatoryOutstanding = [...requiredMandatoryIds].some(
        (id) =>
            !workingCourses.some(
                (course) => course.category === "Mandatory" && course.course === id,
            ),
    );
    const selectedAdditionalIds = new Set(
        workingCourses
            .filter((course) => course.category === "Additional")
            .map((course) => course.course),
    );

    const additionalCourseRows = [
        ...[
            ...(additionalOptions?.courses ?? []),
            ...savedCourses
                .filter((course) => course.category === "Additional")
                .map((course) => ({ ...course, _id: course.course, recommendedSemester: null })),
        ]
            .filter(
                (course, index, courses) =>
                    courses.findIndex((other) => other._id === course._id) === index,
            )
            .filter((course) => !selectedAdditionalIds.has(course._id))
            .map((course) => ({
                ...course,
                isAdded: false,
            })),
        ...workingCourses
            .filter((course) => course.category === "Additional")
            .map((course) => ({
                _id: course.course,
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                recommendedSemester: null,
                isAdded: true,
            })),
    ].sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    const filteredAdditionalCourses = additionalCourseRows.filter((course) => {
        const query = additionalSearch.trim().toLowerCase();

        return (
            course.courseCode.toLowerCase().includes(query) ||
            course.courseName.toLowerCase().includes(query)
        );
    });
    const selectedCourses = [
        ...workingCourses,
        ...(data?.schedule.bachelorProject
            ? [{ ...data.schedule.bachelorProject, category: "Bachelor project" }]
            : []),
    ];

    const bachelorMode = Boolean(data?.schedule.bachelorProject);
    const settlementBlocked = Boolean(
        requestStatusError || (draftExtraHoursRequest && !draftExtraHoursRequest.activated),
    );
    const accompanyingCount =
        (data?.schedule.mandatoryCourses.length ?? 0) +
        (data?.schedule.additionalCourses.length ?? 0);
    const choiceKey = `${data?.student.studentId}-${data?.term._id}`;
    // Before the bachelor semester there is only coursework, so nothing to choose. A
    // project chosen earlier keeps its plan, so that it can still be changed.
    const hasPlanChoice =
        bachelorMode || (data !== null && data.student.currentSemester >= BACHELOR_SEMESTER);
    const scheduleMode = bachelorMode
        ? "project"
        : !hasPlanChoice ||
            accompanyingCount > 0 || normalChoice === choiceKey || data?.schedule.status !== "draft"
          ? "normal"
          : null;
    const isReadOnly = data !== null && (data.schedule.status !== "draft" || !data.term.isActive);
    const selectedHours = selectedCourses.reduce((total, course) => total + course.creditHours, 0);
    const baseAllowedHours =
        data?.creditSummary.effectiveAllowedHours ?? data?.creditSummary.baseAllowedHours ?? null;

    const exceedsBase = baseAllowedHours !== null && selectedHours > baseAllowedHours;

    async function handleAddCourse(courseId: string, category: "mandatory" | "additional") {
        if (!data || isReadOnly || addingCourseId || removingCourseId || draftAction) return;

        if (!bachelorMode) {
            if (workingCourses.some((course) => course.course === courseId)) return;
            const candidate =
                category === "mandatory"
                    ? (mandatoryCandidates.find((course) => course.courseId === courseId) ??
                      savedCourses.find((course) => course.course === courseId))
                    : (additionalOptions?.courses.find((course) => course._id === courseId) ??
                      savedCourses.find((course) => course.course === courseId));
            if (!candidate) {
                setAddError(
                    "Course details are unavailable. Refresh the course list and try again.",
                );
                return;
            }
            setLocalDraft({
                key: draftKey,
                courses: [
                    ...workingCourses,
                    {
                        course: courseId,
                        courseCode: candidate.courseCode,
                        courseName: candidate.courseName,
                        creditHours: candidate.creditHours,
                        category: category === "mandatory" ? "Mandatory" : "Additional",
                    },
                ],
            });
            setAddError(null);
            setDraftError(null);
            return;
        }
        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setAddingCourseId(courseId);
        setAddError(null);

        setDraftError(null);

        try {
            const addCourse = category === "mandatory" ? addMandatoryCourse : addAdditionalCourse;
            const updatedSchedule = await addCourse(targetStudentId, targetTermId, courseId);

            const updatedSelectedHours = [
                ...updatedSchedule.mandatoryCourses,
                ...updatedSchedule.additionalCourses,
            ].reduce((total, course) => total + course.creditHours, 0);

            setData((current) => {
                if (
                    !current ||
                    current.student.studentId !== targetStudentId ||
                    current.term._id !== targetTermId
                ) {
                    return current;
                }

                return {
                    ...current,
                    schedule: updatedSchedule,
                    creditSummary: {
                        ...current.creditSummary,
                        selectedHours: updatedSelectedHours,
                    },
                };
            });
        } catch (err) {
            setAddError(err instanceof Error ? err.message : "Unable to add the course.");
        } finally {
            setAddingCourseId(null);
        }
    }
    async function refreshCourseLists(targetStudentId: string, targetTermId: string) {
        setAdditionalLoading(true);
        setAdditionalError(null);
        try {
            const [details, options, extra, status] = await Promise.all([
                getAdvisingScheduleDetails(targetStudentId, targetTermId),
                getEligibleAdditionalCourses(targetStudentId, targetTermId),
                getExtraHoursOptions(targetStudentId, targetTermId).catch(() => null),
                getDraftExtraHoursRequest(targetStudentId, targetTermId)
                    .then((result) => ({ ...result, error: null }))
                    .catch((err: unknown) => ({
                        request: null,
                        error:
                            err instanceof Error
                                ? err.message
                                : "Unable to refresh request status.",
                    })),
            ]);
            if (!details) throw new Error("The saved draft could not be refreshed.");
            setData((current) =>
                current &&
                current.student.studentId === targetStudentId &&
                current.term._id === targetTermId
                    ? { ...current, ...details }
                    : current,
            );
            setAdditionalOptions(options);
            setExtraHoursOptions(extra);
            setDraftExtraHoursRequest(status.request);
            setRequestStatusError(status.error);
            setAdditionalSearch("");
            setNormalChoice(`${targetStudentId}-${targetTermId}`);
        } catch (err) {
            setAdditionalError(
                err instanceof Error ? err.message : "Unable to refresh available courses.",
            );
            throw err;
        } finally {
            setAdditionalLoading(false);
        }
    }
    async function handleRemoveAdditionalCourse(courseId: string) {
        if (!data || isReadOnly || addingCourseId || removingCourseId || draftAction) {
            return;
        }

        if (!bachelorMode) {
            setLocalDraft({
                key: draftKey,
                courses: workingCourses.filter((course) => course.course !== courseId),
            });
            setAddError(null);
            setDraftError(null);
            return;
        }
        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setRemovingCourseId(courseId);
        setAddError(null);

        setDraftError(null);

        try {
            const updatedSchedule = await removeAdditionalCourse(
                targetStudentId,
                targetTermId,
                courseId,
            );
            setNormalChoice(choiceKey);
            setAdditionalSearch("");
            setActiveTab("additional");

            const updatedSelectedHours = [
                ...updatedSchedule.mandatoryCourses,
                ...updatedSchedule.additionalCourses,
            ].reduce((total, course) => total + course.creditHours, 0);

            setData((current) => {
                if (
                    !current ||
                    current.student.studentId !== targetStudentId ||
                    current.term._id !== targetTermId
                ) {
                    return current;
                }

                return {
                    ...current,
                    schedule: updatedSchedule,
                    creditSummary: {
                        ...current.creditSummary,
                        selectedHours: updatedSelectedHours,
                    },
                };
            });
            await refreshCourseLists(targetStudentId, targetTermId);
        } catch (err) {
            setAddError(err instanceof Error ? err.message : "Unable to remove the course.");
        } finally {
            setRemovingCourseId(null);
        }
    }
    async function persistDraft() {
        if (!data) throw new Error("No draft is loaded.");
        if (!dirty)
            return {
                schedule: data.schedule,
                creditSummary: data.creditSummary,
                creditAllowanceError: data.creditAllowanceError,
            };
        const details = await saveDraftCourses(data.student.studentId, data.term._id, {
            expectedUpdatedAt: data.schedule.updatedAt,
            mandatoryCourseIds: workingCourses
                .filter((course) => course.category === "Mandatory")
                .map((course) => course.course),
            additionalCourseIds: workingCourses
                .filter((course) => course.category === "Additional")
                .map((course) => course.course),
        });
        setData((current) =>
            current?.student.studentId === data.student.studentId &&
            current.term._id === data.term._id
                ? { ...current, ...details }
                : current,
        );
        setLocalDraft(null);
        return details;
    }
   async function handleSaveDraft(): Promise<boolean> {
    if (draftAction || isReadOnly) return false;
    if (!dirty) return true;

    setDraftAction("save");
    setDraftError(null);

    try {
        await persistDraft();
        setAdditionalAttempt((value) => value + 1);
        return true;
    } catch (err) {
        setDraftError(
            err instanceof Error
                ? err.message
                : "Unable to save draft. Your changes are still here.",
        );
        return false;
    } finally {
        setDraftAction(null);
    }
}
    async function handleContinueToSlots() {
        if (
            !data ||
            isReadOnly ||
            addingCourseId ||
            removingCourseId ||
            draftAction ||
            settlementBlocked
        )
            return;

        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;
        setDraftAction("continue");
        setDraftError(null);

        try {
            // Persist local changes before validating and moving to slots.
            await persistDraft();
            const details = await getAdvisingScheduleDetails(targetStudentId, targetTermId);
            if (!details) throw new Error("The saved draft could not be found.");
            if (details.schedule.status !== "draft") {
                throw new Error("This schedule is no longer a draft. Refresh the page.");
            }

            setData((current) =>
                current &&
                current.student.studentId === targetStudentId &&
                current.term._id === targetTermId
                    ? { ...current, ...details }
                    : current,
            );

            const options = await getEligibleAdditionalCourses(targetStudentId, targetTermId);
            setAdditionalOptions(options);
            if (
                details.schedule.mandatoryCourses.length +
                    details.schedule.additionalCourses.length ===
                    0 &&
                !details.schedule.bachelorProject
            ) {
                throw new Error("Select at least one course before continuing to slots.");
            }
            if (details.creditAllowanceError || details.creditSummary.baseAllowedHours === null) {
                throw new Error("A valid credit allowance is required before continuing.");
            }
            if (
                details.creditSummary.selectedHours >
                (details.creditSummary.effectiveAllowedHours ??
                    details.creditSummary.baseAllowedHours)
            ) {
                throw new Error("The selected courses exceed the current base credit allowance.");
            }

            await continueCourseDraftToSlots(targetStudentId, targetTermId);
            allowNavigation.current = true;
            navigate(`${slotsPath}?termId=${encodeURIComponent(targetTermId)}`);
        } catch (err) {
            setDraftError(err instanceof Error ? err.message : "Unable to verify the saved draft.");
        } finally {
            allowNavigation.current = false;
            setDraftAction(null);
        }
    }

    const busy = addingCourseId !== null || removingCourseId !== null || draftAction !== null;

    const extraHoursPath = (courseId: string) =>
        data
            ? `/advising-students/${encodeURIComponent(data.student.studentId)}/extra-hours?termId=${encodeURIComponent(data.term._id)}&courseId=${encodeURIComponent(courseId)}`
            : "";

    const semesterPlan = data && (
        <BachelorProjectCard
            key={choiceKey}
            studentId={data.student.studentId}
            termId={data.term._id}
            season={data.term.season ?? ""}
            schedule={data.schedule}
            editable={data.schedule.status === "draft" && data.term.isActive}
            mode={scheduleMode}
            onChooseNormal={() => setNormalChoice(choiceKey)}
            changeBlockedReason={
                dirty
                    ? "Save or discard your course changes before changing the semester plan."
                    : additionalLoading
                      ? "Checking request status before allowing plan changes."
                      : draftExtraHoursRequest
                        ? draftExtraHoursRequest.activated
                            ? "The semester plan is locked while settled accompanying courses are active. Reverse the request before changing the plan."
                            : "The semester plan is locked while the accompanying-course request is awaiting approval or settlement."
                        : requestStatusError
                          ? "Refresh request status before changing the semester plan."
                          : null
            }
            onChanged={async () => {
                const details = await getAdvisingScheduleDetails(
                    data.student.studentId,
                    data.term._id,
                );
                if (!details) throw new Error("Unable to refresh the saved semester plan.");
                setData((current) => (current ? { ...current, ...details } : current));
                setAdditionalAttempt((value) => value + 1);
            }}
        />
    );

    const additionalTab = data && (
        <div className="course-fill">
            {additionalLoading && additionalOptions === null ? (
                <LoadingState variant="list" rows={3} label="Loading eligible courses" />
            ) : additionalError ? (
                <Alert color="red" title="Unable to load courses">
                    <Text size="sm">{additionalError}</Text>
                    <Button
                        mt="sm"
                        size="compact-sm"
                        variant="light"
                        onClick={() => setAdditionalAttempt((value) => value + 1)}
                    >
                        Retry
                    </Button>
                </Alert>
            ) : (
                <>
                    {mandatoryOutstanding && (
                        <Group gap={8} wrap="nowrap" role="status" c="orange.9">
                            <IconLock size={16} style={{ flexShrink: 0 }} aria-hidden />
                            <Text size="sm" inherit>
                                <b>Add all mandatory courses first</b> to unlock additional courses.
                            </Text>
                        </Group>
                    )}
                    <TextInput
                        aria-label="Search additional courses"
                        placeholder="Search course name or code"
                        leftSection={<IconSearch size={17} />}
                        value={additionalSearch}
                        onChange={(event) => setAdditionalSearch(event.currentTarget.value)}
                    />
                    <div
                        className="course-list"
                        role="region"
                        aria-label="Available additional courses"
                        tabIndex={0}
                    >
                        <Table miw={440}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Course</Table.Th>
                                    <Table.Th>Credit hours</Table.Th>
                                    <Table.Th>Action</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {filteredAdditionalCourses.map((course) => {
                                    const requested =
                                        !course.isAdded &&
                                        draftExtraHoursRequest?.courses.some(
                                            (c) => c.id === course._id,
                                        );
                                    const requestExtra =
                                        !draftExtraHoursRequest &&
                                        !requestStatusError &&
                                        !additionalLoading &&
                                        extraHoursOptions?.courses.some(
                                            (c) => c._id === course._id,
                                        );
                                    const reason = course.isAdded
                                        ? null
                                        : mandatoryOutstanding
                                          ? "Address mandatory courses first."
                                          : baseAllowedHours === null
                                            ? "Credit allowance is unavailable."
                                            : selectedHours + course.creditHours >
                                                    baseAllowedHours && !requestExtra
                                              ? "This course exceeds the remaining active allowance."
                                              : null;
                                    return (
                                        <Table.Tr key={course._id}>
                                            <Table.Td>
                                                <Text size="sm" fw={700}>
                                                    {course.courseCode}
                                                </Text>
                                                <Text size="xs" c="dimmed">
                                                    {course.courseName}
                                                    {course.recommendedSemester !== null &&
                                                        ` · Semester ${course.recommendedSemester}`}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                <Text size="sm" fw={600}>
                                                    {course.creditHours}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                {requested ? (
                                                    <Badge
                                                        color="orange"
                                                        variant="light"
                                                        role="status"
                                                    >
                                                        {draftExtraHoursRequest?.status ===
                                                        "Pending"
                                                            ? "Pending approval"
                                                            : "Approved · not active"}
                                                    </Badge>
                                                ) : (
                                                    <Tooltip
                                                        label={reason ?? ""}
                                                        disabled={!reason}
                                                        withArrow
                                                    >
                                                        <span style={{ display: "inline-block" }}>
                                                            <Button
                                                                variant="light"
                                                                size="compact-sm"
                                                                miw={88}
                                                                leftSection={
                                                                    course.isAdded ? (
                                                                        <IconCheck size={13} />
                                                                    ) : undefined
                                                                }
                                                                loading={
                                                                    !course.isAdded &&
                                                                    addingCourseId === course._id
                                                                }
                                                                disabled={
                                                                    course.isAdded ||
                                                                    reason !== null ||
                                                                    busy
                                                                }
                                                                styles={{
                                                                    root: course.isAdded
                                                                        ? {
                                                                              backgroundColor:
                                                                                  "#eaf2ff",
                                                                              color: "#416ba5",
                                                                              opacity: 1,
                                                                          }
                                                                        : undefined,
                                                                }}
                                                                onClick={() => {
                                                                    if (requestExtra)
                                                                        navigate(
                                                                            extraHoursPath(
                                                                                course._id,
                                                                            ),
                                                                        );
                                                                    else
                                                                        void handleAddCourse(
                                                                            course._id,
                                                                            "additional",
                                                                        );
                                                                }}
                                                            >
                                                                {course.isAdded
                                                                    ? "Added"
                                                                    : requestExtra
                                                                      ? "Request extra hours"
                                                                      : "Add"}
                                                            </Button>
                                                        </span>
                                                    </Tooltip>
                                                )}
                                            </Table.Td>
                                        </Table.Tr>
                                    );
                                })}
                            </Table.Tbody>
                        </Table>
                        {filteredAdditionalCourses.length === 0 && (
                            <Stack gap={4} py="lg" align="center">
                                <Text size="sm" fw={600}>
                                    {additionalSearch.trim()
                                        ? "No matching courses"
                                        : "No eligible additional courses"}
                                </Text>
                                <Text size="sm" c="dimmed">
                                    {additionalSearch.trim()
                                        ? "Try another course name or code."
                                        : "No additional courses are available for this student and term."}
                                </Text>
                            </Stack>
                        )}
                    </div>
                </>
            )}
        </div>
    );

    const courseworkPicker = data && (
        <>
            {addError && (
                <Alert
                    color="red"
                    title="Course could not be updated"
                    withCloseButton
                    onClose={() => setAddError(null)}
                >
                    {addError}
                </Alert>
            )}
            <Tabs value={activeTab} onChange={setActiveTab} color="brand" keepMounted={false}>
                <Tabs.List>
                    <Tabs.Tab value="mandatory">Mandatory courses</Tabs.Tab>
                    <Tabs.Tab
                        value="additional"
                        rightSection={mandatoryOutstanding ? <IconLock size={14} /> : undefined}
                    >
                        Additional courses
                    </Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="mandatory" className="course-fill">
                    <MandatoryCoursesCard
                        layout="table"
                        canRequestRemoval={user?.role === "Advisor"}
                        key={data.student.studentId}
                        studentId={data.student.studentId}
                        selectedCourseIds={workingCourses
                            .filter((course) => course.category === "Mandatory")
                            .map((course) => course.course)}
                        addingCourseId={addingCourseId}
                        selectionDisabled={baseAllowedHours === null || busy}
                        onAdd={(courseId) => {
                            void handleAddCourse(courseId, "mandatory");
                        }}
                        extraHoursCourseIds={
                            draftExtraHoursRequest || requestStatusError || additionalLoading
                                ? []
                                : extraHoursOptions?.courses.map((c) => c._id)
                        }
                        requestedCourseIds={draftExtraHoursRequest?.courses.map((c) => c.id)}
                        extraHoursRequestStatus={draftExtraHoursRequest?.status}
                        onRequestExtraHours={(courseId) => navigate(extraHoursPath(courseId))}
                    />
                </Tabs.Panel>
                <Tabs.Panel value="additional" className="course-fill">
                    {additionalTab}
                </Tabs.Panel>
            </Tabs>
        </>
    );

    const bachelorPicker = data && (
        <Tabs defaultValue="accompanying" color="brand">
            <Tabs.List>
                <Tabs.Tab value="accompanying">Accompanying courses</Tabs.Tab>
                <Tabs.Tab value="topic">Topic & supervisor</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="accompanying" className="course-fill">
                <BachelorAccompanyingCourses
                    key={`${choiceKey}-${draftExtraHoursRequest?.id ?? "new"}`}
                    studentId={data.student.studentId}
                    termId={data.term._id}
                    options={extraHoursOptions}
                    request={draftExtraHoursRequest}
                    loading={additionalLoading}
                    error={
                        requestStatusError ||
                        additionalError ||
                        (!additionalLoading && !extraHoursOptions && !draftExtraHoursRequest
                            ? "Accompanying-course requests are unavailable for this student. Check eligibility and request status."
                            : null)
                    }
                    readOnly={isReadOnly}
                    onSubmitted={async () => {
                        const result = await getDraftExtraHoursRequest(
                            data.student.studentId,
                            data.term._id,
                        );
                        setDraftExtraHoursRequest(result.request);
                        setAdditionalAttempt((value) => value + 1);
                    }}
                />
            </Tabs.Panel>
            <Tabs.Panel value="topic" className="course-fill">
                <div className="course-list">
                    <BachelorTopicAssignment
                        key={`topic-${data.schedule.bachelorProject?.course}`}
                        studentId={data.student.studentId}
                        termId={data.term._id}
                        showEmpty
                        bare
                    />
                </div>
            </Tabs.Panel>
        </Tabs>
    );

    const limit = bachelorMode ? 34 : baseAllowedHours;
    const overLimit = !bachelorMode && exceedsBase;

    const allowance = (
        <div>
            <Group justify="space-between" align="baseline" gap="sm" mb={6}>
                <Text fz="sm">
                    <Text span fz="xl" fw={700}>
                        {selectedHours}
                    </Text>{" "}
                    / {limit ?? "—"} {bachelorMode ? "active credit hours" : "credit hours"}
                </Text>
                {!bachelorMode && baseAllowedHours !== null && (
                    <Text fz="xs" fw={500} c={overLimit ? "orange.9" : "brand.8"}>
                        {overLimit
                            ? `${selectedHours - baseAllowedHours} hrs over allowance`
                            : selectedHours === baseAllowedHours
                              ? "Active allowance reached"
                              : `${baseAllowedHours - selectedHours} hrs remaining`}
                    </Text>
                )}
                {bachelorMode && (
                    <Text fz="xs" c="dimmed">
                        {draftExtraHoursRequest && !draftExtraHoursRequest.activated
                            ? `${accompanyingCount} active · ${draftExtraHoursRequest.courses.length} awaiting approval or settlement`
                            : `${accompanyingCount} of 4 accompanying courses active`}
                    </Text>
                )}
            </Group>
            {limit !== null && (
                <div
                    className="course-meter"
                    data-over={overLimit || undefined}
                    role="progressbar"
                    aria-label="Selected credits against active allowance"
                    aria-valuemin={0}
                    aria-valuemax={limit}
                    aria-valuenow={Math.min(selectedHours, limit)}
                    aria-valuetext={`${selectedHours} selected out of ${limit} active allowed credit hours`}
                >
                    <div
                        style={{
                            width: `${limit > 0 ? Math.min(100, (selectedHours / limit) * 100) : 0}%`,
                        }}
                    />
                </div>
            )}
            {data?.creditSummary.isOnProbation === true && (
                <Text fz="xs" c="orange.9" mt={6}>
                    Probation · Allowance reduced by 25% and rounded up. No increases permitted.
                </Text>
            )}
            {data?.creditAllowanceError && (
                <Text fz="xs" c="red.8" mt={6} role="alert">
                    Allowance unavailable: {data.creditAllowanceError}
                </Text>
            )}
        </div>
    );

    const extraHoursNote = data && draftExtraHoursRequest && (
        <details
            className="extra-hours-note"
            open={extraHoursOpen}
            onToggle={(event) => setExtraHoursOpen(event.currentTarget.open)}
        >
            <summary>
                <Text span fw={600} fz="sm">
                    Extra hours requested · +{draftExtraHoursRequest.extraHours}
                </Text>
                <Badge
                    miw="max-content"
                    color={draftExtraHoursRequest.activated ? "green" : "orange"}
                >
                    {draftExtraHoursRequest.activated
                        ? "Active"
                        : draftExtraHoursRequest.status === "Pending"
                          ? "Pending review"
                          : "Approved"}
                </Badge>
            </summary>
            {draftExtraHoursRequest.courses.map((course) => (
                <Text key={course.id} fz="xs">
                    <b>{course.courseCode}</b> {course.courseName} · {course.creditHours ?? "—"}{" "}
                    course hours · {course.extraHours} extra hours requested
                </Text>
            ))}
            <Text fz="xs" mt={2}>
                Proposed total: <b>{draftExtraHoursRequest.proposedTotal ?? "—"} hours</b> · EGP{" "}
                {draftExtraHoursRequest.totalCost.toLocaleString()}
            </Text>
            <Text fz="xs" c="dimmed" mt={2}>
                {draftExtraHoursRequest.activated
                    ? `${draftExtraHoursRequest.settlementStatus}. These hours and courses are included in the active draft.`
                    : draftExtraHoursRequest.status === "Pending"
                      ? "Awaiting coordinator approval. These hours are not included in the active allowance."
                      : `Settlement: ${draftExtraHoursRequest.settlementStatus ?? "Awaiting payment or confirmed deferral"}. Approval alone does not activate these hours.`}
            </Text>
            {settlementBlocked && !isReadOnly && (
                <Text fz="xs" c="orange.9" mt={2}>
                    Continue to slots unlocks after payment or confirmed deferral activates the
                    courses, or after the request is rejected or cancelled. A failed payment must be
                    retried or the request cancelled. Refresh this page after settlement.
                </Text>
            )}
            {draftExtraHoursRequest.canWithdraw && (
                <Box mt={8}>
                    <WithdrawExtraHoursButton
                        requestId={draftExtraHoursRequest.id}
                        onWithdrawn={async () => {
                            await refreshCourseLists(data.student.studentId, data.term._id);
                            setActiveTab("additional");
                        }}
                    />
                </Box>
            )}
        </details>
    );

    const checksPending =
        !isReadOnly &&
        (additionalLoading ||
            mandatoryOutstanding ||
            additionalError ||
            !additionalOptions ||
            settlementBlocked);

    const summary = data && (
        <Paper className="course-panel">
            <Group justify="space-between" gap="sm">
                <Title order={2} fz="md" fw={600}>
                    {bachelorMode ? "Bachelor-project semester" : "Selected courses"}{" "}
                    <Text span fz="xs" fw={400} c="dimmed">
                        {selectedCourses.length} selected
                    </Text>
                </Title>
                <Badge
                    variant="light"
                    color={data.schedule.status === "processed" ? "green" : "brand"}
                >
                    {statusLabels[data.schedule.status]}
                </Badge>
            </Group>
            {allowance}
            <div
                className="course-list course-fill"
                role="region"
                aria-label="Selected draft courses"
                tabIndex={0}
            >
                {requestStatusError && (
                    <Alert color="orange" title="Extra-hours status unavailable">
                        {requestStatusError}
                    </Alert>
                )}
                {extraHoursNote}
                {selectedCourses.length === 0 ? (
                    <div>
                        <Text size="sm" fw={500}>
                            No courses selected
                        </Text>
                        <Text size="sm" c="dimmed">
                            {isReadOnly
                                ? "This schedule contains no saved courses."
                                : "Start by selecting mandatory courses."}
                        </Text>
                    </div>
                ) : (
                    <div>
                        {selectedCourses.map((course) => (
                            <div key={course.course} className="selected-course">
                                <Text fz="xs" c="dimmed" lh={1.35}>
                                    <Text span fz="sm" fw={700} c="gray.9">
                                        {course.courseCode}
                                    </Text>{" "}
                                    {course.courseName}
                                </Text>
                                <Badge
                                    variant="light"
                                    size="sm"
                                    miw="max-content"
                                    color={course.category === "Additional" ? "gray" : "brand"}
                                >
                                    {course.category}
                                </Badge>
                                <Text size="sm" fw={600} style={{ whiteSpace: "nowrap" }}>
                                    {course.creditHours}{" "}
                                    <Text span fz="xs" c="dimmed" fw={400}>
                                        hrs
                                    </Text>
                                </Text>
                                {(course.category === "Additional" ||
                                    (!bachelorMode && course.category === "Mandatory")) &&
                                    !isReadOnly && (
                                        <Tooltip label="Remove from draft" withArrow>
                                            <ActionIcon
                                                className="draft-remove-action"
                                                variant="subtle"
                                                color="gray"
                                                aria-label={`Remove ${course.courseCode} from draft`}
                                                loading={removingCourseId === course.course}
                                                disabled={busy}
                                                onClick={() => {
                                                    void handleRemoveAdditionalCourse(
                                                        course.course,
                                                    );
                                                }}
                                            >
                                                <IconX size={16} />
                                            </ActionIcon>
                                        </Tooltip>
                                    )}
                            </div>
                        ))}
                    </div>
                )}
                {bachelorMode && (
                    <Text fz="xs" c="dimmed">
                        Core: maximum 2 · Humanities: maximum 2. The project is included in this
                        total. Accompanying courses become selected only after extra-hours approval
                        and successful payment or confirmed deferral.
                        {draftExtraHoursRequest &&
                            !draftExtraHoursRequest.activated &&
                            ` ${draftExtraHoursRequest.proposedTotal} total hours after approval and settlement.`}
                    </Text>
                )}
            </div>
            <div className="course-summary-foot">
                {checksPending && (
                    <Group gap={8} wrap="nowrap">
                        {additionalLoading ? (
                            <Loader size={16} color="brand" />
                        ) : (
                            <IconAlertTriangle
                                size={17}
                                color="var(--mantine-color-orange-7)"
                                style={{ flexShrink: 0 }}
                                aria-hidden
                            />
                        )}
                        <Text fz="xs">
                            {additionalLoading
                                ? "Checking mandatory courses…"
                                : additionalError || !additionalOptions
                                  ? "Mandatory-course checks are unavailable."
                                  : settlementBlocked
                                    ? "Settle or cancel the extra-hours request before continuing."
                                    : "Some mandatory courses are still unselected."}
                        </Text>
                    </Group>
                )}
                {draftError && (
                    <Alert color="red" py={8} title="Draft could not be updated">
                        {draftError}
                    </Alert>
                )}
                {!isReadOnly && (
                    <div className="course-actions">
                        <Tooltip
                            label={
                                dirty
                                    ? "Save your selected courses to this draft."
                                    : "There are no unsaved course changes."
                            }
                            withArrow
                        >
                            <span>
                                <Button
                                    fullWidth
                                    variant="light"
                                    disabled={!dirty || draftAction !== null}
                                    loading={draftAction === "save"}
                                    onClick={() => void handleSaveDraft()}
                                    leftSection={<IconDeviceFloppy size={17} />}
                                >
                                    Save draft
                                </Button>
                            </span>
                        </Tooltip>
                        <Tooltip
                            label={
                                settlementBlocked
                                    ? "Resolve the extra-hours request and payment or confirmed deferral before continuing."
                                    : "Stay within the credit allowance first."
                            }
                            disabled={
                                !settlementBlocked &&
                                !exceedsBase &&
                                baseAllowedHours !== null
                            }
                            withArrow
                        >
                            <span>
                                <Button
                                    fullWidth
                                    rightSection={<IconArrowRight size={17} />}
                                    loading={draftAction === "continue"}
                                    disabled={
                                        settlementBlocked ||
                                        selectedCourses.length === 0 ||
                                        additionalLoading ||
                                        Boolean(additionalError) ||
                                        !additionalOptions ||
                                        baseAllowedHours === null ||
                                        exceedsBase ||
                                        busy
                                    }
                                    onClick={() => {
                                        void handleContinueToSlots();
                                    }}
                                >
                                    Continue to slots
                                </Button>
                            </span>
                        </Tooltip>
                    </div>
                )}
                <Text fz="xs" c={dirty ? "orange.9" : "dimmed"} ta="center">
                    {dirty ? "Unsaved changes" : formatSavedTime(data.schedule.updatedAt)}
                    {!isReadOnly && " · Continuing also saves"}
                </Text>
            </div>
        </Paper>
    );

    const showPicker = bachelorMode || !isReadOnly;

    return (
        <div className="course-selection">
            <AppHeader
                title="Advising schedule"
                pageName="Course selection"
                subtitle="Select courses and timetable sessions for the advising student"
            />
            <Modal
                opened={blocker.state === "blocked"}
                onClose={() => {
                    if (blocker.state === "blocked" && !draftAction) blocker.reset();
                }}
                title="Save your changes?"
                size={520}
                padding="lg"
                closeOnEscape={!draftAction}
                closeOnClickOutside={!draftAction}
                withCloseButton={!draftAction}
            >
                <Stack gap="lg">
                    <Text size="sm" c="dimmed" lh={1.6}>
                        Your course selection has unsaved changes. Save your draft before leaving?
                    </Text>
                    {draftError && (
                        <Alert color="red" title="Draft could not be saved">
                            {draftError}
                        </Alert>
                    )}
                    <Divider />
                    <Group justify="space-between" gap="sm">
                        <Button
                            variant="subtle"
                            color="red"
                            disabled={draftAction !== null}
                            onClick={() => {
                                if (blocker.state === "blocked") blocker.proceed();
                            }}
                        >
                            Discard
                        </Button>
                        <Group gap="xs">
                            <Button
                                variant="default"
                                disabled={draftAction !== null}
                                onClick={() => {
                                    if (blocker.state === "blocked") blocker.reset();
                                }}
                            >
                                Keep editing
                            </Button>
                            <Button
                                loading={draftAction === "save"}
                                disabled={draftAction !== null}
                                onClick={async () => {
                                    const saved = await handleSaveDraft();
                                    if (saved && blocker.state === "blocked") blocker.proceed();
                                }}
                            >
                                Save and leave
                            </Button>
                        </Group>
                    </Group>
                </Stack>
            </Modal>
            <AdvisingScheduleWorkflowHeader
                studentId={studentId ?? ""}
                studentName={data?.student.fullName}
                major={data?.student.major}
                semester={data?.student.currentSemester}
                termName={data?.term.name}
                step={1}
                aside={
                    scheduleMode && hasPlanChoice && !loading && !error ? semesterPlan : undefined
                }
            />

            {loading ? (
                <LoadingState variant="list" rows={3} label="Loading advising schedule" />
            ) : error ? (
                <Alert color="red" title="Unable to load schedule">
                    <Stack gap="sm">
                        <Text size="sm">{error}</Text>
                        <Button
                            variant="light"
                            color="red"
                            size="compact-sm"
                            onClick={() => setAttempt((value) => value + 1)}
                            style={{ alignSelf: "flex-start" }}
                        >
                            Retry
                        </Button>
                    </Stack>
                </Alert>
            ) : data ? (
                <>
                    {isReadOnly && (
                        <Alert color="brand" py={8}>
                            <b>Read-only schedule.</b>{" "}
                            {data.schedule.status !== "draft"
                                ? "This schedule is no longer a draft and cannot be edited here."
                                : "This academic term is inactive. You can view the saved draft."}
                        </Alert>
                    )}
                    {scheduleMode ? (
                        <div className="course-panels" data-single={!showPicker || undefined}>
                            {showPicker && (
                                <Paper className="course-panel">
                                    {bachelorMode ? bachelorPicker : courseworkPicker}
                                </Paper>
                            )}
                            {summary}
                        </div>
                    ) : (
                        semesterPlan
                    )}
                </>
            ) : null}
        </div>
    );
}
