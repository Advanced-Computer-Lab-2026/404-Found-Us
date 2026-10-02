import type {
    LoginInput,
    ForgotPasswordRequestInput,
    ForgotPasswordVerifyInput,
} from "@404-found-us/shared";
import { apiRequest } from "./client.ts";

export interface SessionUser {
    id: string;
    fullName: string;
    email: string;
    role: string;
}

export function login(input: LoginInput): Promise<{ message: string; user: SessionUser }> {
    return apiRequest("/auth/login", { method: "POST", body: input });
}

export function logout(): Promise<{ message: string }> {
    return apiRequest("/auth/logout", { method: "POST" });
}

export function requestPasswordReset(
    input: ForgotPasswordRequestInput,
): Promise<{ message: string }> {
    return apiRequest("/auth/forgot-password/request", { method: "POST", body: input });
}

export function verifyPasswordReset(
    input: ForgotPasswordVerifyInput,
): Promise<{ message: string }> {
    return apiRequest("/auth/forgot-password/verify", { method: "POST", body: input });
}
