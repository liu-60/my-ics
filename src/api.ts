import type { CalendarEventForm, CalendarForm, GroupForm, RegionCode, RegionOption } from './types';

const CALENDAR_SLUG = 'ci-shi-ci-ke';

const CALENDAR_QUERY = `
  query Calendar($slug: String) {
    calendar(slug: $slug) {
      slug
      color
      updatedAt
      groups {
        id
        name
        color
      }
      events {
        id
        title
        start
        end
        region
        link
        description
        groupId
      }
    }
  }
`;

const UPSERT_EVENT_MUTATION = `
  mutation UpsertCalendarEvent($slug: String, $event: CalendarEventStateInput!, $group: CalendarGroupInput!) {
    upsertCalendarEvent(slug: $slug, event: $event, group: $group) {
      slug
      color
      updatedAt
      groups {
        id
        name
        color
      }
      events {
        id
        title
        start
        end
        region
        link
        description
        groupId
      }
    }
  }
`;

const DELETE_EVENT_MUTATION = `
  mutation DeleteCalendarEvent($slug: String, $id: String!) {
    deleteCalendarEvent(slug: $slug, id: $id) {
      slug
      color
      updatedAt
      groups {
        id
        name
        color
      }
      events {
        id
        title
        start
        end
        region
        link
        description
        groupId
      }
    }
  }
`;

const UPDATE_COLOR_MUTATION = `
  mutation UpdateCalendarColor($slug: String, $color: String!) {
    updateCalendarColor(slug: $slug, color: $color) {
      slug
      color
      updatedAt
      groups {
        id
        name
        color
      }
      events {
        id
        title
        start
        end
        region
        link
        description
        groupId
      }
    }
  }
`;

const REPLACE_TITLE_MUTATION = `
  mutation ReplaceEventTitleContent($slug: String, $search: String!, $replace: String!) {
    replaceEventTitleContent(slug: $slug, search: $search, replace: $replace) {
      count
      slug
      color
      updatedAt
      groups {
        id
        name
        color
      }
      events {
        id
        title
        start
        end
        region
        link
        description
        groupId
      }
    }
  }
`;

const REPLACE_ALL_LINKS_MUTATION = `
  mutation ReplaceAllLinks($slug: String, $link: String!) {
    replaceAllLinks(slug: $slug, link: $link) {
      count
      slug
      color
      updatedAt
      groups {
        id
        name
        color
      }
      events {
        id
        title
        start
        end
        region
        link
        description
        groupId
      }
    }
  }
`;

const SAVE_CALENDAR_MUTATION = `
  mutation SaveCalendarFromDatabase($slug: String) {
    saveCalendarFromDatabase(slug: $slug) {
      ok
      url
      pathname
      filename
      size
    }
  }
`;

export const REGION_OPTIONS: RegionOption[] = [
  { label: '中国', value: 'china', timeZone: 'Asia/Shanghai', offsetLabel: 'UTC+8' },
  { label: '美国', value: 'usa', timeZone: 'America/New_York', offsetLabel: 'UTC-5/-4' },
  { label: '日本', value: 'japan', timeZone: 'Asia/Tokyo', offsetLabel: 'UTC+9' },
  { label: '英国', value: 'uk', timeZone: 'Europe/London', offsetLabel: 'UTC+0/+1' },
  { label: '澳大利亚', value: 'australia', timeZone: 'Australia/Sydney', offsetLabel: 'UTC+10/+11' }
];

export type SaveCalendarResponse = {
  ok: boolean;
  url: string;
  pathname: string;
  filename: string;
  size: number;
};

type CalendarStateResponse = {
  slug: string;
  color: string;
  updatedAt?: string | null;
  groups: GroupForm[];
  events: Array<Omit<CalendarEventForm, 'start' | 'end'> & { start: string; end: string }>;
};

async function requestGraphQL<T>(query: string, variables: Record<string, unknown>) {
  const response = await fetch('/api/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      query,
      variables
    })
  });

  const data = await response.json();
  if (!response.ok || data.errors?.length) {
    throw new Error(data.errors?.[0]?.message || '请求日历数据失败');
  }

  return data.data as T;
}

function parseLocalWallDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) {
    return new Date(value);
  }

  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] || 0),
    0
  );
}

function toLocalWallString(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}:${pad(date.getSeconds())}`;
}

function deserializeCalendar(calendar: CalendarStateResponse): CalendarForm {
  return {
    color: calendar.color,
    groups: calendar.groups,
    events: calendar.events.map((event) => ({
      ...event,
      region: event.region as RegionCode,
      start: parseLocalWallDate(event.start),
      end: parseLocalWallDate(event.end)
    }))
  };
}

function serializeEvent(event: CalendarEventForm) {
  return {
    ...event,
    start: toLocalWallString(event.start),
    end: toLocalWallString(event.end)
  };
}

export async function fetchCalendar() {
  const data = await requestGraphQL<{ calendar: CalendarStateResponse }>(CALENDAR_QUERY, {
    slug: CALENDAR_SLUG
  });
  return deserializeCalendar(data.calendar);
}

export async function upsertCalendarEvent(event: CalendarEventForm, group: GroupForm) {
  const data = await requestGraphQL<{ upsertCalendarEvent: CalendarStateResponse }>(UPSERT_EVENT_MUTATION, {
    slug: CALENDAR_SLUG,
    event: serializeEvent(event),
    group
  });
  return deserializeCalendar(data.upsertCalendarEvent);
}

export async function deleteCalendarEvent(id: string) {
  const data = await requestGraphQL<{ deleteCalendarEvent: CalendarStateResponse }>(DELETE_EVENT_MUTATION, {
    slug: CALENDAR_SLUG,
    id
  });
  return deserializeCalendar(data.deleteCalendarEvent);
}

export async function updateCalendarColor(color: string) {
  const data = await requestGraphQL<{ updateCalendarColor: CalendarStateResponse }>(UPDATE_COLOR_MUTATION, {
    slug: CALENDAR_SLUG,
    color
  });
  return deserializeCalendar(data.updateCalendarColor);
}

export type ReplaceTitleResponse = {
  count: number;
  calendar: CalendarForm;
};

export async function replaceEventTitleContent(search: string, replace: string): Promise<ReplaceTitleResponse> {
  const data = await requestGraphQL<{
    replaceEventTitleContent: CalendarStateResponse & { count: number };
  }>(REPLACE_TITLE_MUTATION, {
    slug: CALENDAR_SLUG,
    search,
    replace
  });
  const { count, ...rest } = data.replaceEventTitleContent;
  return {
    count,
    calendar: deserializeCalendar(rest)
  };
}

export async function replaceAllLinks(link: string): Promise<ReplaceTitleResponse> {
  const data = await requestGraphQL<{
    replaceAllLinks: CalendarStateResponse & { count: number };
  }>(REPLACE_ALL_LINKS_MUTATION, {
    slug: CALENDAR_SLUG,
    link
  });
  const { count, ...rest } = data.replaceAllLinks;
  return {
    count,
    calendar: deserializeCalendar(rest)
  };
}

export async function saveCalendar() {
  const data = await requestGraphQL<{ saveCalendarFromDatabase: SaveCalendarResponse }>(SAVE_CALENDAR_MUTATION, {
    slug: CALENDAR_SLUG
  });
  return data.saveCalendarFromDatabase;
}
