import { useEffect, useState } from "react";
import { Alert, Center, Loader, Stack } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { RegisteredCourses } from "../components/RegisteredCourses.tsx";
import {
    getRegisteredCourses,
    type RegisteredCourses as RegisteredCoursesPayload,
} from "../api/scheduleCourses.ts";
import { ApiError } from "../api/client.ts";

export function MyCoursesPage() {
    const [courses, setCourses] = useState<RegisteredCoursesPayload | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;

        getRegisteredCourses()
            .then((result) => {
                if (!cancelled) setCourses(result);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(
                        err instanceof ApiError ? err.message : "Could not load registered courses",
                    );
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <Stack gap={24}>
            <AppHeader
                title="My Courses"
                subtitle="View your registered courses and assigned sessions"
            />
            {loading && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}
            {error && <Alert color="red">{error}</Alert>}
            {courses && (
                <RegisteredCourses
                    courses={courses.courses}
                    totalCreditHours={courses.totalRegisteredCreditHours}
                    creditHoursComplete={courses.creditHoursComplete}
                />
            )}
        </Stack>
    );
}
