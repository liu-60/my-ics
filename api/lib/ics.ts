export type AttendeeInput = {
  name?: string | null;
  email: string;
  role?: string | null;
  partstat?: string | null;
  rsvp?: boolean | null;
};

export type AlarmInput = {
  action?: string | null;
  trigger: string;
  description?: string | null;
};

export type CalendarEventInput = {
  uid?: string | null;
  summary: string;
  description?: string | null;
  location?: string | null;
  start: string;
  end?: string | null;
  allDay?: boolean | null;
  timeZone?: string | null;
  url?: string | null;
  status?: string | null;
  transparency?: string | null;
  classification?: string | null;
  priority?: number | null;
  sequence?: number | null;
  categories?: string[] | null;
  rrule?: string | null;
  organizerName?: string | null;
  organizerEmail?: string | null;
  attendees?: AttendeeInput[] | null;
  alarms?: AlarmInput[] | null;
};

export type CalendarInput = {
  calendarName: string;
  description?: string | null;
  method?: string | null;
  timezone?: string | null;
  prodId?: string | null;
  sourceUrl?: string | null;
  refreshInterval?: string | null;
  color?: string | null;
  events: CalendarEventInput[];
};

const CRLF = '\r\n';

function escapeText(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function escapeParam(value: string) {
  return value.replace(/"/g, "'");
}

function foldLine(line: string) {
  const maxLength = 73;
  if (line.length <= maxLength) {
    return line;
  }

  const chunks: string[] = [];
  let remaining = line;
  while (remaining.length > maxLength) {
    chunks.push(remaining.slice(0, maxLength));
    remaining = remaining.slice(maxLength);
  }
  chunks.push(remaining);
  return chunks.join(`${CRLF} `);
}

function line(name: string, value?: string | number | null, params: Record<string, string | number | boolean | undefined> = {}) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const paramText = Object.entries(params)
    .filter(([, paramValue]) => paramValue !== undefined && paramValue !== '')
    .map(([paramName, paramValue]) => `;${paramName}=${escapeParam(String(paramValue))}`)
    .join('');

  return foldLine(`${name}${paramText}:${value}`);
}

function formatDateTime(input: string, allDay?: boolean | null) {
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date: ${input}`);
  }

  if (allDay) {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}${month}${day}`;
  }

  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function normalizeToken(value?: string | null) {
  return value?.trim().toUpperCase().replace(/\s+/g, '_') || undefined;
}

function normalizeCategories(categories?: string[] | null) {
  const cleaned = categories?.map((item) => item.trim()).filter(Boolean) ?? [];
  return cleaned.length ? cleaned.map(escapeText).join(',') : null;
}

function buildAttendee(attendee: AttendeeInput) {
  const params: Record<string, string | boolean | undefined> = {
    CN: attendee.name ? escapeText(attendee.name) : undefined,
    ROLE: normalizeToken(attendee.role),
    PARTSTAT: normalizeToken(attendee.partstat),
    RSVP: attendee.rsvp === undefined || attendee.rsvp === null ? undefined : attendee.rsvp ? 'TRUE' : 'FALSE'
  };

  return line('ATTENDEE', `mailto:${attendee.email}`, params);
}

function buildAlarm(alarm: AlarmInput) {
  return [
    'BEGIN:VALARM',
    line('ACTION', normalizeToken(alarm.action) ?? 'DISPLAY'),
    line('TRIGGER', alarm.trigger),
    line('DESCRIPTION', alarm.description ? escapeText(alarm.description) : '日程提醒'),
    'END:VALARM'
  ].filter(Boolean) as string[];
}

function buildEvent(event: CalendarEventInput, calendarTimezone?: string | null) {
  const allDay = Boolean(event.allDay);
  const dateParams = allDay ? { VALUE: 'DATE' } : {};
  const uid = event.uid?.trim() || `${crypto.randomUUID()}@my-ics`;
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const organizer =
    event.organizerEmail &&
    line('ORGANIZER', `mailto:${event.organizerEmail}`, event.organizerName ? { CN: escapeText(event.organizerName) } : {});

  return [
    'BEGIN:VEVENT',
    line('UID', uid),
    line('DTSTAMP', now),
    line('SUMMARY', escapeText(event.summary)),
    line('DESCRIPTION', event.description ? escapeText(event.description) : null),
    line('LOCATION', event.location ? escapeText(event.location) : null),
    line('DTSTART', formatDateTime(event.start, allDay), dateParams),
    event.end ? line('DTEND', formatDateTime(event.end, allDay), dateParams) : null,
    line('URL', event.url),
    line('STATUS', normalizeToken(event.status)),
    line('TRANSP', normalizeToken(event.transparency)),
    line('CLASS', normalizeToken(event.classification)),
    line('PRIORITY', event.priority),
    line('SEQUENCE', event.sequence),
    line('CATEGORIES', normalizeCategories(event.categories)),
    line('RRULE', event.rrule),
    organizer,
    ...(event.attendees ?? []).map(buildAttendee),
    ...(event.alarms ?? []).flatMap(buildAlarm),
    'END:VEVENT'
  ].filter(Boolean) as string[];
}

export function createIcs(input: CalendarInput) {
  if (!input.events.length) {
    throw new Error('At least one event is required.');
  }

  const method = normalizeToken(input.method) ?? 'PUBLISH';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    line('PRODID', input.prodId || '-//my-ics//Calendar Subscription//ZH-CN'),
    line('METHOD', method),
    line('CALSCALE', 'GREGORIAN'),
    line('X-WR-CALNAME', escapeText(input.calendarName)),
    line('X-WR-CALDESC', input.description ? escapeText(input.description) : null),
    line('X-WR-TIMEZONE', input.timezone),
    line('URL', input.sourceUrl),
    line('REFRESH-INTERVAL;VALUE=DURATION', input.refreshInterval || 'PT12H'),
    line('X-PUBLISHED-TTL', input.refreshInterval || 'PT12H'),
    line('X-APPLE-CALENDAR-COLOR', input.color),
    ...input.events.flatMap((event) => buildEvent(event, input.timezone)),
    'END:VCALENDAR'
  ].filter(Boolean) as string[];

  return `${lines.join(CRLF)}${CRLF}`;
}
