import type { Collection } from 'mongodb';
import { getMongoDb } from './mongo.js';

export type CalendarGroupDocument = {
  id: string;
  name: string;
  color: string;
};

export type CalendarEventDocument = {
  id: string;
  title: string;
  start: string;
  end: string;
  region: string;
  link: string;
  description: string;
  groupId: string;
};

export type CalendarDocument = {
  slug: string;
  color: string;
  groups: CalendarGroupDocument[];
  events: CalendarEventDocument[];
  createdAt?: Date;
  updatedAt?: Date;
};

const DEFAULT_SLUG = 'ci-shi-ci-ke';
const DEFAULT_COLOR = '#2f80ed';
const DEFAULT_GROUP: CalendarGroupDocument = {
  id: 'default',
  name: '默认',
  color: DEFAULT_COLOR
};

async function calendarCollection(): Promise<Collection<CalendarDocument>> {
  const db = await getMongoDb();
  return db.collection<CalendarDocument>('calendars');
}

function safeSlug(slug?: string | null) {
  return slug?.trim() || DEFAULT_SLUG;
}

function normalizeGroup(group: CalendarGroupDocument): CalendarGroupDocument {
  return {
    id: group.id?.trim() || `group-${Date.now()}`,
    name: group.name?.trim() || DEFAULT_GROUP.name,
    color: group.color?.trim() || DEFAULT_COLOR
  };
}

function normalizeEvent(event: CalendarEventDocument, groupId: string): CalendarEventDocument {
  return {
    id: event.id?.trim() || `event-${Date.now()}`,
    title: event.title?.trim() || '新日程',
    start: event.start,
    end: event.end,
    region: event.region || 'china',
    link: event.link?.trim() || '',
    description: event.description?.trim() || '',
    groupId
  };
}

function emptyCalendar(slug: string): CalendarDocument {
  return {
    slug,
    color: DEFAULT_COLOR,
    groups: [{ ...DEFAULT_GROUP }],
    events: [],
    createdAt: new Date(),
    updatedAt: new Date()
  };
}

export async function getCalendar(slug?: string | null) {
  const normalizedSlug = safeSlug(slug);
  const collection = await calendarCollection();
  const existing = await collection.findOne({ slug: normalizedSlug }, { projection: { _id: 0 } });

  if (existing) {
    return existing;
  }

  const calendar = emptyCalendar(normalizedSlug);
  await collection.insertOne(calendar);
  return calendar;
}

export async function upsertCalendarEvent(
  event: CalendarEventDocument,
  group: CalendarGroupDocument,
  slug?: string | null
) {
  const normalizedSlug = safeSlug(slug);
  const calendar = await getCalendar(normalizedSlug);
  const nextGroups = [...calendar.groups];
  const normalizedGroup = normalizeGroup(group);
  const groupIndex = nextGroups.findIndex((item) => item.id === normalizedGroup.id);
  const sameNameIndex = nextGroups.findIndex((item) => item.name.trim() === normalizedGroup.name.trim());
  const targetIndex = groupIndex >= 0 ? groupIndex : sameNameIndex;
  const savedGroup =
    targetIndex >= 0
      ? { ...nextGroups[targetIndex], name: normalizedGroup.name, color: normalizedGroup.color }
      : normalizedGroup;

  if (targetIndex >= 0) {
    nextGroups[targetIndex] = savedGroup;
  } else {
    nextGroups.push(savedGroup);
  }

  const normalizedEvent = normalizeEvent(event, savedGroup.id);
  const nextEvents = [...calendar.events];
  const eventIndex = nextEvents.findIndex((item) => item.id === normalizedEvent.id);
  if (eventIndex >= 0) {
    nextEvents[eventIndex] = normalizedEvent;
  } else {
    nextEvents.push(normalizedEvent);
  }

  return replaceCalendar({
    ...calendar,
    groups: nextGroups,
    events: nextEvents,
    updatedAt: new Date()
  });
}

export async function deleteCalendarEvent(id: string, slug?: string | null) {
  const normalizedSlug = safeSlug(slug);
  const calendar = await getCalendar(normalizedSlug);
  return replaceCalendar({
    ...calendar,
    events: calendar.events.filter((event) => event.id !== id),
    updatedAt: new Date()
  });
}

export async function updateCalendarColor(color: string, slug?: string | null) {
  const normalizedSlug = safeSlug(slug);
  const calendar = await getCalendar(normalizedSlug);
  return replaceCalendar({
    ...calendar,
    color: color.trim() || DEFAULT_COLOR,
    updatedAt: new Date()
  });
}

export async function replaceEventTitles(
  searchText: string,
  replaceText: string,
  slug?: string | null
) {
  const normalizedSlug = safeSlug(slug);
  const calendar = await getCalendar(normalizedSlug);
  const trimmedSearch = searchText.trim();

  if (!trimmedSearch) {
    return { calendar, count: 0 };
  }

  let count = 0;
  const nextEvents = calendar.events.map((event) => {
    if (event.title.includes(trimmedSearch)) {
      count++;
      return {
        ...event,
        title: event.title.replaceAll(trimmedSearch, replaceText)
      };
    }
    return event;
  });

  if (count === 0) {
    return { calendar, count: 0 };
  }

  const updated = await replaceCalendar({
    ...calendar,
    events: nextEvents,
    updatedAt: new Date()
  });

  return { calendar: updated, count };
}

export async function replaceAllLinks(
  newLink: string,
  slug?: string | null
) {
  const normalizedSlug = safeSlug(slug);
  const calendar = await getCalendar(normalizedSlug);
  const trimmedLink = newLink.trim();

  let count = 0;
  const nextEvents = calendar.events.map((event) => {
    count++;
    return { ...event, link: trimmedLink };
  });

  if (count === 0) {
    return { calendar, count: 0 };
  }

  const updated = await replaceCalendar({
    ...calendar,
    events: nextEvents,
    updatedAt: new Date()
  });

  return { calendar: updated, count };
}

async function replaceCalendar(calendar: CalendarDocument) {
  const collection = await calendarCollection();
  const { slug } = calendar;
  await collection.replaceOne({ slug }, calendar, { upsert: true });
  return getCalendar(slug);
}
