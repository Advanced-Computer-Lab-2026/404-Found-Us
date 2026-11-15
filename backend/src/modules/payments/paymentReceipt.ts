import PDFDocument from "pdfkit";

export interface PaymentDocumentData {
    reference: string;
    method: "Wallet" | "Stripe" | "Deferred";
    amountCents: number;
    confirmedAt: Date;
    student: { name: string; id: string; email: string };
    term: string;
    transactionReference?: string;
    installment?: { label: string; dueAt: Date };
    reviewIssue?: string;
    courses: {
        code: string;
        name: string;
        creditHours: number;
        extraHours: number;
        rate: number;
        subtotal: number;
    }[];
}

const money = (value: number) =>
    `EGP ${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cairoDate = (value: Date) =>
    new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Cairo",
        day: "2-digit",
        month: "short",
        year: "numeric",
    }).format(value);

export function renderPaymentDocument(data: PaymentDocumentData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const deferred = data.method === "Deferred";
        const doc = new PDFDocument({
            size: "A4",
            margin: 48,
            bufferPages: true,
            info: {
                Title: deferred ? "Deferred charge confirmation" : "Extra-hours payment receipt",
                Author: "Student Payments",
            },
        });
        const chunks: Buffer[] = [];
        doc.on("data", (chunk: Buffer) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);
        const width = doc.page.width - 96;
        let y = 48;
        const ink = "#182943",
            muted = "#66758A",
            blue = "#316ED8";
        doc.roundedRect(48, y, width, 108, 12).fill(blue);
        doc.fillColor("white")
            .font("Helvetica-Bold")
            .fontSize(21)
            .text(deferred ? "DEFERRED CHARGE\nCONFIRMATION" : "PAYMENT RECEIPT", 68, 68, {
                width: 340,
            });
        doc.font("Helvetica")
            .fontSize(10)
            .text(
                data.method === "Stripe"
                    ? "Extra credit hours - Stripe sandbox"
                    : "Extra credit hours",
                68,
                128,
                { width: 380 },
            );
        doc.font("Helvetica-Bold")
            .fontSize(9)
            .text(deferred ? "DEFERRED" : "PAID", 448, 72, { width: 78, align: "right" });
        y = 180;

        function ensure(height: number) {
            if (y + height <= doc.page.height - 94) return;
            doc.addPage();
            y = 48;
            doc.font("Helvetica-Bold")
                .fontSize(12)
                .fillColor(ink)
                .text(
                    deferred
                        ? "Deferred charge confirmation (continued)"
                        : "Payment receipt (continued)",
                    48,
                    y,
                );
            y += 22;
            doc.font("Helvetica")
                .fontSize(8)
                .fillColor(muted)
                .text(data.reference, 48, y, { width });
            y += 28;
        }
        function field(x: number, label: string, value: string) {
            doc.font("Helvetica")
                .fontSize(8)
                .fillColor(muted)
                .text(label.toUpperCase(), x, y, { width: 235 });
            doc.font("Helvetica").fontSize(10).fillColor(ink);
            const height = doc.heightOfString(value, { width: 235 });
            doc.text(value, x, y + 15, { width: 235 });
            return height + 28;
        }
        function pair(leftLabel: string, left: string, rightLabel: string, right: string) {
            ensure(65);
            const leftHeight = field(48, leftLabel, left);
            const rightHeight = field(312, rightLabel, right);
            y += Math.max(leftHeight, rightHeight) + 9;
        }
        pair("Student", data.student.name, "Student ID", data.student.id);
        pair("Email", data.student.email, "Academic term", data.term);
        pair(
            "Settlement option",
            deferred ? "Next university installment" : "Pay now",
            "Payment method",
            deferred ? "Deferred charge - not paid" : data.method,
        );
        pair(
            "Document reference",
            data.reference,
            deferred ? "Confirmed on (Cairo)" : "Paid on (Cairo)",
            cairoDate(data.confirmedAt),
        );
        if (deferred)
            pair(
                "Related installment",
                data.installment!.label,
                "Installment due date (Cairo)",
                cairoDate(data.installment!.dueAt),
            );
        else {
            ensure(55);
            y +=
                field(48, "Transaction reference", data.transactionReference || data.reference) +
                10;
        }

        function tableHeader() {
            ensure(32);
            doc.roundedRect(48, y, width, 27, 4).fill("#EDF3FF");
            doc.font("Helvetica-Bold").fontSize(8).fillColor(muted);
            doc.text("COURSE", 58, y + 9, { width: 244 });
            doc.text("EXTRA H", 315, y + 9, { width: 43, align: "right" });
            doc.text("RATE / H", 369, y + 9, { width: 77, align: "right" });
            doc.text("AMOUNT", 457, y + 9, { width: 80, align: "right" });
            y += 35;
        }
        tableHeader();
        for (const course of data.courses) {
            doc.font("Helvetica").fontSize(9);
            const nameHeight = doc.heightOfString(course.name, { width: 244 });
            const height = Math.max(62, nameHeight + 40);
            const previousPage = doc.bufferedPageRange().count;
            ensure(height);
            if (doc.bufferedPageRange().count !== previousPage) tableHeader();
            doc.font("Helvetica-Bold")
                .fontSize(10)
                .fillColor(ink)
                .text(course.code, 58, y, { width: 244 });
            doc.font("Helvetica")
                .fontSize(9)
                .fillColor(muted)
                .text(course.name, 58, y + 16, { width: 244 });
            doc.fontSize(8).text(
                `${course.creditHours} course credit hours`,
                58,
                y + 20 + nameHeight,
                { width: 244 },
            );
            doc.font("Helvetica").fontSize(9).fillColor(ink);
            doc.text(String(course.extraHours), 315, y + 2, { width: 43, align: "right" });
            doc.text(money(course.rate), 369, y + 2, { width: 77, align: "right" });
            doc.font("Helvetica-Bold").text(money(course.subtotal), 457, y + 2, {
                width: 80,
                align: "right",
            });
            y += height;
            doc.moveTo(48, y - 8)
                .lineTo(48 + width, y - 8)
                .lineWidth(0.5)
                .strokeColor("#DFE6EF")
                .stroke();
        }
        ensure(135);
        y += 10;
        doc.roundedRect(48, y, width, 65, 8).fill("#EDF3FF");
        doc.font("Helvetica")
            .fontSize(10)
            .fillColor(muted)
            .text(deferred ? "OUTSTANDING AMOUNT" : "AMOUNT PAID", 65, y + 15, { width: 240 });
        doc.font("Helvetica-Bold")
            .fontSize(22)
            .fillColor(blue)
            .text(money(data.amountCents / 100), 300, y + 21, { width: 230, align: "right" });
        y += 82;
        doc.font("Helvetica")
            .fontSize(9)
            .fillColor(muted)
            .text(
                deferred
                    ? "This confirms an outstanding charge linked to the installment above. It is not a paid receipt or proof of payment."
                    : data.method === "Stripe"
                      ? "This document confirms a successful sandbox payment. No real money was charged by Stripe."
                      : "This document confirms that the approved amount was deducted from the student's university wallet.",
                48,
                y,
                { width },
            );
        if (data.reviewIssue) {
            y = doc.y + 12;
            ensure(65);
            doc.fillColor("#9B5B00").text(`Review required: ${data.reviewIssue}`, 48, y, { width });
        }
        const pages = doc.bufferedPageRange();
        for (let i = pages.start; i < pages.start + pages.count; i++) {
            doc.switchToPage(i);
            doc.font("Helvetica")
                .fontSize(8)
                .fillColor(muted)
                .text("Student Payments | Extra credit hours", 48, doc.page.height - 60, {
                    width: 360,
                });
            doc.text(`Page ${i + 1} of ${pages.count}`, 447, doc.page.height - 60, {
                width: 100,
                align: "right",
            });
        }
        doc.end();
    });
}
