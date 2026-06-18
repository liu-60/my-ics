# ICS 日历订阅配置服务

这是一个可部署到 Vercel 的 ICS 日历订阅地址服务，日历统一命名为「此时此刻」：

- 前端：Vue 3 + Element Plus，支持 PC 和移动端配置日历。
- 日历组件：`v-calendar`。
- 后端：Node.js Vercel Function + GraphQL。
- 日程存储：MongoDB 数据库 `ll-mongo-free`，集合 `calendars`。
- 订阅文件存储：生成的 `.ics` 文件保存到 Vercel Blob Store，默认目录为 `calendar-subscriptions/`。
- 配置：日历颜色、日程名、开始时间、结束时间、地区、链接、分组。
- 地区：支持中国、美国、日本、英国、澳大利亚，并在保存时按对应时区转换。
- 分组：可自由新增分组，并在页面中按分组查看日程。
- 数据流：页面加载从 MongoDB 读取日历；新增、修改、删除日程会直接写入 MongoDB；保存订阅时后端基于 MongoDB 当前数据生成 `.ics`。
- 输出：保存成功后返回可复制到 Apple Calendar、Google Calendar、Outlook 等客户端的订阅地址。
- 保存策略：每次保存会删除 `calendar-subscriptions/` 下旧 `.ics`，再写入最新订阅文件。
- 字体：全局优先使用本机安装的「点字明刻本婉宋」；授权字体文件可放入 `src/assets/fonts/` 后补充 `@font-face`。

## 本地运行

```bash
npm install
cp .env.example .env.local
npm run dev:vercel
```

打开 Vercel Dev 输出的本地地址。`LOCAL_BLOB_FALLBACK=1` 时，如果没有配置 Blob token，会把 `.ics` 写入本地 `public/generated-ics/`，方便开发调试。

## Vercel 部署

1. 在 Vercel 项目中创建或绑定 Blob Store：`one-blog-backend-blob`。
2. 在 Vercel 项目中创建或绑定 MongoDB：`ll-mongo-free`。
3. 在项目环境变量中配置：
   - `BLOB_READ_WRITE_TOKEN`：Blob Store 的读写 token。
   - `BLOB_FOLDER`：保存目录，例如 `calendar-subscriptions`。
   - `MONGODB_URI`：MongoDB 连接串。
   - `MONGODB_DB`：数据库名，默认 `ll-mongo-free`。
4. 部署项目。

Vercel Blob SDK 使用 `BLOB_READ_WRITE_TOKEN` 决定写入哪个已绑定的 Blob Store。项目代码中的文件夹由 `BLOB_FOLDER` 控制。

## GraphQL

接口地址：

```text
/api/graphql
```

核心 query / mutation：

```graphql
query Calendar {
  calendar(slug: "ci-shi-ci-ke") {
    color
    groups { id name color }
    events { id title start end region link groupId }
  }
}

mutation UpsertCalendarEvent($event: CalendarEventStateInput!, $group: CalendarGroupInput!) {
  upsertCalendarEvent(event: $event, group: $group) {
    events { id title }
  }
}

mutation SaveCalendarFromDatabase {
  saveCalendarFromDatabase(slug: "ci-shi-ci-ke") {
    ok
    url
    pathname
    filename
  }
}
```
