/**
 * VITE_FORMS_URL is the hostname that only serves forms, for example
 * https://forms.scheduling.guc.edu.eg.test. Without it, forms live under /f/ here.
 */
const FORMS_URL: string | undefined = import.meta.env.VITE_FORMS_URL?.replace(/\/$/, "");

export const onFormsHost =
    FORMS_URL !== undefined && new URL(FORMS_URL).host === window.location.host;

/** The link a creator copies and shares. */
export function formLink(publicId: string): string {
    return FORMS_URL ? `${FORMS_URL}/${publicId}` : `${window.location.origin}/f/${publicId}`;
}
