import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Flex,
    Loader,
    Paper,
    Select,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconChevronRight,
    IconSearch,
} from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import {
    getAdvisingStudentsForHistory,
    type AdvisingStudentHistoryListItem,
} from "../api/advisors.ts";

const tableColumns =
    "minmax(220px, 2fr) 110px 90px 80px 90px 130px 24px";

function initialsOf(fullName: string): string {
    return fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
}

function gpaColor(gpa: number): string {
    if (gpa >= 3) return "green";
    if (gpa >= 2) return "yellow";
    return "red";
}

function HeaderCell({ label }: { label: string }) {
    return (
        <Text fz={11} fw={500} c="dimmed" tt="uppercase" lts={0.6}>
            {label}
        </Text>
    );
}

function TableHeader() {
    return (
        <Box
            px="lg"
            py={14}
            bg="gray.0"
            style={{
                borderBottom: "1px solid var(--mantine-color-gray-2)",
                display: "grid",
                gridTemplateColumns: tableColumns,
                alignItems: "center",
                columnGap: 12,
            }}
        >
            <HeaderCell label="Student" />
            <HeaderCell label="ID" />
            <HeaderCell label="Major" />
            <HeaderCell label="Sem" />
            <HeaderCell label="GPA" />
            <HeaderCell label="Completed hours" />
            <span />
        </Box>
    );
}

function StudentRow({
    student,
    last,
    onOpen,
}: {
    student: AdvisingStudentHistoryListItem;
    last: boolean;
    onOpen: () => void;
}) {
    return (
        <Box
            px="lg"
            py={13}
            role="link"
            tabIndex={0}
            aria-label={`View academic history of ${student.fullName}`}
            onClick={onOpen}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onOpen();
                }
            }}
            style={{
                cursor: "pointer",
                borderBottom: last
                    ? undefined
                    : "1px solid var(--mantine-color-gray-2)",
                display: "grid",
                gridTemplateColumns: tableColumns,
                alignItems: "center",
                columnGap: 12,
            }}
        >
            <Flex align="center" gap={12} style={{ minWidth: 0 }}>
                <Flex
                    w={42}
                    h={42}
                    align="center"
                    justify="center"
                    style={{
                        borderRadius: "50%",
                        background: "var(--mantine-color-brand-0)",
                        flexShrink: 0,
                    }}
                >
                    <Text fw={500} fz={14} c="brand">
                        {initialsOf(student.fullName)}
                    </Text>
                </Flex>
                <Text fw={600} fz={14} truncate>
                    {student.fullName}
                </Text>
            </Flex>

            <Text fz={13} fw={500}>
                {student.studentId}
            </Text>

            <Text fz={13} c="dimmed">
                {student.major}
            </Text>

            <Text fz={13} c="dimmed">
                Sem {student.currentSemester}
            </Text>

            {student.gpa === null ? (
                <Text fz={13} c="dimmed">
                    -
                </Text>
            ) : (
                <Badge
                    variant="light"
                    color={gpaColor(student.gpa)}
                    w="fit-content"
                >
                    {student.gpa.toFixed(2)}
                </Badge>
            )}

            <Text fz={13} c="dimmed">
                {student.completedHours ?? "-"}
            </Text>

            <Flex justify="flex-end">
                <IconChevronRight
                    size={18}
                    color="var(--mantine-color-dark-5)"
                />
            </Flex>
        </Box>
    );
}

export function AdvisingHistoryListPage() {
    const navigate = useNavigate();

    const [students, setStudents] = useState<
        AdvisingStudentHistoryListItem[]
    >([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [major, setMajor] = useState<string | null>(null);
    const [semester, setSemester] = useState<string | null>(null);

    useEffect(() => {
        let active = true;

        getAdvisingStudentsForHistory()
            .then((data) => {
                if (active) setStudents(data);
            })
            .catch((err: unknown) => {
                if (!active) return;
                setError(
                    err instanceof Error
                        ? err.message
                        : "Failed to load advising students.",
                );
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, []);

    const majorOptions = useMemo(
        () => [...new Set(students.map((s) => s.major))].sort(),
        [students],
    );

    const semesterOptions = useMemo(
        () =>
            [...new Set(students.map((s) => s.currentSemester))]
                .sort((a, b) => a - b)
                .map(String),
        [students],
    );

    const filteredStudents = useMemo(() => {
        const query = search.toLowerCase().trim();

        return students.filter(
            (student) =>
                (!major || student.major === major) &&
                (!semester ||
                    String(student.currentSemester) === semester) &&
                (!query ||
                    student.fullName.toLowerCase().includes(query) ||
                    student.studentId.toLowerCase().includes(query)),
        );
    }, [students, search, major, semester]);

    const hasFilters = Boolean(search.trim() || major || semester);

    return (
        <Stack gap={24}>
            <AppHeader
                title="Advising History"
                subtitle="Select an advising student to view their academic history"
            />

            <Paper
                bg="white"
                radius={24}
                p="lg"
                withBorder
                style={{ borderColor: "var(--mantine-color-gray-1)" }}
            >
                <Stack gap={16} mb={16}>
                    <TextInput
                        placeholder="Search by name or student ID"
                        leftSection={<IconSearch size={18} />}
                        value={search}
                        onChange={(event) =>
                            setSearch(event.currentTarget.value)
                        }
                        radius="md"
                        styles={{ input: { height: 45 } }}
                    />

                    <Flex gap={12} wrap="wrap">
                        <Select
                            label="Major"
                            placeholder="All majors"
                            data={majorOptions}
                            value={major}
                            onChange={setMajor}
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />
                        <Select
                            label="Semester"
                            placeholder="All semesters"
                            data={semesterOptions}
                            value={semester}
                            onChange={setSemester}
                            clearable
                            radius="md"
                            style={{ flex: "1 1 180px" }}
                        />
                    </Flex>
                </Stack>

                {error && (
                    <Alert
                        color="red"
                        icon={<IconAlertCircle size={18} />}
                        title="Unable to load advising students"
                    >
                        {error}
                    </Alert>
                )}

                {loading && (
                    <Flex justify="center" align="center" gap={12} py={48}>
                        <Loader size="sm" />
                        <Text fz={13} c="dimmed">
                            Loading advising students...
                        </Text>
                    </Flex>
                )}

                {!loading && !error && (
                    <>
                        <Text fz={12} c="dimmed" mb={8}>
                            {filteredStudents.length} of {students.length}{" "}
                            advising students
                        </Text>

                        {filteredStudents.length === 0 ? (
                            <Text ta="center" c="dimmed" py={48}>
                                {hasFilters
                                    ? "No advising students match your filters."
                                    : "No advising students found."}
                            </Text>
                        ) : (
                            <Box style={{ overflowX: "auto" }}>
                                <Box miw={760}>
                                    <TableHeader />
                                    {filteredStudents.map((student, index) => (
                                        <StudentRow
                                            key={student.studentId}
                                            student={student}
                                            last={
                                                index ===
                                                filteredStudents.length - 1
                                            }
                                            onOpen={() =>
                                                navigate(
                                                    `/advising-history/${encodeURIComponent(student.studentId)}`,
                                                )
                                            }
                                        />
                                    ))}
                                </Box>
                            </Box>
                        )}
                    </>
                )}
            </Paper>
        </Stack>
    );
}
