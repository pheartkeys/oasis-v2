export interface TripDates { checkIn: string; checkOut: string }

const LABEL = /^([A-Za-z]{3})[a-z]* (\d{1,2})(?:, (\d{4}))? ?[–-] ?(?:([A-Za-z]{3})[a-z]* )?(\d{1,2}), (\d{4})$/;
const toIso = (month: string, day: string, year: number): string | null => {
  const ms = Date.parse(`${month} ${day}, ${year} 00:00:00 UTC`);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
};

/** "Jul 12 – Jul 19, 2027" as ISO dates. A label it can't read gives five nights starting in a month. */
export function parseTripDates(label: string, now = Date.now()): TripDates {
  const m = LABEL.exec(label.trim());
  if (m) {
    const year = Number(m[6]);
    const checkOut = toIso(m[4] ?? m[1], m[5], year);
    let checkIn = toIso(m[1], m[2], m[3] ? Number(m[3]) : year);
    if (checkIn && checkOut && checkIn > checkOut) checkIn = toIso(m[1], m[2], year - 1); // Dec 28 – Jan 3, 2028
    if (checkIn && checkOut && checkIn <= checkOut) return { checkIn, checkOut };
  }
  const day = (offset: number) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
  return { checkIn: day(30), checkOut: day(35) };
}
