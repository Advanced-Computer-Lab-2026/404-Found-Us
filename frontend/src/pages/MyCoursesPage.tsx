import { Stack } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { RegisteredCourses } from "../components/RegisteredCourses.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { getRegisteredCourses } from "../api/scheduleCourses.ts";
import { useLoad } from "../hooks/useLoad.ts";

export function MyCoursesPage() {
    const { data, error, reload } = useLoad(getRegisteredCourses, "", {
        fallback: "Could not load registered courses.",
    });

    return (
        <Stack gap={24}>
            <AppHeader
                title="My courses"
                subtitle="View your registered courses and assigned sessions"
            />
            {error && <ErrorState message={error} onRetry={reload} />}
            {!data && !error && <LoadingState />}
            {data && (
                <RegisteredCourses
                    courses={data.courses}
                    totalCreditHours={data.totalRegisteredCreditHours}
                    creditHoursComplete={data.creditHoursComplete}
                />
            )}
        </Stack>
    );
}
