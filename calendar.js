export function dateKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function nextDate(event, today = dateKey(new Date())) {
  if (!event.yearly) return event.date;
  const [, month, day] = event.date.split('-').map(Number);
  let year = Number(today.slice(0, 4));
  while (true) {
    const date = new Date(year, month - 1, day, 12);
    if (date.getMonth() === month - 1 && dateKey(date) >= today) return dateKey(date);
    year++;
  }
}

function escapeText(value) {
  return value.replaceAll('\\', '\\\\').replace(/\r\n|\r|\n/g, '\\n')
    .replaceAll(';', '\\;').replaceAll(',', '\\,');
}

function foldLine(line) {
  const encoder = new TextEncoder();
  let result = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

export function calendarFile(event, now = new Date()) {
  const start = nextDate(event, dateKey(now)).replaceAll('-', '');
  const stamp = now.toISOString().replaceAll('-', '').replaceAll(':', '').replace(/\.\d{3}Z$/, 'Z');
  const summary = escapeText(`${event.title} — ${event.person}`);
  const triggers = ['PT0S'];
  if (event.day1) triggers.push('-P1D');
  if (event.day2) triggers.push('-P2D');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Important Dates//Calendar events//RU',
    'BEGIN:VEVENT',
    `UID:${event.id}@important-dates`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}T100000`,
    `SUMMARY:${summary}`,
  ];
  if (event.yearly) lines.push('RRULE:FREQ=YEARLY');
  for (const trigger of triggers) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:${trigger}`, `DESCRIPTION:${summary}`, 'END:VALARM');
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
