import { AppHeader } from "../components/AppHeader.tsx";
import { MyAdvisorCard } from "../components/MyAdvisorCard.tsx";
import { ErrorState, PageStack } from "../components/ui/index.tsx";
import { useAuth } from "../context/AuthContext.tsx";

export function MyAdvisorPage() {
    const { user } = useAuth();

    if (user?.role !== "Advising Student") {
        return (
            <PageStack>
                <ErrorState message="Only advising students have an assigned advisor." />
            </PageStack>
        );
    }

    return (
        <PageStack>
            <AppHeader title="My advisor" subtitle="Your assigned advisor's name and GUC email" />
            <MyAdvisorCard />
        </PageStack>
    );
}
