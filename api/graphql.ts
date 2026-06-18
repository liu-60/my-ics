import { createSchema, createYoga } from 'graphql-yoga';
import {
  deleteCalendarEvent,
  getCalendar,
  replaceAllLinks,
  replaceEventTitles,
  updateCalendarColor,
  upsertCalendarEvent,
  type CalendarDocument,
  type CalendarEventDocument,
  type CalendarGroupDocument
} from './lib/calendarDb.js';
import { createIcs, type CalendarEventInput } from './lib/ics.js';
import { normalizeSlug, saveIcs } from './lib/storage.js';

const CALENDAR_NAME = '此时此刻';
const DEFAULT_SLUG = 'ci-shi-ci-ke';
const REGION_TIME_ZONES: Record<string, string> = {
  china: 'Asia/Shanghai',
  usa: 'America/New_York',
  japan: 'Asia/Tokyo',
  uk: 'Europe/London',
  australia: 'Australia/Sydney'
};

const typeDefs = /* GraphQL */ `
  type Query {
    health: String!
    calendar(slug: String): CalendarState!
  }

  type CalendarGroup {
    id: String!
    name: String!
    color: String!
  }

  type CalendarEvent {
    id: String!
    title: String!
    start: String!
    end: String!
    region: String!
    link: String!
    description: String!
    groupId: String!
  }

  type CalendarState {
    slug: String!
    color: String!
    groups: [CalendarGroup!]!
    events: [CalendarEvent!]!
    updatedAt: String
  }

  input CalendarGroupInput {
    id: String!
    name: String!
    color: String!
  }

  input CalendarEventStateInput {
    id: String!
    title: String!
    start: String!
    end: String!
    region: String!
    link: String
    description: String
    groupId: String!
  }

  input AttendeeInput {
    name: String
    email: String!
    role: String
    partstat: String
    rsvp: Boolean
  }

  input AlarmInput {
    action: String
    trigger: String!
    description: String
  }

  input CalendarEventInput {
    uid: String
    summary: String!
    description: String
    location: String
    start: String!
    end: String
    allDay: Boolean
    timeZone: String
    url: String
    status: String
    transparency: String
    classification: String
    priority: Int
    sequence: Int
    categories: [String!]
    rrule: String
    organizerName: String
    organizerEmail: String
    attendees: [AttendeeInput!]
    alarms: [AlarmInput!]
  }

  input CalendarInput {
    calendarName: String!
    description: String
    method: String
    timezone: String
    prodId: String
    sourceUrl: String
    refreshInterval: String
    color: String
    folder: String
    slug: String
    events: [CalendarEventInput!]!
  }

  type ReplaceTitlePayload {
    count: Int!
    slug: String!
    color: String!
    groups: [CalendarGroup!]!
    events: [CalendarEvent!]!
    updatedAt: String
  }

  type ReplaceLinkPayload {
    count: Int!
    slug: String!
    color: String!
    groups: [CalendarGroup!]!
    events: [CalendarEvent!]!
    updatedAt: String
  }

  type SaveCalendarPayload {
    ok: Boolean!
    url: String!
    pathname: String!
    filename: String!
    size: Int!
  }

  type Mutation {
    upsertCalendarEvent(slug: String, event: CalendarEventStateInput!, group: CalendarGroupInput!): CalendarState!
    deleteCalendarEvent(slug: String, id: String!): CalendarState!
    updateCalendarColor(slug: String, color: String!): CalendarState!
    replaceEventTitleContent(slug: String, search: String!, replace: String!): ReplaceTitlePayload!
    replaceAllLinks(slug: String, link: String!): ReplaceLinkPayload!
    saveCalendar(input: CalendarInput!): SaveCalendarPayload!
    saveCalendarFromDatabase(slug: String): SaveCalendarPayload!
  }
`;

function serializeCalendar(calendar: CalendarDocument) {
  return {
    slug: calendar.slug,
    color: calendar.color,
    groups: calendar.groups,
    events: calendar.events,
    updatedAt: calendar.updatedAt?.toISOString() ?? null
  };
}

function localDateParts(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new Error(`Invalid date: ${value}`);
    }
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds()
    };
  }

  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6] || 0)
  };
}

function getTimeZoneOffsetMs(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);

  const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second)
  );

  return asUtc - date.getTime();
}

function zonedWallTimeToIso(value: string, timeZone: string) {
  const parts = localDateParts(value);
  const utcGuess = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const firstPass = utcGuess - getTimeZoneOffsetMs(new Date(utcGuess), timeZone);
  const secondPass = utcGuess - getTimeZoneOffsetMs(new Date(firstPass), timeZone);
  return new Date(secondPass).toISOString();
}

function groupName(groups: CalendarGroupDocument[], groupId: string) {
  return groups.find((group) => group.id === groupId)?.name || '默认';
}

function toIcsEvents(calendar: CalendarDocument): CalendarEventInput[] {
  return calendar.events.map((event) => {
    const timeZone = REGION_TIME_ZONES[event.region] || REGION_TIME_ZONES.china;
    return {
      uid: `${event.id}@ci-shi-ci-ke`,
      summary: event.title,
      description: event.description || null,
      start: zonedWallTimeToIso(event.start, timeZone),
      end: zonedWallTimeToIso(event.end, timeZone),
      url: event.link,
      categories: [groupName(calendar.groups, event.groupId)],
      status: 'CONFIRMED',
      transparency: 'OPAQUE',
      classification: 'PUBLIC'
    };
  });
}

async function saveIcsFromCalendar(calendar: CalendarDocument, request: Request) {
  if (!calendar.events.length) {
    throw new Error('请至少添加一个日程。');
  }

  const ics = createIcs({
    calendarName: CALENDAR_NAME,
    method: 'PUBLISH',
    prodId: '-//my-ics//Ci Shi Ci Ke//ZH-CN',
    sourceUrl: new URL(request.url).origin,
    refreshInterval: 'PT12H',
    color: calendar.color,
    events: toIcsEvents(calendar)
  });

  return saveIcs({
    folder: process.env.BLOB_FOLDER || 'calendar-subscriptions',
    slug: normalizeSlug(calendar.slug || DEFAULT_SLUG),
    ics,
    origin: new URL(request.url).origin
  });
}

const resolvers = {
  CalendarEvent: {
    description: (event: CalendarEventDocument) => event.description ?? ''
  },
  Query: {
    health: () => 'ok',
    calendar: async (_: unknown, { slug }: { slug?: string }) => serializeCalendar(await getCalendar(slug))
  },
  Mutation: {
    upsertCalendarEvent: async (
      _: unknown,
      { slug, event, group }: { slug?: string; event: CalendarEventDocument; group: CalendarGroupDocument }
    ) => serializeCalendar(await upsertCalendarEvent(event, group, slug)),
    deleteCalendarEvent: async (_: unknown, { slug, id }: { slug?: string; id: string }) =>
      serializeCalendar(await deleteCalendarEvent(id, slug)),
    updateCalendarColor: async (_: unknown, { slug, color }: { slug?: string; color: string }) =>
      serializeCalendar(await updateCalendarColor(color, slug)),
    replaceEventTitleContent: async (
      _: unknown,
      { slug, search, replace }: { slug?: string; search: string; replace: string }
    ) => {
      const { calendar, count } = await replaceEventTitles(search, replace, slug);
      return {
        count,
        ...serializeCalendar(calendar)
      };
    },
    replaceAllLinks: async (
      _: unknown,
      { slug, link }: { slug?: string; link: string }
    ) => {
      const { calendar, count } = await replaceAllLinks(link, slug);
      return {
        count,
        ...serializeCalendar(calendar)
      };
    },
    saveCalendar: async (_: unknown, { input }: { input: Record<string, unknown> }, context: { request: Request }) => {
      const events = Array.isArray(input.events) ? input.events : [];
      if (events.length === 0) {
        throw new Error('请至少添加一个日程。');
      }

      const ics = createIcs({
        calendarName: String(input.calendarName || CALENDAR_NAME),
        description: input.description as string | undefined,
        method: input.method as string | undefined,
        timezone: input.timezone as string | undefined,
        prodId: input.prodId as string | undefined,
        sourceUrl: input.sourceUrl as string | undefined,
        refreshInterval: input.refreshInterval as string | undefined,
        color: input.color as string | undefined,
        events: events as never
      });
      const url = new URL(context.request.url);
      const result = await saveIcs({
        folder: String(input.folder || process.env.BLOB_FOLDER || 'calendar-subscriptions'),
        slug: normalizeSlug(input.slug as string | undefined),
        ics,
        origin: url.origin
      });

      return {
        ok: true,
        ...result
      };
    },
    saveCalendarFromDatabase: async (_: unknown, { slug }: { slug?: string }, context: { request: Request }) => {
      const result = await saveIcsFromCalendar(await getCalendar(slug), context.request);
      return {
        ok: true,
        ...result
      };
    }
  }
};

const yoga = createYoga({
  schema: createSchema({
    typeDefs,
    resolvers
  }),
  graphqlEndpoint: '/api/graphql',
  landingPage: false
});

export default yoga;
