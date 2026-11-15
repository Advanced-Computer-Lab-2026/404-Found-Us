import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Flex,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Tabs,
    Text,
    Textarea,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconArrowsLeftRight,
    IconCalendarOff,
    IconMessage,
} from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    getRegisteredCourses,
    type RegisteredCourses as RegisteredCoursesPayload,
} from "../api/scheduleCourses.ts";
import {
    getMyPreferences,
    getMySchedule,
    requestScheduleChange,
    type MyPreferences,
    type ScheduleMeeting,
    type UnmetPreference,
    type WeeklySchedule,
} from "../api/schedules.ts";
import { getMySlotChangeRequests, type SlotChangeRequest } from "../api/slotChanges.ts";
import { MyPreferencesForm, UnmetPreferencesAlert } from "./CreatePreference.tsx";
import { RegisteredCourses } from "./RegisteredCourses.tsx";
import { ScheduleExportActions } from "./ScheduleExportActions.tsx";
import { SlotChangeRequestList } from "./SlotChangeRequestList.tsx";
import { SlotChangeRequestModal } from "./SlotChangeRequestModal.tsx";
import { meetingKey } from "./meetingKey.ts";
import { StudentTimetable } from "./StudentTimetable.tsx";
import { WeeklyScheduleCalendar } from "./WeeklySchedule.tsx";

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

const TABS = ["schedule", "courses", "requests", "preferences"] as const;
type TabValue = (typeof TABS)[number];

function isTab(value: string | null): value is TabValue {
    return (TABS as readonly string[]).includes(value ?? "");
}

function formatDeadline(value: string): string {
    return new Date(value).toLocaleString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function daysLeft(value: string): number {
    return Math.ceil((new Date(value).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

type Phase = "preparing" | "review" | "processed";

const STEPS = ["Your preferences", "Advisor's draft", "Your review", "Processed"];

function currentStep(phase: Phase, preferencesSent: boolean): number {
    if (phase === "processed") return 4;
    if (phase === "review") return 3;
    return preferencesSent ? 2 : 1;
}

function ProgressSteps({ step }: { step: number }) {
    return (
        <Box
            component="ol"
            aria-label="Advising progress"
            m={0}
            p={0}
            style={{
                listStyle: "none",
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: 10,
            }}
        >
            {STEPS.map((label, index) => {
                const number = index + 1;
                const reached = number <= step;
                return (
                    <Box
                        component="li"
                        key={label}
                        aria-current={number === step ? "step" : undefined}
                    >
                        <Box
                            h={4}
                            mb={8}
                            style={{
                                borderRadius: 999,
                                background: reached
                                    ? "var(--mantine-color-brand-5)"
                                    : "var(--mantine-color-gray-1)",
                            }}
                        />
                        <Text
                            fz={13}
                            fw={number === step ? 700 : 400}
                            c={reached ? undefined : "dimmed"}
                        >
                            {label}
                        </Text>
                    </Box>
                );
            })}
        </Box>
    );
}

/**
 * The advising student's "My schedule": one status card that says where they
 * are and what to do next, then tabs for the schedule, courses, slot-change
 * requests (Req 40-42) and preferences (Req 57). Processing the schedule is
 * the Advisor's or Coordinator's step, so the student only sends it back or
 * asks for a different slot.
 */
export function AdvisingStudentSchedule() {
    const [params, setParams] = useSearchParams();

    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [unavailable, setUnavailable] = useState<string | null>(null);
    const [scheduleError, setScheduleError] = useState<string | null>(null);
    const [scheduleLoaded, setScheduleLoaded] = useState(false);

    const [courses, setCourses] = useState<RegisteredCoursesPayload | null>(null);
    const [coursesError, setCoursesError] = useState<string | null>(null);

    const [preferences, setPreferences] = useState<MyPreferences | null>(null);
    const [unmetPreferences, setUnmetPreferences] = useState<UnmetPreference[]>([]);

    const [requests, setRequests] = useState<SlotChangeRequest[]>([]);
    const [requestsError, setRequestsError] = useState<string | null>(null);

    const [slotChangeOpen, setSlotChangeOpen] = useState(false);
    const [slotChangeFor, setSlotChangeFor] = useState<ScheduleMeeting | null>(null);
    const [slotChangeOpenings, setSlotChangeOpenings] = useState(0);
    const [slotChangeSent, setSlotChangeSent] = useState(false);

    const [sendBackOpen, setSendBackOpen] = useState(false);
    const [comment, setComment] = useState("");
    const [sending, setSending] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [sentBack, setSentBack] = useState<string | null>(null);

    const loadRequests = useCallback(() => {
        getMySlotChangeRequests()
            .then((result) => setRequests(result.requests))
            .catch((err: unknown) => setRequestsError(errorMessage(err)));
    }, []);

    useEffect(() => {
        let cancelled = false;

        getMySchedule()
            .then((result) => {
                if (!cancelled) setSchedule(result);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                if (err instanceof ApiError && err.status === 404) {
                    setUnavailable(err.message);
                } else {
                    setScheduleError(errorMessage(err));
                }
            })
            .finally(() => {
                if (!cancelled) setScheduleLoaded(true);
            });

        getRegisteredCourses()
            .then((result) => {
                if (!cancelled) setCourses(result);
            })
            .catch((err: unknown) => {
                if (!cancelled && !(err instanceof ApiError && err.status === 404)) {
                    setCoursesError(errorMessage(err));
                }
            });

        getMyPreferences()
            .then((result) => {
                if (cancelled) return;
                setPreferences(result);
                setUnmetPreferences(result.unmetPreferences);
            })
            .catch(() => undefined);

        loadRequests();

        return () => {
            cancelled = true;
        };
    }, [loadRequests]);

    const phase: Phase =
        schedule?.status === "processed"
            ? "processed"
            : schedule?.status === "ready_for_review" && !sentBack
              ? "review"
              : "preparing";

    const pendingRequests = requests.filter((request) => request.status === "pending");
    const pendingKeys = new Set(
        pendingRequests.map((request) =>
            meetingKey({
                courseCode: request.courseCode,
                sessionType: request.sessionType,
                day: request.currentSlot.day,
                startTime: request.currentSlot.startTime,
            }),
        ),
    );
    const canRespond = phase === "review" && Boolean(schedule?.canRespond);

    const requestedTab = params.get("tab");
    const defaultTab: TabValue = phase === "preparing" ? "preferences" : "schedule";
    const tab: TabValue = isTab(requestedTab) ? requestedTab : defaultTab;

    function selectTab(value: string | null) {
        if (!isTab(value)) return;
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                next.set("tab", value);
                return next;
            },
            { replace: true },
        );
    }

    function openSlotChange(meeting: ScheduleMeeting | null) {
        setSlotChangeFor(meeting);
        setSlotChangeOpenings((count) => count + 1);
        setSlotChangeOpen(true);
    }

    async function handleSendBack() {
        const trimmed = comment.trim();
        if (!trimmed) {
            setActionError("Describe the change you need");
            return;
        }
        setSending(true);
        setActionError(null);
        try {
            const result = await requestScheduleChange(trimmed);
            setSendBackOpen(false);
            setComment("");
            setSentBack(result.message);
        } catch (err) {
            setActionError(errorMessage(err));
        } finally {
            setSending(false);
        }
    }

    if (!scheduleLoaded) {
        return (
            <Center py={40}>
                <Loader color="brand" />
            </Center>
        );
    }

    if (scheduleError) return <Alert color="red">{scheduleError}</Alert>;

    const deadline = preferences?.advisingDeadline ?? null;
    const remaining = deadline ? daysLeft(deadline) : null;
    const step = currentStep(phase, Boolean(preferences?.preferences));

    const title =
        phase === "processed"
            ? "Your schedule is final"
            : phase === "review"
              ? "Your schedule is ready for review"
              : "Your advisor is preparing your schedule";

    let subtitle: string;
    if (phase === "processed") {
        subtitle =
            "Your advisor has processed it. You can print or download it from the Courses tab.";
    } else if (phase === "review") {
        subtitle =
            deadline && remaining !== null && remaining >= 0
                ? `Review it before ${formatDeadline(deadline)} · ${remaining} ${remaining === 1 ? "day" : "days"} left`
                : "Ask for a different slot, or send it back to your advisor with a comment.";
    } else if (preferences?.isOpen && deadline) {
        subtitle = `You can send scheduling preferences until ${formatDeadline(deadline)}.`;
    } else {
        subtitle = "You'll see it here once your advisor marks it ready for review.";
    }

    const useSlotGrid = Boolean(schedule) && !schedule?.bachelorProjects?.length;

    return (
        <Stack gap={24}>
            <Paper radius="xl" p={28} className="print-hidden">
                <Stack gap={22}>
                    <Flex justify="space-between" align="center" gap={20} wrap="wrap">
                        <Box>
                            <Text fz={22} fw={600}>
                                {title}
                            </Text>
                            <Text fz={15} c="dimmed" mt={4}>
                                {subtitle}
                            </Text>
                        </Box>

                        {canRespond && (
                            <Group gap={12}>
                                <Button
                                    variant="default"
                                    size="md"
                                    leftSection={<IconMessage size={16} />}
                                    onClick={() => {
                                        setActionError(null);
                                        setSendBackOpen(true);
                                    }}
                                >
                                    Send back
                                </Button>
                                <Button
                                    size="md"
                                    leftSection={<IconArrowsLeftRight size={16} />}
                                    onClick={() => openSlotChange(null)}
                                >
                                    Request slot change
                                </Button>
                            </Group>
                        )}
                    </Flex>

                    <ProgressSteps step={step} />

                    {sentBack && (
                        <Alert color="brand" variant="light" title="Sent back to your advisor">
                            {sentBack}. Your advisor can see your comment and update the draft. It
                            stays hidden until they mark it ready for review again.
                        </Alert>
                    )}

                    {phase === "review" && pendingRequests.length > 0 && (
                        <Alert color="orange" variant="light" icon={<IconAlertCircle size={18} />}>
                            <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                                <Text fz={14}>
                                    {pendingRequests.length === 1
                                        ? `Your ${pendingRequests[0]!.courseCode} ${pendingRequests[0]!.sessionType} request is waiting for your advisor.`
                                        : `${pendingRequests.length} slot-change requests are waiting for your advisor.`}{" "}
                                    Your schedule stays in review until they are answered.
                                </Text>
                                <Button
                                    variant="subtle"
                                    color="orange"
                                    size="compact-sm"
                                    onClick={() => selectTab("requests")}
                                >
                                    View request
                                </Button>
                            </Flex>
                        </Alert>
                    )}

                    {(schedule?.revisionComments?.length ?? 0) > 0 && phase !== "processed" && (
                        <Box>
                            <Text fz={13} fw={600} c="dimmed" mb={6}>
                                Your earlier comments
                            </Text>
                            <Stack gap={6}>
                                {schedule!.revisionComments.map((item) => (
                                    <Text key={`${item.createdAt}-${item.body}`} fz={14}>
                                        “{item.body}”{" "}
                                        <Text component="span" fz={12} c="dimmed">
                                            · {new Date(item.createdAt).toLocaleDateString()}
                                        </Text>
                                    </Text>
                                ))}
                            </Stack>
                        </Box>
                    )}
                </Stack>
            </Paper>

            <Tabs value={tab} onChange={selectTab} variant="pills" radius="xl" keepMounted={false}>
                <Tabs.List className="print-hidden" mb={20}>
                    <Tabs.Tab value="schedule">Schedule</Tabs.Tab>
                    <Tabs.Tab value="courses">Courses</Tabs.Tab>
                    <Tabs.Tab
                        value="requests"
                        rightSection={
                            pendingRequests.length > 0 ? (
                                <Badge size="sm" color="orange" variant="filled" circle>
                                    {pendingRequests.length}
                                </Badge>
                            ) : undefined
                        }
                    >
                        Slot changes
                    </Tabs.Tab>
                    <Tabs.Tab
                        value="preferences"
                        rightSection={
                            unmetPreferences.length > 0 ? (
                                <Badge size="sm" color="orange" variant="light" circle>
                                    !
                                </Badge>
                            ) : undefined
                        }
                    >
                        Preferences
                    </Tabs.Tab>
                </Tabs.List>

                <Tabs.Panel value="schedule">
                    {schedule && phase !== "preparing" ? (
                        <Stack gap={20}>
                            {slotChangeSent && (
                                <Alert color="green" variant="light" className="print-hidden">
                                    Request sent. You can follow it in the Slot changes tab.
                                </Alert>
                            )}

                            <Box id="printable-schedule">
                                {useSlotGrid ? (
                                    <StudentTimetable
                                        schedule={schedule}
                                        pendingKeys={pendingKeys}
                                        onRequestChange={canRespond ? openSlotChange : undefined}
                                    />
                                ) : (
                                    <Paper radius="xl" p={24}>
                                        <WeeklyScheduleCalendar schedule={schedule} />
                                    </Paper>
                                )}
                            </Box>

                            <SlotChangeRequestModal
                                key={slotChangeOpenings}
                                meetings={schedule.meetings}
                                opened={slotChangeOpen}
                                initialMeeting={slotChangeFor}
                                onClose={() => setSlotChangeOpen(false)}
                                onSubmitted={() => {
                                    setSlotChangeSent(true);
                                    loadRequests();
                                }}
                            />
                        </Stack>
                    ) : (
                        <Paper radius="xl" p={40}>
                            <Stack align="center" gap={10}>
                                <IconCalendarOff size={30} color="var(--mantine-color-gray-5)" />
                                <Text fw={600}>Your schedule isn't available yet</Text>
                                <Text fz={14} c="dimmed" ta="center" maw={440}>
                                    {unavailable ??
                                        "Your advisor is working on it. Meanwhile, make sure your preferences are up to date."}
                                </Text>
                                {preferences?.isOpen && (
                                    <Button
                                        variant="light"
                                        mt={6}
                                        onClick={() => selectTab("preferences")}
                                    >
                                        Review my preferences
                                    </Button>
                                )}
                            </Stack>
                        </Paper>
                    )}
                </Tabs.Panel>

                <Tabs.Panel value="courses">
                    <Stack gap={20}>
                        {coursesError && <Alert color="red">{coursesError}</Alert>}
                        {courses ? (
                            <RegisteredCourses
                                courses={courses.courses}
                                totalCreditHours={courses.totalRegisteredCreditHours}
                                creditHoursComplete={courses.creditHoursComplete}
                            />
                        ) : (
                            !coursesError && (
                                <Paper radius="xl" p={32}>
                                    <Text c="dimmed">No registered courses yet.</Text>
                                </Paper>
                            )
                        )}
                        {courses && schedule && phase !== "preparing" && (
                            <ScheduleExportActions
                                schedule={schedule}
                                courses={courses.courses}
                                totalCreditHours={courses.totalRegisteredCreditHours}
                            />
                        )}
                    </Stack>
                </Tabs.Panel>

                <Tabs.Panel value="requests">
                    <Stack gap={20}>
                        {requestsError && <Alert color="red">{requestsError}</Alert>}
                        <SlotChangeRequestList
                            requests={requests}
                            onUpdated={(request) =>
                                setRequests((current) =>
                                    current.map((item) =>
                                        item.id === request.id ? request : item,
                                    ),
                                )
                            }
                            emptyText={
                                canRespond
                                    ? "No slot-change requests yet. Use the ⇄ button on a class, or “Request slot change” above, to ask for a different slot."
                                    : "No slot-change requests. You can ask for a different slot while your schedule is ready for review."
                            }
                        />
                    </Stack>
                </Tabs.Panel>

                <Tabs.Panel value="preferences">
                    <Stack gap={20}>
                        <UnmetPreferencesAlert items={unmetPreferences} />
                        <MyPreferencesForm onUnmetChange={setUnmetPreferences} />
                    </Stack>
                </Tabs.Panel>
            </Tabs>

            <Modal
                opened={sendBackOpen}
                onClose={() => setSendBackOpen(false)}
                title="Send your schedule back"
                radius="lg"
                centered
            >
                <Stack gap={14}>
                    <Text fz={14} c="dimmed">
                        Tell your advisor what to change. The schedule goes back to them and stays
                        hidden until they mark it ready again.
                    </Text>
                    {actionError && <Alert color="red">{actionError}</Alert>}
                    <Textarea
                        label="What should change?"
                        placeholder="Please move the Tuesday lecture to Thursday morning."
                        minRows={4}
                        maxLength={1000}
                        value={comment}
                        onChange={(event) => setComment(event.currentTarget.value)}
                        required
                    />
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setSendBackOpen(false)}>
                            Cancel
                        </Button>
                        <Button loading={sending} onClick={() => void handleSendBack()}>
                            Send to advisor
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
