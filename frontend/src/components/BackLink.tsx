import { Button } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useLocation, useNavigate } from "react-router";
import { useAuth } from "../context/AuthContext.tsx";
import { previousPage } from "../utils/pageHistory.ts";
import { parentPage } from "../utils/parentPage.ts";

/**
 * Above the title of every inner page: returns to the page the user came from
 * and names it, or to the page this one belongs under when there is no previous
 * page. Pages in the sidebar have none.
 */
export function BackLink() {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    const { user } = useAuth();

    const parent = parentPage(pathname, search, user?.role);
    if (!parent) return null;

    const previous = previousPage(pathname + search);

    return (
        <Button
            className="print-hidden"
            variant="subtle"
            color="gray"
            size="compact-md"
            w="fit-content"
            mb={-16}
            ml={-8}
            px={8}
            leftSection={<IconArrowLeft size={16} />}
            aria-label={`Back to ${previous?.name ?? parent.name}`}
            onClick={() => {
                if (previous) void navigate(-previous.steps);
                else void navigate(parent.path, { replace: true });
            }}
        >
            {previous ? (previous.name ?? "Back") : parent.name}
        </Button>
    );
}
