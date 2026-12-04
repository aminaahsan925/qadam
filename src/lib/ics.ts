/**
 * A calendar file for one deadline: an all-day event on the deadline with alarms a week
 * and a day before. Works in Google Calendar, Apple Calendar and Outlook without an account
 * link, which matters for students who only have a phone.
 */
export function deadlineIcs(input: { id: string; title: string; org: string; deadline: string; url: string; now?: Date }): string {
  const d = input.deadline.replace(/-/g, "");
  const next = new Date(`${input.deadline}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const end = next.toISOString().slice(0, 10).replace(/-/g, "");
  const stamp = (input.now ?? new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Qadam//Deadlines//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${input.id.replace(/[^\w.-]/g, "")}-${d}@qadam`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${esc(`Deadline: ${input.title}`)}`,
    `DESCRIPTION:${esc(`${input.org}. Confirm the exact time and time zone on the official page: ${input.url}`)}`,
    `URL:${input.url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(`${input.title} closes in a week`)}`,
    "TRIGGER:-P7D",
    "END:VALARM",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(`${input.title} closes tomorrow`)}`,
    "TRIGGER:-P1D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  // RFC 5545: CRLF line endings, lines folded at 75 octets.
  return lines.map((l) => (l.length <= 74 ? l : l.match(/.{1,73}/g)!.join("\r\n "))).join("\r\n") + "\r\n";
}

/** A wa.me link that opens WhatsApp with a message ready to forward to friends or a class group. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
