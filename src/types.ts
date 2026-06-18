export type RegionCode = 'china' | 'usa' | 'japan' | 'uk' | 'australia';

export type RegionOption = {
  label: string;
  value: RegionCode;
  timeZone: string;
  offsetLabel: string;
};

export type GroupForm = {
  id: string;
  name: string;
  color: string;
};

export type CalendarEventForm = {
  id: string;
  title: string;
  start: Date;
  end: Date;
  region: RegionCode;
  link: string;
  description: string;
  groupId: string;
};

export type CalendarForm = {
  color: string;
  groups: GroupForm[];
  events: CalendarEventForm[];
};

export type CalendarViewMode = 'month' | 'year';
