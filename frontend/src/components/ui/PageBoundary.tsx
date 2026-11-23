import { Component, Suspense, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router";
import { ErrorState, LoadingState } from "./PageStates.tsx";

interface BoundaryProps {
    /** The page being shown; a new one clears the error of the last. */
    page: string;
    children: ReactNode;
}

class Boundary extends Component<BoundaryProps, { failed: boolean; page: string }> {
    state = { failed: false, page: this.props.page };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    static getDerivedStateFromProps(props: BoundaryProps, state: { page: string }) {
        return props.page === state.page ? null : { failed: false, page: props.page };
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error(error, info.componentStack);
    }

    render() {
        if (!this.state.failed) return this.props.children;
        // A page that did not download (after an update, or offline) needs a reload.
        return (
            <ErrorState
                title="This page could not be shown"
                message="Something went wrong while opening it. Reloading usually fixes it."
                onRetry={() => window.location.reload()}
            />
        );
    }
}

/** Pages are downloaded when first opened; the menu stays while one loads or fails. */
export function PageBoundary({ children }: { children: ReactNode }) {
    const { pathname } = useLocation();
    return (
        <Boundary page={pathname}>
            <Suspense fallback={<LoadingState label="Loading page" />}>{children}</Suspense>
        </Boundary>
    );
}
