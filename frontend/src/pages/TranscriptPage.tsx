import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Loader,
    Paper,
    Select,
    Stack,
    Table,
    Text,
} from "@mantine/core";
import { IconAlertCircle, IconChevronLeft, IconDownload } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    downloadAdvisingStudentTranscriptPdf,
    getAdvisingStudentTranscript,
    type AdvisingStudentTranscript,
    type TranscriptTerm,
} from "../api/advisors.ts";

function formatOptionalNumber(value: number | null): string {
    if (value == null || Number.isNaN(value)) {
        return "—";
    }

    return String(value);
}

function formatGpa(value: number | null): string {
    if (value == null || Number.isNaN(value)) {
        return "—";
    }

    return value.toFixed(2);
}

function statusColor(status: string): string {
    switch (status) {
        case "completed":
            return "green";
        case "failed":
            return "red";
        case "current":
            return "blue";
        default:
            return "gray";
    }
}

// Req 55: transcript for one attended academic year
export function TranscriptPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const { studentId: routeStudentId } = useParams<{ studentId?: string }>();
    const { user } = useAuth();

    const resolvedStudentId =
        routeStudentId ?? (user?.role === "Advising Student" ? user.studentId : undefined);

    const isStaffView = user?.role === "Advisor" || user?.role === "Coordinator";

    // Student summary and attended years (first request)
    const [summary, setSummary] = useState<AdvisingStudentTranscript | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Terms of the selected year (second request)
    const [selectedYear, setSelectedYear] = useState<string | null>(null);
    const [terms, setTerms] = useState<TranscriptTerm[]>([]);
    const [yearLoading, setYearLoading] = useState(false);
    const [yearError, setYearError] = useState<string | null>(null);

    // 6c: which part of the year (Winter, Spring, ...) is shown; defaults to the first one.
    const [selectedSeason, setSelectedSeason] = useState<TranscriptTerm["season"] | null>(null);
    const activeTerm = terms.find((term) => term.season === selectedSeason) ?? terms[0] ?? null;

    // Req 56: PDF download of the displayed year
    const [downloading, setDownloading] = useState(false);
    const [downloadError, setDownloadError] = useState<string | null>(null);

    useEffect(() => {
        if (!resolvedStudentId) {
            setLoading(false);
            setError("No student selected.");
            return;
        }

        const id = resolvedStudentId;
        let cancelled = false;

        async function loadYears() {
            try {
                setLoading(true);
                setError(null);

                const data = await getAdvisingStudentTranscript(id);

                if (!cancelled) {
                    setSummary(data);
                    setSelectedYear(data.academicYears[0] ?? null);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load transcript.");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadYears();

        return () => {
            cancelled = true;
        };
    }, [resolvedStudentId]);

    useEffect(() => {
        if (!resolvedStudentId || !selectedYear) {
            setTerms([]);
            return;
        }

        const id = resolvedStudentId;
        const year = selectedYear;
        let cancelled = false;

        async function loadYear() {
            try {
                setYearLoading(true);
                setYearError(null);

                const data = await getAdvisingStudentTranscript(id, year);

                if (!cancelled) {
                    setTerms(data.terms);
                }
            } catch (err) {
                if (!cancelled) {
                    setTerms([]);
                    setYearError(
                        err instanceof Error ? err.message : "Failed to load the selected year.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setYearLoading(false);
                }
            }
        }

        void loadYear();

        return () => {
            cancelled = true;
        };
    }, [resolvedStudentId, selectedYear]);

    async function handleDownload() {
        if (!resolvedStudentId || !selectedYear) {
            return;
        }

        try {
            setDownloading(true);
            setDownloadError(null);

            await downloadAdvisingStudentTranscriptPdf(resolvedStudentId, selectedYear);
        } catch (err) {
            setDownloadError(
                err instanceof Error ? err.message : "Failed to download the transcript.",
            );
        } finally {
            setDownloading(false);
        }
    }

    function handleBack() {
        // Return to wherever the transcript was opened from
        if (location.key !== "default") {
            navigate(-1);
            return;
        }

        if (isStaffView && resolvedStudentId) {
            navigate(
                `/advising-students/${encodeURIComponent(resolvedStudentId)}/academic-history`,
            );
            return;
        }

        navigate("/academic-history");
    }

    return (
        <Stack gap={24}>
            <Stack gap={8} align="flex-start">
                {/* Staff come here from a student's details; students use the sidebar. */}
                {isStaffView && (
                    <Button
                        variant="subtle"
                        color="brand"
                        size="compact-md"
                        leftSection={<IconChevronLeft size={18} />}
                        onClick={handleBack}
                        styles={{ root: { paddingLeft: 0 } }}
                    >
                        Back
                    </Button>
                )}

                <AppHeader
                    title="Transcript"
                    subtitle="Results for an attended academic year, including makeup exams"
                />
            </Stack>

            {loading && (
                <Flex justify="center" py={60}>
                    <Loader color="brand" />
                </Flex>
            )}

            {error && !loading && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to load transcript"
                >
                    {error}
                </Alert>
            )}

            {!loading && !error && summary && (
                <>
                    <SummaryCard summary={summary}>
                        {summary.academicYears.length === 0 ? (
                            <Text fz={14} c="dimmed" ml="auto">
                                No attended academic years found.
                            </Text>
                        ) : (
                            <Flex ml="auto" align="flex-end" gap={10}>
                                <Select
                                    label="Academic year"
                                    data={summary.academicYears}
                                    value={selectedYear}
                                    onChange={(year) => {
                                        setSelectedYear(year);
                                        setSelectedSeason(null);
                                        setDownloadError(null);
                                    }}
                                    allowDeselect={false}
                                    w={170}
                                    radius="md"
                                />
                                <Button
                                    color="brand"
                                    radius="md"
                                    leftSection={<IconDownload size={18} />}
                                    onClick={() => void handleDownload()}
                                    loading={downloading}
                                    disabled={!selectedYear || yearLoading || Boolean(yearError)}
                                >
                                    Download PDF
                                </Button>
                            </Flex>
                        )}
                    </SummaryCard>

                    {downloadError && (
                        <Alert
                            icon={<IconAlertCircle size={18} />}
                            color="red"
                            title="Unable to download transcript"
                        >
                            {downloadError}
                        </Alert>
                    )}

                    {yearLoading && (
                        <Flex justify="center" py={40}>
                            <Loader color="brand" />
                        </Flex>
                    )}

                    {yearError && !yearLoading && (
                        <Alert
                            icon={<IconAlertCircle size={18} />}
                            color="red"
                            title="Unable to load the selected year"
                        >
                            {yearError}
                        </Alert>
                    )}

                    {!yearLoading && !yearError && selectedYear && terms.length === 0 && (
                        <Text fz={14} c="dimmed">
                            No transcript records found for {selectedYear}.
                        </Text>
                    )}

                    {!yearLoading && !yearError && activeTerm && (
                        <>
                            {/* 6c: the year's parts side by side; one shown at a time */}
                            <Flex gap={8} wrap="wrap">
                                {terms.map((term) => {
                                    const active = term.season === activeTerm.season;
                                    return (
                                        <Button
                                            key={term.season}
                                            radius="xl"
                                            variant={active ? "filled" : "white"}
                                            color={active ? "brand" : "gray"}
                                            onClick={() => setSelectedSeason(term.season)}
                                            aria-pressed={active}
                                        >
                                            {term.season} · {term.courses.length}
                                        </Button>
                                    );
                                })}
                            </Flex>

                            <TermCard term={activeTerm} />
                        </>
                    )}
                </>
            )}
        </Stack>
    );
}

function SummaryCard({
    summary,
    children,
}: {
    summary: AdvisingStudentTranscript;
    children: ReactNode;
}) {
    return (
        <Paper radius={24} p="16px 22px">
            <Flex align="center" gap={24} wrap="wrap">
                <Box miw={200}>
                    <Text fw={600} fz={18}>
                        {summary.fullName}
                    </Text>
                    <Text fz={12} c="dimmed">
                        {summary.studentId} · {summary.major}
                    </Text>
                </Box>

                <SummaryField label="Assigned advisor">
                    {summary.assignedAdvisor?.fullName ?? "Unassigned"}
                </SummaryField>
                <SummaryField label="GPA">{formatGpa(summary.gpa)}</SummaryField>
                <SummaryField label="Completed hours">
                    {formatOptionalNumber(summary.completedHours)}
                </SummaryField>
                <SummaryField label="Current semester">Sem {summary.currentSemester}</SummaryField>

                {children}
            </Flex>
        </Paper>
    );
}

function SummaryField({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Box pl={22} style={{ borderLeft: "1px solid var(--mantine-color-gray-2)" }}>
            <Text fz={11} c="dimmed">
                {label}
            </Text>
            <Text fz={15} fw={700}>
                {children}
            </Text>
        </Box>
    );
}

function TermCard({ term }: { term: TranscriptTerm }) {
    const hours = term.courses.reduce((total, course) => total + course.creditHours, 0);
    const failed = term.courses.filter((course) => course.status === "failed").length;

    return (
        <Paper radius={24} p="16px 24px">
            <Flex justify="space-between" align="baseline" gap={12} wrap="wrap">
                <Text fz={18} fw={600}>
                    {term.termName}
                </Text>
                <Text fz={13} c="dimmed">
                    {term.courses.length} {term.courses.length === 1 ? "course" : "courses"} ·{" "}
                    {hours} credit hrs{failed > 0 ? ` · ${failed} failed` : ""}
                </Text>
            </Flex>

            <Table.ScrollContainer minWidth={560} mt={6}>
                <Table verticalSpacing={10} horizontalSpacing={0} highlightOnHover>
                    <Table.Thead>
                        <Table.Tr>
                            {["Course", "Name", "Credit hrs", "Grade", "Status"].map((column) => (
                                <Table.Th
                                    key={column}
                                    fz={12}
                                    c="dimmed"
                                    tt="uppercase"
                                    style={{ letterSpacing: 0.3 }}
                                >
                                    {column}
                                </Table.Th>
                            ))}
                        </Table.Tr>
                    </Table.Thead>

                    <Table.Tbody>
                        {term.courses.map((course) => (
                            <Table.Tr key={course.courseCode}>
                                <Table.Td fw={700}>{course.courseCode}</Table.Td>
                                <Table.Td>{course.courseName}</Table.Td>
                                <Table.Td c="dimmed">{course.creditHours}</Table.Td>
                                <Table.Td fw={700}>{course.grade ?? "—"}</Table.Td>
                                <Table.Td>
                                    <Badge
                                        variant="light"
                                        radius="sm"
                                        color={statusColor(course.status)}
                                        tt="capitalize"
                                    >
                                        {course.status}
                                    </Badge>
                                </Table.Td>
                            </Table.Tr>
                        ))}
                    </Table.Tbody>
                </Table>
            </Table.ScrollContainer>
        </Paper>
    );
}
