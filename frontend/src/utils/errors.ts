import { ApiError } from "../api/client.ts";

/** The server's own message when it sent one, otherwise a message that is safe to show. */
export function errorMessage(
    error: unknown,
    fallback = "Something went wrong. Please try again.",
): string {
    return error instanceof ApiError ? error.message : fallback;
}
