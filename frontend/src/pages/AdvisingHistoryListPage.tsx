import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
    Alert,
    Avatar,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Pagination,
    Paper,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    ThemeIcon,
} from "@mantine/core";
import { IconArrowRight, IconBook2, IconSearch, IconUsers } from "@tabler/icons-react";
import {
    getAdvisingStudentsForHistory,
    type AdvisingStudentHistoryListItem,
} from "../api/advisors.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import "./advisingHistory.css";

export function AdvisingHistoryListPage() {
    const [students, setStudents] = useState<AdvisingStudentHistoryListItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [search, setSearch] = useState("");
    const [major, setMajor] = useState<string | null>(null);
    const [pageSize, setPageSize] = useState("8");
    const [pageState, setPageState] = useState({ key: "", page: 1 });

    useEffect(() => {
        let cancelled = false;
        async function load() {
            setLoading(true);
            setError(null);
            try {
                const data = await getAdvisingStudentsForHistory();
                if (!cancelled) setStudents(data);
            } catch (err) {
                if (!cancelled)
                    setError(
                        err instanceof Error ? err.message : "Failed to load student records.",
                    );
            } finally {
                if (!cancelled) setLoading(false);
            }
        }
        void load();
        return () => {
            cancelled = true;
        };
    }, [attempt]);

    const query = search.trim().toLowerCase();
    const filtered = students.filter(
        (student) =>
            (!major || student.major === major) &&
            (!query ||
                [student.fullName, student.studentId, student.major].some((value) =>
                    value.toLowerCase().includes(query),
                )),
    );
    const filterKey = JSON.stringify([query, major, pageSize]);
    const totalPages = Math.max(1, Math.ceil(filtered.length / Number(pageSize)));
    const page = pageState.key === filterKey ? Math.min(pageState.page, totalPages) : 1;
    const start = (page - 1) * Number(pageSize);
    const visible = filtered.slice(start, start + Number(pageSize));

    return (
        <Stack gap={24} className="advising-history-page">
            <AppHeader
                title="Academic history"
                subtitle="Explore advising students’ academic records and progress"
            />
            <Paper radius={24} p={24} className="history-intro">
                <Group gap={16} wrap="nowrap" align="flex-start">
                    <ThemeIcon size={52} radius={16} variant="white" color="brand">
                        <IconBook2 size={26} />
                    </ThemeIcon>
                    <Box>
                        <Text fz={18} fw={600}>
                            Every student’s academic journey
                        </Text>
                        <Text fz={14} c="dimmed" mt={5} maw={620}>
                            Find a student to review completed courses, current registrations and
                            remaining requirements.
                        </Text>
                    </Box>
                </Group>
            </Paper>
            <Paper radius={24} p={24} withBorder className="history-directory">
                <Stack gap={22}>
                    <Group justify="space-between" gap="md">
                        <Group gap={10}>
                            <Text fz={17} fw={600}>
                                Student records
                            </Text>
                            {!loading && !error && (
                                <Badge variant="light" color="brand" radius="xl">
                                    {students.length}
                                </Badge>
                            )}
                        </Group>
                        <Text fz={13} c="dimmed">
                            Select a student to open their full history
                        </Text>
                    </Group>
                    <div className="history-filters">
                        <TextInput
                            aria-label="Search students"
                            placeholder="Search by student name, ID or major"
                            leftSection={<IconSearch size={18} />}
                            value={search}
                            onChange={(event) => setSearch(event.currentTarget.value)}
                            radius="md"
                            size="md"
                        />
                        <Select
                            aria-label="Filter by major"
                            placeholder="All majors"
                            data={[
                                { value: "CS", label: "Computer Science" },
                                { value: "DMET", label: "Digital Media Engineering" },
                            ]}
                            value={major}
                            onChange={setMajor}
                            clearable
                            radius="md"
                            size="md"
                        />
                    </div>
                    {loading ? (
                        <Center py={70}>
                            <Stack align="center" gap={12}>
                                <Loader size="sm" color="brand" />
                                <Text fz={14} c="dimmed" role="status">
                                    Loading student records…
                                </Text>
                            </Stack>
                        </Center>
                    ) : error ? (
                        <Alert color="red" title="Unable to load student records">
                            <Text fz={14}>{error}</Text>
                            <Button
                                mt="sm"
                                color="red"
                                variant="light"
                                size="compact-sm"
                                onClick={() => setAttempt((value) => value + 1)}
                            >
                                Try again
                            </Button>
                        </Alert>
                    ) : filtered.length === 0 ? (
                        <Stack align="center" gap={12} py={60}>
                            <ThemeIcon size={56} radius="xl" color="gray" variant="light">
                                <IconUsers size={26} />
                            </ThemeIcon>
                            <Text fw={600}>
                                {students.length === 0
                                    ? "No student records yet"
                                    : "No matching students"}
                            </Text>
                            <Text fz={14} c="dimmed" ta="center">
                                {students.length === 0
                                    ? "Advising students will appear here when their records are available."
                                    : "Try a different name, student ID or major."}
                            </Text>
                            {(search || major) && (
                                <Button
                                    variant="light"
                                    color="brand"
                                    onClick={() => {
                                        setSearch("");
                                        setMajor(null);
                                    }}
                                >
                                    Clear filters
                                </Button>
                            )}
                        </Stack>
                    ) : (
                        <>
                            <Table.ScrollContainer minWidth={760}>
                                <Table
                                    verticalSpacing={18}
                                    horizontalSpacing={16}
                                    highlightOnHover
                                    className="history-table"
                                >
                                    <Table.Thead>
                                        <Table.Tr>
                                            <Table.Th>Student</Table.Th>
                                            <Table.Th>Major</Table.Th>
                                            <Table.Th>Semester</Table.Th>
                                            <Table.Th ta="right">GPA</Table.Th>
                                            <Table.Th ta="right">Completed hours</Table.Th>
                                            <Table.Th ta="right">History</Table.Th>
                                        </Table.Tr>
                                    </Table.Thead>
                                    <Table.Tbody>
                                        {visible.map((student) => (
                                            <Table.Tr key={student.studentId}>
                                                <Table.Td>
                                                    <Group gap={12} wrap="nowrap">
                                                        <Avatar
                                                            color="brand"
                                                            variant="light"
                                                            radius="xl"
                                                            size={42}
                                                            aria-hidden="true"
                                                        >
                                                            {student.fullName
                                                                .trim()
                                                                .split(/\s+/)
                                                                .slice(0, 2)
                                                                .map((part) => part[0])
                                                                .join("")
                                                                .toUpperCase()}
                                                        </Avatar>
                                                        <Box>
                                                            <Text fz={14} fw={600}>
                                                                {student.fullName}
                                                            </Text>
                                                            <Text fz={12} c="dimmed" mt={3}>
                                                                {student.studentId}
                                                            </Text>
                                                        </Box>
                                                    </Group>
                                                </Table.Td>
                                                <Table.Td>
                                                    <Badge
                                                        variant="light"
                                                        color={
                                                            student.major === "DMET"
                                                                ? "violet"
                                                                : "brand"
                                                        }
                                                        tt="none"
                                                    >
                                                        {student.major}
                                                    </Badge>
                                                </Table.Td>
                                                <Table.Td>
                                                    <Text fz={14}>
                                                        Semester {student.currentSemester}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td ta="right">
                                                    <Text fz={14} fw={600}>
                                                        {student.gpa == null
                                                            ? "—"
                                                            : student.gpa.toFixed(2)}
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td ta="right">
                                                    <Text fz={14} fw={500}>
                                                        {student.completedHours ?? "—"}
                                                        <Text component="span" fz={12} c="dimmed">
                                                            {" "}
                                                            hrs
                                                        </Text>
                                                    </Text>
                                                </Table.Td>
                                                <Table.Td ta="right">
                                                    <Button
                                                        component={Link}
                                                        to={`/advising-history/${encodeURIComponent(student.studentId)}`}
                                                        variant="light"
                                                        color="brand"
                                                        radius="md"
                                                        size="sm"
                                                        rightSection={<IconArrowRight size={15} />}
                                                        aria-label={`View academic history for ${student.fullName}`}
                                                    >
                                                        View history
                                                    </Button>
                                                </Table.Td>
                                            </Table.Tr>
                                        ))}
                                    </Table.Tbody>
                                </Table>
                            </Table.ScrollContainer>
                            <Group justify="space-between" gap="md" className="history-pagination">
                                <Group gap={12}>
                                    <Text fz={13} c="dimmed">
                                        Showing {start + 1}–
                                        {Math.min(start + Number(pageSize), filtered.length)} of{" "}
                                        {filtered.length}
                                    </Text>
                                    <Select
                                        aria-label="Students per page"
                                        data={["8", "16", "24", "50"]}
                                        value={pageSize}
                                        onChange={(value) => setPageSize(value ?? "8")}
                                        w={76}
                                        size="xs"
                                        radius="md"
                                        allowDeselect={false}
                                    />
                                </Group>
                                <Pagination
                                    total={totalPages}
                                    value={page}
                                    onChange={(value) =>
                                        setPageState({ key: filterKey, page: value })
                                    }
                                    color="brand"
                                    radius="md"
                                    size="sm"
                                />
                            </Group>
                        </>
                    )}
                </Stack>
            </Paper>
        </Stack>
    );
}
