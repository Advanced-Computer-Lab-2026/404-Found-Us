import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Alert, Avatar, Badge, Box, Button, Group, Loader, Modal, Paper, Stack, Text, Title } from "@mantine/core";
import { IconArrowLeft, IconArrowRight, IconChevronRight } from "@tabler/icons-react";
import { AppHeader } from "../../components/AppHeader.tsx";
import { AdvisingSlotManager } from "../../components/AdvisingSlotManager.tsx";
import { WeeklyScheduleCalendar } from "../../components/WeeklySchedule.tsx";
import { getAdvisingCourseSlots, getAdvisingScheduleDetails, type AdvisingCourseSlots, type AdvisingScheduleDetails } from "../../api/advisingSchedules.ts";
import type { WeeklySchedule } from "../../api/schedules.ts";
import { getActiveTerm, getTerm } from "../../api/terms.ts";
import { getStudentById, type StudentDetails } from "../../api/students.ts";

type PageData = AdvisingScheduleDetails & { student: StudentDetails; termName: string; termSeason: string; termActive: boolean };

export function AdvisingSlotSelectionPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const requestedTermId = searchParams.get("termId");
    const [data, setData] = useState<PageData | null>(null);
    const [catalogue, setCatalogue] = useState<Record<string, AdvisingCourseSlots>>({});
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [pickerOpened, setPickerOpened] = useState(false);
    const [focusedCourseId, setFocusedCourseId] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        async function load() {
            if (!studentId) { setError("Student ID is missing."); setLoading(false); return; }
            setLoading(true); setError(null);
            try {
                const [student, term] = await Promise.all([getStudentById(studentId), requestedTermId ? getTerm(requestedTermId) : getActiveTerm()]);
                if (!term) throw new Error("No active academic term is configured.");
                const details = await getAdvisingScheduleDetails(studentId, term._id);
                if (!details) throw new Error("No advising draft exists for this student and term.");
                const courses = [...details.schedule.mandatoryCourses, ...details.schedule.additionalCourses];
                const entries = await Promise.all(courses.map(async (course) => [course.course, await getAdvisingCourseSlots(studentId, term._id, course.course)] as const));
                if (!cancelled) { setData({ ...details, student, termName: term.name, termSeason: term.season, termActive: term.isActive }); setCatalogue(Object.fromEntries(entries)); }
            } catch (reason) { if (!cancelled) setError(reason instanceof Error ? reason.message : "Unable to load slot selection."); }
            finally { if (!cancelled) setLoading(false); }
        }
        void load(); return () => { cancelled = true; };
    }, [studentId, requestedTermId]);

    const calendar = useMemo<WeeklySchedule | null>(() => {
        if (!data) return null;
        const selectedCourses = [...data.schedule.mandatoryCourses, ...data.schedule.additionalCourses];
        const meetings = data.schedule.selectedSlots.flatMap((selected) => {
            const slot = catalogue[selected.course]?.offering.slots.find((item) => item.id === selected.slotId);
            const course = selectedCourses.find((item) => item.course === selected.course);
            if (!slot || !course) return [];
            return [{ courseCode: course.courseCode, courseName: course.courseName, sessionType: slot.type.toLowerCase() as "lecture" | "tutorial" | "lab", groupNumber: Number(/\d+/.exec(slot.groupNumber)?.[0] ?? 1), day: slot.day, startTime: slot.startTime, endTime: slot.endTime, location: slot.room }];
        });
        return { student: { studentId: data.student.studentId, fullName: data.student.fullName, email: data.student.email, role: data.student.studentType, major: data.student.major, currentSemester: data.student.currentSemester }, term: { id: data.schedule.termId, name: data.termName, academicYear: "", season: data.termSeason }, kind: "advising", status: data.schedule.status, statusLabel: "Draft", readOnly: false, revisionComments: [], week: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"].map((day) => ({ day, isDayOff: false })), daysOff: [], meetings };
    }, [catalogue, data]);

    const studentPath = `/advising-students/${encodeURIComponent(studentId ?? "")}`;
    const reviewPath = `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule/review?termId=${encodeURIComponent(data?.schedule.termId ?? requestedTermId ?? "")}`;
    const courses = data ? [...data.schedule.mandatoryCourses, ...data.schedule.additionalCourses] : [];
    const focusedCourse = courses.find((course) => course.course === focusedCourseId) ?? null;
    return <Stack gap="lg">
        <Button component={Link} to={studentPath} variant="subtle" color="gray" size="compact-sm" leftSection={<IconArrowLeft size={16} />} style={{ alignSelf: "flex-start", paddingLeft: 0 }}>Back to Student</Button>
        <AppHeader title="Create advising schedule." subtitle="Select the slots for this student’s schedule" />
        {loading ? <Group justify="center" py={60}><Loader /><Text c="dimmed">Loading draft slots…</Text></Group> : error ? <Alert color="red" title="Unable to open slot selection">{error}</Alert> : data ? <>
            <Group justify="space-between" align="center" gap="md" py={8}>
                <Group gap={12} wrap="nowrap"><Avatar color="brand" radius="xl" size={46}>{data.student.fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</Avatar><Box><Text fw={600} size="md">{data.student.fullName}</Text><Text size="sm" c="dimmed">{data.student.studentId} · {data.student.major === "CS" ? "Computer Science" : "Digital Media Engineering"}</Text></Box></Group>
                <Group gap={24}><Box><Text size="xs" c="dimmed">Current semester</Text><Text size="sm" fw={600}>Semester {data.student.currentSemester}</Text></Box><Box><Text size="xs" c="dimmed">Academic term</Text><Text size="sm" fw={600}>{data.termName}</Text></Box></Group>
            </Group>
            <Group gap="sm" pb="md" style={{ borderBottom: "1px solid var(--mantine-color-gray-3)" }}><Text size="sm" c="dimmed">1 · Courses</Text><IconChevronRight size={14} color="gray" /><Badge color="brand" variant="light" size="lg" radius="sm" tt="none">2 · Slots</Badge><IconChevronRight size={14} color="gray" /><Text size="sm" c="dimmed">3 · Review</Text></Group>
            <Group justify="space-between" align="center">
                <div><Title order={3}>Assign a course</Title><Text size="sm" c="dimmed">Choose one draft course, then manage its available slots.</Text></div>
                <Button onClick={() => setPickerOpened(true)} disabled={courses.length === 0}>Select a course</Button>
            </Group>
            {focusedCourse ? <Paper withBorder p="md" radius="md"><Group justify="space-between"><div><Text fw={700}>{focusedCourse.courseCode}</Text><Text size="sm" c="dimmed">{focusedCourse.courseName} · {focusedCourse.creditHours} credit hours</Text></div><AdvisingSlotManager studentId={data.student.studentId} termId={data.schedule.termId} schedule={data.schedule} course={focusedCourse} disabled={data.schedule.status !== "draft" || !data.termActive} onUpdated={(schedule) => setData((current) => current ? { ...current, schedule } : current)} /></Group></Paper> : <Alert color="blue">Select a course to manage its lecture, tutorial, and lab slots.</Alert>}
            <Paper withBorder p="lg" radius="md">
                {calendar && <WeeklyScheduleCalendar schedule={calendar} />}
            </Paper>
            <Modal opened={pickerOpened} onClose={() => setPickerOpened(false)} title="Select a course" centered>
                <Stack>{courses.map((course) => <Button key={course.course} variant="light" justify="space-between" onClick={() => { setFocusedCourseId(course.course); setPickerOpened(false); }}><span>{course.courseCode}</span><span>{course.courseName}</span></Button>)}</Stack>
            </Modal>
            <Group justify="flex-end"><Button color="brand" rightSection={<IconArrowRight size={18} />} onClick={() => navigate(reviewPath)}>Continue to review</Button></Group>
        </> : null}
    </Stack>;
}
