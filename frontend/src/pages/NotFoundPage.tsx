import { Button, Stack } from "@mantine/core";
import { IconMapOff } from "@tabler/icons-react";
import { Link } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { EmptyState } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { homePath } from "../utils/homePath.ts";

export function NotFoundPage() {
    const { user } = useAuth();
    return (
        <Stack gap={24}>
            <AppHeader title="Page not found" subtitle="This address doesn't lead anywhere" />
            <EmptyState
                framed
                icon={<IconMapOff size={24} />}
                title="We couldn't find that page"
                text="The link may be old or mistyped. Your work is safe."
                action={
                    <Button component={Link} to={homePath(user?.role)} mt={8}>
                        Go to your home page
                    </Button>
                }
            />
        </Stack>
    );
}
