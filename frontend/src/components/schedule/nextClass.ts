const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface ClassTime {
    day: string;
    startTime: string;
    endTime: string;
}

function minutes(time: string): number {
    const [hours, mins] = time.split(":").map(Number);
    return hours * 60 + mins;
}

/** The class running now or the next one to start, within the coming week. */
export function nextClass<Meeting extends ClassTime>(
    meetings: readonly Meeting[],
    now: Date,
): { meeting: Meeting; daysAway: number; running: boolean } | null {
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    let best: { meeting: Meeting; daysAway: number; running: boolean } | null = null;

    for (const meeting of meetings) {
        const day = WEEK.indexOf(meeting.day);
        if (day === -1) continue;
        let daysAway = (day - now.getDay() + 7) % 7;
        // Today's classes that are over come round again next week.
        if (daysAway === 0 && minutes(meeting.endTime) <= nowMinutes) daysAway = 7;
        const running = daysAway === 0 && minutes(meeting.startTime) <= nowMinutes;
        if (
            !best ||
            daysAway < best.daysAway ||
            (daysAway === best.daysAway && meeting.startTime < best.meeting.startTime)
        ) {
            best = { meeting, daysAway, running };
        }
    }
    return best;
}

/** How many classes are on this date's day of the week. */
export function classesOn(meetings: readonly ClassTime[], date: Date): number {
    return meetings.filter((meeting) => meeting.day === WEEK[date.getDay()]).length;
}
