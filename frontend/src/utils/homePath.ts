/** The page each role starts on: where its most common next step is. */
export function homePath(role: string | undefined): string {
    switch (role) {
        case "Normal Student":
        case "Advising Student":
            return "/schedule";
        case "Coordinator":
            return "/pending-work";
        case "Advisor":
            return "/advising-students";
        case "Administrator":
            return "/user-management";
        default:
            return "/profile";
    }
}

/** Where someone was headed when they were asked to sign in. */
export interface SignInState {
    from?: string;
    /** Whose session it was, when one ended. Nobody else is sent to their page. */
    userId?: string;
}
