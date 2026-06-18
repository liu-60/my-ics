<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ArrowLeft, ArrowRight, Check, CopyDocument, Delete, Plus, Search, Upload } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import {
  deleteCalendarEvent,
  fetchCalendar,
  REGION_OPTIONS,
  replaceAllLinks,
  replaceEventTitleContent,
  saveCalendar,
  updateCalendarColor as persistCalendarColor,
  upsertCalendarEvent,
  type SaveCalendarResponse
} from './api';
import type { CalendarEventForm, CalendarForm, CalendarViewMode, GroupForm, RegionCode } from './types';

type EventDraft = {
  id: string | null;
  title: string;
  start: Date;
  end: Date;
  region: RegionCode;
  link: string;
  description: string;
  groupName: string;
  groupColor: string;
};

type VCalendarDay = {
  date: Date;
  day: number;
};

const CALENDAR_NAME = '此时此刻';
const DEFAULT_GROUP_NAME = '默认';
const DEFAULT_GROUP_COLOR = '#2f80ed';
const GROUP_PALETTE = ['#2f80ed', '#34a853', '#fbbc05', '#eb5757', '#9b51e0', '#00a3a3', '#f97316'];

const loading = ref(true);
const saving = ref(false);
const mutating = ref(false);
const result = ref<SaveCalendarResponse | null>(null);
const viewMode = ref<CalendarViewMode>('month');
const cursorDate = ref(startOfMonth(new Date(2026, 5, 1)));
const activeGroupId = ref('all');
const drawerVisible = ref(false);
const selectedDate = ref<Date | null>(null);

const form = reactive<CalendarForm>({
  color: DEFAULT_GROUP_COLOR,
  groups: [
    {
      id: 'default',
      name: DEFAULT_GROUP_NAME,
      color: DEFAULT_GROUP_COLOR
    }
  ],
  events: []
});

const draft = reactive<EventDraft>(createDraft());

const replaceDialogVisible = ref(false);
const searchText = ref('');
const replaceText = ref('');
const replacing = ref(false);
const replaceLinkText = ref('');
const replacingLinks = ref(false);

const matchedEvents = computed(() => {
  const keyword = searchText.value.trim();
  if (!keyword) return [];
  return form.events
    .filter((event) => event.title.includes(keyword))
    .map((event) => ({
      id: event.id,
      original: event.title,
      preview: event.title.replaceAll(keyword, replaceText.value)
    }));
});

const currentYear = computed(() => cursorDate.value.getFullYear());
const currentMonth = computed(() => cursorDate.value.getMonth());
const monthTitle = computed(() => `${currentYear.value}年${currentMonth.value + 1}月`);
const calendarKey = computed(() => `${viewMode.value}-${currentYear.value}-${currentMonth.value}`);
const calendarRows = computed(() => (viewMode.value === 'year' ? 3 : 1));
const calendarColumns = computed(() => (viewMode.value === 'year' ? 4 : 1));
const calendarInitialPage = computed(() => ({
  month: viewMode.value === 'year' ? 1 : currentMonth.value + 1,
  year: currentYear.value
}));
const eventCountText = computed(() => `${form.events.length} 个日程`);
const activeGroupOptions = computed(() => [{ id: 'all', name: '全部', color: form.color }, ...form.groups]);
const selectedDayEvents = computed(() => (selectedDate.value ? eventsForDate(selectedDate.value, form.events) : []));
const selectedDayTitle = computed(() =>
  selectedDate.value
    ? new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'long'
      }).format(selectedDate.value)
    : ''
);

const filteredEvents = computed(() => {
  if (activeGroupId.value === 'all') {
    return form.events;
  }
  return form.events.filter((event) => event.groupId === activeGroupId.value);
});

const calendarAttributes = computed(() =>
  filteredEvents.value.map((event) => ({
    key: event.id,
    dates: event.start,
    dot: {
      style: {
        backgroundColor: groupColor(event.groupId)
      }
    },
    customData: event
  }))
);

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addHours(date: Date, hours: number) {
  const next = new Date(date);
  next.setHours(next.getHours() + hours);
  return next;
}

function addMonths(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function createEvent(date: Date, groupId: string): CalendarEventForm {
  const start = new Date(date);
  start.setHours(9, 0, 0, 0);

  return {
    id: createId('event'),
    title: '新日程',
    start,
    end: addHours(start, 1),
    region: 'china',
    link: '',
    description: '',
    groupId
  };
}

function createDraft(date = new Date(), event?: CalendarEventForm): EventDraft {
  const group = event ? groupById(event.groupId) : form?.groups?.[0];
  const start = event ? new Date(event.start) : new Date(date);
  if (!event) {
    start.setHours(9, 0, 0, 0);
  }

  return {
    id: event?.id || null,
    title: event?.title || '',
    start,
    end: event ? new Date(event.end) : addHours(start, 1),
    region: event?.region || 'china',
    link: event?.link || '',
    description: event?.description || '',
    groupName: group?.name || DEFAULT_GROUP_NAME,
    groupColor: group?.color || DEFAULT_GROUP_COLOR
  };
}

function applyDraft(next: EventDraft) {
  draft.id = next.id;
  draft.title = next.title;
  draft.start = next.start;
  draft.end = next.end;
  draft.region = next.region;
  draft.link = next.link;
  draft.description = next.description;
  draft.groupName = next.groupName;
  draft.groupColor = next.groupColor;
}

function isSameDate(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function sortedEvents(events: CalendarEventForm[]) {
  return [...events].sort((a, b) => a.start.getTime() - b.start.getTime());
}

function eventsForDate(date: Date, events: CalendarEventForm[]) {
  return sortedEvents(events.filter((event) => isSameDate(event.start, date)));
}

function dayEvents(day: VCalendarDay) {
  return eventsForDate(day.date, filteredEvents.value);
}

function isCurrentMonthDay(day: VCalendarDay) {
  return viewMode.value === 'year' || day.date.getMonth() === currentMonth.value;
}

function isSelectedDate(date: Date) {
  return selectedDate.value ? isSameDate(date, selectedDate.value) : false;
}

function formatTime(date: Date) {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(date);
}

function groupById(id: string) {
  return form.groups.find((group) => group.id === id);
}

function groupByName(name: string) {
  return form.groups.find((group) => group.name.trim() === name.trim());
}

function groupColor(groupId: string) {
  return groupById(groupId)?.color || form.color;
}

function nextGroupColor() {
  return GROUP_PALETTE[form.groups.length % GROUP_PALETTE.length];
}

function ensureGroup(name: string, color = nextGroupColor()): GroupForm {
  const safeName = name.trim() || DEFAULT_GROUP_NAME;
  const existing = groupByName(safeName);
  if (existing) {
    existing.color = color || existing.color;
    return existing;
  }

  const group = {
    id: createId('group'),
    name: safeName,
    color
  };
  form.groups.push(group);
  return group;
}

function replaceCalendar(next: CalendarForm) {
  form.color = next.color || DEFAULT_GROUP_COLOR;
  form.groups.splice(0, form.groups.length, ...(next.groups.length ? next.groups : [{ id: 'default', name: DEFAULT_GROUP_NAME, color: DEFAULT_GROUP_COLOR }]));
  form.events.splice(0, form.events.length, ...next.events);

  if (activeGroupId.value !== 'all' && !groupById(activeGroupId.value)) {
    activeGroupId.value = 'all';
  }
  if (!selectedDate.value && form.events.length) {
    selectedDate.value = new Date(form.events[0].start);
  }
}

function selectDate(date: Date) {
  selectedDate.value = new Date(date);
}

async function loadCalendar() {
  loading.value = true;
  try {
    replaceCalendar(await fetchCalendar());
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载日历失败');
  } finally {
    loading.value = false;
  }
}

function movePeriod(delta: number) {
  if (viewMode.value === 'month') {
    cursorDate.value = addMonths(cursorDate.value, delta);
    return;
  }
  cursorDate.value = new Date(currentYear.value + delta, 0, 1);
}

function openCreateDrawer(date = new Date()) {
  const group = activeGroupId.value === 'all' ? form.groups[0] : groupById(activeGroupId.value) || form.groups[0];
  applyDraft(createDraft(date));
  draft.groupName = group.name;
  draft.groupColor = group.color;
  drawerVisible.value = true;
}

function openEditDrawer(event: CalendarEventForm) {
  selectDate(event.start);
  applyDraft(createDraft(new Date(), event));
  drawerVisible.value = true;
}

async function saveDraft() {
  const title = draft.title.trim();
  const start = draft.start instanceof Date ? draft.start.getTime() : Number.NaN;
  const end = draft.end instanceof Date ? draft.end.getTime() : Number.NaN;

  if (!title || !draft.groupName.trim() || Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    ElMessage.error('请填写日程名、分组，并确保结束时间晚于开始时间');
    return;
  }

  const group = ensureGroup(draft.groupName, draft.groupColor || nextGroupColor());
  const payload: CalendarEventForm = {
    id: draft.id || createId('event'),
    title,
    start: new Date(draft.start),
    end: new Date(draft.end),
    region: draft.region,
    link: draft.link.trim(),
    description: draft.description.trim(),
    groupId: group.id
  };

  mutating.value = true;
  try {
    replaceCalendar(await upsertCalendarEvent(payload, group));
    activeGroupId.value = group.id;
    selectedDate.value = new Date(payload.start);
    drawerVisible.value = false;
    result.value = null;
    ElMessage.success(draft.id ? '日程已修改' : '日程已添加');
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存日程失败');
  } finally {
    mutating.value = false;
  }
}

async function removeEvent(id: string) {
  if (form.events.length === 1) {
    ElMessage.warning('至少保留一个日程');
    return;
  }

  mutating.value = true;
  try {
    replaceCalendar(await deleteCalendarEvent(id));
    drawerVisible.value = false;
    result.value = null;
    ElMessage.success('日程已删除');
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '删除日程失败');
  } finally {
    mutating.value = false;
  }
}

function validateForm() {
  const invalidEvent = form.events.find((event) => {
    const start = event.start instanceof Date ? event.start.getTime() : Number.NaN;
    const end = event.end instanceof Date ? event.end.getTime() : Number.NaN;
    return !event.title.trim() || !groupById(event.groupId) || Number.isNaN(start) || Number.isNaN(end) || end <= start;
  });

  if (invalidEvent) {
    ElMessage.error('请检查日程名、分组和时间范围');
    return false;
  }

  return true;
}

async function handleSave() {
  if (!validateForm()) {
    return;
  }

  saving.value = true;
  result.value = null;
  try {
    result.value = await saveCalendar();
    ElMessage.success('此时此刻日历已保存');
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败');
  } finally {
    saving.value = false;
  }
}

async function handleCalendarColorChange(color: string | null) {
  if (!color) {
    return;
  }

  mutating.value = true;
  try {
    replaceCalendar(await persistCalendarColor(color));
    result.value = null;
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存颜色失败');
  } finally {
    mutating.value = false;
  }
}

async function copyUrl() {
  if (!result.value?.url) {
    return;
  }
  await navigator.clipboard.writeText(result.value.url);
  ElMessage.success('订阅地址已复制');
}

async function handleReplace() {
  const keyword = searchText.value.trim();
  if (!keyword) {
    ElMessage.warning('请输入要查找的内容');
    return;
  }

  if (matchedEvents.value.length === 0) {
    ElMessage.warning('没有匹配的日程');
    return;
  }

  replacing.value = true;
  try {
    const replaceResult = await replaceEventTitleContent(keyword, replaceText.value);
    replaceCalendar(replaceResult.calendar);
    result.value = null;
    replaceDialogVisible.value = false;
    searchText.value = '';
    replaceText.value = '';
    ElMessage.success(`已替换 ${replaceResult.count} 个日程的标题`);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '替换失败');
  } finally {
    replacing.value = false;
  }
}

async function handleReplaceLinks() {
  const link = replaceLinkText.value.trim();
  if (!link) {
    ElMessage.warning('请输入要替换的链接地址');
    return;
  }

  if (form.events.length === 0) {
    ElMessage.warning('没有日程可替换');
    return;
  }

  replacingLinks.value = true;
  try {
    const linkResult = await replaceAllLinks(link);
    replaceCalendar(linkResult.calendar);
    result.value = null;
    ElMessage.success(`已替换 ${linkResult.count} 个日程的链接`);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '替换链接失败');
  } finally {
    replacingLinks.value = false;
  }
}

onMounted(loadCalendar);
</script>

<template>
  <main class="page-shell" v-loading="loading">
    <header class="calendar-header">
      <h1 :style="{ color: form.color }">{{ CALENDAR_NAME }}</h1>

      <div class="header-actions">
        <el-color-picker v-model="form.color" class="header-color" size="small" @change="handleCalendarColorChange" />
        <el-radio-group v-model="viewMode" size="small">
          <el-radio-button label="month">月</el-radio-button>
          <el-radio-button label="year">年</el-radio-button>
        </el-radio-group>
        <el-button :icon="Upload" type="primary" :loading="saving" :disabled="loading || mutating" @click="handleSave">保存</el-button>
      </div>
    </header>

    <section v-if="result" class="subscribe-bar">
      <div class="subscribe-status">
        <el-icon><Check /></el-icon>
        <span>订阅地址已生成</span>
      </div>
      <el-input :model-value="result.url" readonly>
        <template #append>
          <el-button :icon="CopyDocument" @click="copyUrl" />
        </template>
      </el-input>
    </section>

    <section class="calendar-toolbar">
      <div class="period-control">
        <el-button :icon="ArrowLeft" circle @click="movePeriod(-1)" />
        <strong>{{ viewMode === 'month' ? monthTitle : `${currentYear}年` }}</strong>
        <el-button :icon="ArrowRight" circle @click="movePeriod(1)" />
      </div>

      <div class="toolbar-right">
        <el-tag type="info">{{ eventCountText }}</el-tag>
        <el-button :icon="Search" :disabled="loading || mutating" @click="replaceDialogVisible = true">批量替换</el-button>
        <el-button :icon="Plus" :disabled="loading || mutating" @click="openCreateDrawer(selectedDate || undefined)">添加日程</el-button>
      </div>
    </section>

    <nav class="group-filter" aria-label="分组筛选">
      <button
        v-for="group in activeGroupOptions"
        :key="group.id"
        class="group-pill"
        :class="{ active: activeGroupId === group.id }"
        type="button"
        @click="activeGroupId = group.id"
      >
        <span class="group-dot" :style="{ backgroundColor: group.color }" />
        {{ group.name }}
      </button>
    </nav>

    <section class="calendar-surface" :class="`is-${viewMode}`">
      <VCalendar
        :key="calendarKey"
        borderless
        expanded
        trim-weeks
        locale="zh-CN"
        :rows="calendarRows"
        :columns="calendarColumns"
        :initial-page="calendarInitialPage"
        :attributes="calendarAttributes"
      >
        <template #day-content="{ day }">
          <div
            class="vc-day-inner"
            :class="{ muted: !isCurrentMonthDay(day), selected: isSelectedDate(day.date) }"
            @click="selectDate(day.date)"
            @dblclick="openCreateDrawer(day.date)"
          >
            <div class="vc-day-number">{{ day.day }}</div>
            <div class="day-events">
              <button
                v-for="event in dayEvents(day).slice(0, viewMode === 'year' ? 2 : 4)"
                :key="event.id"
                class="day-event"
                type="button"
                :aria-label="`修改${event.title}`"
                :title="event.title"
                :style="{ borderColor: groupColor(event.groupId), backgroundColor: `${groupColor(event.groupId)}18` }"
                @click.stop="selectDate(event.start); openEditDrawer(event)"
              >
                <span class="event-dot" :style="{ backgroundColor: groupColor(event.groupId) }" />
                <span>{{ formatTime(event.start) }} {{ event.title }}</span>
              </button>
              <span v-if="dayEvents(day).length > (viewMode === 'year' ? 2 : 4)" class="more-events">
                +{{ dayEvents(day).length - (viewMode === 'year' ? 2 : 4) }}
              </span>
            </div>
          </div>
        </template>
      </VCalendar>
    </section>

    <section v-if="selectedDate" class="selected-day-panel">
      <header class="selected-day-header">
        <div>
          <p class="eyebrow">当日日程</p>
          <h2>{{ selectedDayTitle }}</h2>
        </div>
        <div class="selected-day-actions">
          <el-tag type="info">{{ selectedDayEvents.length }} 个日程</el-tag>
          <el-button :icon="Plus" :disabled="loading || mutating" @click="openCreateDrawer(selectedDate)">添加</el-button>
        </div>
      </header>

      <div v-if="selectedDayEvents.length" class="selected-event-list">
        <article
          v-for="event in selectedDayEvents"
          :key="event.id"
          class="selected-event-card"
          :style="{ borderColor: groupColor(event.groupId) }"
          @click="openEditDrawer(event)"
        >
          <span class="selected-event-color" :style="{ backgroundColor: groupColor(event.groupId) }" />
          <div class="selected-event-main">
            <strong>{{ formatTime(event.start) }} - {{ formatTime(event.end) }}</strong>
            <p>{{ event.title }}</p>
            <span>{{ groupById(event.groupId)?.name || '默认' }}</span>
          </div>
          <el-button size="small" @click.stop="openEditDrawer(event)">修改</el-button>
        </article>
      </div>

      <el-empty v-else description="当天没有日程" :image-size="88">
        <el-button :icon="Plus" type="primary" :disabled="loading || mutating" @click="openCreateDrawer(selectedDate)">添加日程</el-button>
      </el-empty>
    </section>

    <el-drawer v-model="drawerVisible" direction="btt" size="78%" class="event-drawer" :with-header="false">
      <section class="drawer-content">
        <div class="drawer-handle" />
        <header class="drawer-header">
          <div>
            <p class="eyebrow">{{ draft.id ? '修改日程' : '添加日程' }}</p>
            <h2>{{ draft.title || '未命名日程' }}</h2>
          </div>
          <div class="drawer-actions">
            <el-button @click="drawerVisible = false">取消</el-button>
            <el-button :icon="Check" type="primary" :loading="mutating" @click="saveDraft">完成</el-button>
          </div>
        </header>

        <el-form :model="draft" label-position="top" class="drawer-form">
          <el-form-item label="日程名">
            <el-input v-model="draft.title" placeholder="输入日程名" />
          </el-form-item>

          <div class="form-grid two">
            <el-form-item label="开始时间">
              <el-date-picker v-model="draft.start" type="datetime" class="fill" />
            </el-form-item>
            <el-form-item label="结束时间">
              <el-date-picker v-model="draft.end" type="datetime" class="fill" />
            </el-form-item>
          </div>

          <div class="form-grid three">
            <el-form-item label="地区时区">
              <el-select v-model="draft.region">
                <el-option
                  v-for="option in REGION_OPTIONS"
                  :key="option.value"
                  :label="`${option.label} ${option.offsetLabel}`"
                  :value="option.value"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="分组">
              <el-select v-model="draft.groupName" allow-create filterable default-first-option>
                <el-option v-for="group in form.groups" :key="group.id" :label="group.name" :value="group.name" />
              </el-select>
            </el-form-item>
            <el-form-item label="分组颜色">
              <el-color-picker v-model="draft.groupColor" />
            </el-form-item>
          </div>

          <el-form-item label="链接">
            <el-input v-model="draft.link" placeholder="https://..." />
          </el-form-item>

          <el-form-item label="备注">
            <el-input v-model="draft.description" type="textarea" :rows="3" placeholder="输入日程备注（将显示在 ICS DESCRIPTION 字段中）" />
          </el-form-item>

          <div v-if="draft.id" class="drawer-danger">
            <el-button :icon="Delete" type="danger" plain :loading="mutating" @click="removeEvent(draft.id)">
              删除日程
            </el-button>
          </div>
        </el-form>
      </section>
    </el-drawer>

    <el-dialog v-model="replaceDialogVisible" title="批量替换日程名" width="540px" :close-on-click-modal="false" class="replace-dialog">
      <el-form label-position="top" class="replace-form">
        <el-form-item label="查找内容">
          <el-input v-model="searchText" placeholder="输入要匹配的日程名关键词" clearable />
        </el-form-item>
        <el-form-item label="替换为">
          <el-input v-model="replaceText" placeholder="输入替换后的内容（留空则删除匹配内容）" clearable />
        </el-form-item>
      </el-form>

      <div v-if="searchText.trim()" class="replace-preview">
        <p class="replace-preview-title">
          匹配到 <strong>{{ matchedEvents.length }}</strong> 个日程
        </p>
        <div v-if="matchedEvents.length" class="replace-preview-list">
          <div v-for="item in matchedEvents" :key="item.id" class="replace-preview-item">
            <span class="replace-original">{{ item.original }}</span>
            <span class="replace-arrow">→</span>
            <span class="replace-result">{{ item.preview }}</span>
          </div>
        </div>
        <p v-else class="replace-no-match">没有匹配的日程</p>
      </div>

      <el-divider />

      <el-form label-position="top" class="replace-form">
        <el-form-item label="替换所有日程链接">
          <el-input v-model="replaceLinkText" placeholder="输入新的链接地址，将替换所有日程的链接" clearable />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="replaceDialogVisible = false">取消</el-button>
        <el-button type="warning" :loading="replacingLinks" :disabled="!replaceLinkText.trim() || form.events.length === 0" @click="handleReplaceLinks">
          替换所有链接
        </el-button>
        <el-button type="primary" :loading="replacing" :disabled="!searchText.trim() || matchedEvents.length === 0" @click="handleReplace">
          确认替换标题
        </el-button>
      </template>
    </el-dialog>
  </main>
</template>
