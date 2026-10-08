import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { getAdvisingStudentsForHistory } from "../api/advisors";

interface AdvisingStudent {
    studentId: string;
    fullName: string;
    major: string;
    currentSemester: number;
    gpa: number | null;
    completedHours: number | null;
}

export function AdvisingHistoryListPage() {
    const navigate = useNavigate();

    const [students, setStudents] = useState<AdvisingStudent[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");

    useEffect(() => {
        async function loadStudents() {
            try {
                setLoading(true);
                setError(null);

                const data = await getAdvisingStudentsForHistory();
                setStudents(data);
            } catch (err) {
                setError(
                    err instanceof Error
                        ? err.message
                        : "Failed to load advising students",
                );
            } finally {
                setLoading(false);
            }
        }

        void loadStudents();
    }, []);

    const filteredStudents = students.filter((student) => {
        const query = search.toLowerCase().trim();

        if (!query) {
            return true;
        }

        return (
            student.fullName.toLowerCase().includes(query) ||
            student.studentId.toLowerCase().includes(query) ||
            student.major.toLowerCase().includes(query)
        );
    });

    function openAcademicHistory(studentId: string) {
        navigate(
            `/advising-history/${encodeURIComponent(studentId)}`,
        );
    }

    if (loading) {
        return (
            <main style={{ padding: "2rem" }}>
                <h1>Advising Students Academic History</h1>
                <p>Loading advising students...</p>
            </main>
        );
    }

    if (error) {
        return (
            <main style={{ padding: "2rem" }}>
                <h1>Advising Students Academic History</h1>
                <p>{error}</p>
            </main>
        );
    }

    return (
        <main style={{ padding: "2rem" }}>
            <h1>Advising Students Academic History</h1>

            <p>
                Select an advising student to view their academic
                history.
            </p>

            <div style={{ marginBottom: "1.5rem" }}>
                <input
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by name, ID, or major..."
                    style={{
                        width: "100%",
                        maxWidth: "450px",
                        padding: "0.75rem",
                        fontSize: "1rem",
                    }}
                />
            </div>

            {filteredStudents.length === 0 ? (
                <p>No advising students found.</p>
            ) : (
                <div style={{ overflowX: "auto" }}>
                    <table
                        style={{
                            width: "100%",
                            borderCollapse: "collapse",
                        }}
                    >
                        <thead>
                            <tr>
                                <th
                                    style={{
                                        textAlign: "left",
                                        padding: "0.75rem",
                                    }}
                                >
                                    Student ID
                                </th>

                                <th
                                    style={{
                                        textAlign: "left",
                                        padding: "0.75rem",
                                    }}
                                >
                                    Name
                                </th>

                                <th
                                    style={{
                                        textAlign: "left",
                                        padding: "0.75rem",
                                    }}
                                >
                                    Major
                                </th>

                                <th
                                    style={{
                                        textAlign: "left",
                                        padding: "0.75rem",
                                    }}
                                >
                                    Semester
                                </th>

                                <th
                                    style={{
                                        textAlign: "left",
                                        padding: "0.75rem",
                                    }}
                                >
                                    GPA
                                </th>

                                <th
                                    style={{
                                        textAlign: "left",
                                        padding: "0.75rem",
                                    }}
                                >
                                    Completed Hours
                                </th>

                                <th
                                    style={{
                                        textAlign: "left",
                                        padding: "0.75rem",
                                    }}
                                >
                                    Action
                                </th>
                            </tr>
                        </thead>

                        <tbody>
                            {filteredStudents.map((student) => (
                                <tr key={student.studentId}>
                                    <td style={{ padding: "0.75rem" }}>
                                        {student.studentId}
                                    </td>

                                    <td style={{ padding: "0.75rem" }}>
                                        {student.fullName}
                                    </td>

                                    <td style={{ padding: "0.75rem" }}>
                                        {student.major}
                                    </td>

                                    <td style={{ padding: "0.75rem" }}>
                                        {student.currentSemester}
                                    </td>

                                    <td style={{ padding: "0.75rem" }}>
                                        {student.gpa ?? "—"}
                                    </td>

                                    <td style={{ padding: "0.75rem" }}>
                                        {student.completedHours ?? "—"}
                                    </td>

                                    <td style={{ padding: "0.75rem" }}>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                openAcademicHistory(
                                                    student.studentId,
                                                )
                                            }
                                        >
                                            View Academic History
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </main>
    );
}