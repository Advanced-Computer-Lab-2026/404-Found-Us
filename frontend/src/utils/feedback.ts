import { notifications } from "@mantine/notifications";

export function showSuccess(title: string, message?: string) {
    notifications.show({
        title,
        message,
        color: "green",
        autoClose: 4000,
    });
}

export function showError(title: string, message?: string) {
    notifications.show({
        title,
        message,
        color: "red",
        autoClose: 6000,
    });
}

export function showInfo(title: string, message?: string) {
    notifications.show({
        title,
        message,
        color: "brand",
        autoClose: 4000,
    });
}

export function showWarning(title: string, message?: string) {
    notifications.show({
        title,
        message,
        color: "orange",
        autoClose: 5000,
    });
}
