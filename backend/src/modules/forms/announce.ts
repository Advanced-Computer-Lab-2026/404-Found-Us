import type { PublishOptions } from "@404-found-us/shared";
import { env } from "../../config/env.js";
import { sendMail } from "../../utils/mailer.js";
import { notify } from "../notifications/notify.js";
import type { UserDocument } from "../users/User.js";
import type { IForm } from "./Form.js";

export function formUrl(publicId: string): string {
    const trim = (url: string) => url.replace(/\/$/, "");
    return env.FORMS_URL
        ? `${trim(env.FORMS_URL)}/${publicId}`
        : `${trim(env.CLIENT_URL ?? "http://localhost:5173")}/f/${publicId}`;
}

/** One email at a time, so a large audience does not flood the mail server. */
async function emailAll(recipients: UserDocument[], subject: string, text: string) {
    let failed = 0;
    for (const { email } of recipients) {
        try {
            await sendMail({ to: email, subject, text });
        } catch (error) {
            failed += 1;
            console.error(`[forms] Could not email ${email}`, error);
        }
    }
    if (failed) console.error(`[forms] ${failed} of ${recipients.length} emails failed`);
}

/** Tells the audience about a newly published form, in the ways its creator ticked. */
export async function announceForm(
    form: IForm & { _id: unknown },
    recipients: UserDocument[],
    options: PublishOptions,
): Promise<void> {
    const title = `New form: ${form.title}`;
    const closes = form.closesAt
        ? ` It closes on ${form.closesAt.toLocaleString("en-GB", { timeZone: "Africa/Cairo" })}.`
        : "";
    const body = `Please fill in "${form.title}".${closes}`;

    if (options.notify) {
        await notify(
            recipients.map((user) => user._id),
            {
                type: "REQUEST",
                title,
                body,
                link: { kind: "form", id: form.publicId },
                event: `form-published:${form._id}`,
            },
        );
    }
    // Sent in the background: publishing should not wait for the mail server.
    if (options.email) {
        void emailAll(recipients, title, `${body}\n\n${formUrl(form.publicId)}`);
    }
}
