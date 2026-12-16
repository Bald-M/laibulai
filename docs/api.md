# 接口约定

前端和后端都照这份开发；前端先按它写 mock。要改接口，先改这份文档。

字段上限、失败原因标识、请求和返回的类型在代码里只定义一次：`shared/contract.ts`，前后端共用。

## 通用

- 前缀 `/api`，请求和返回都是 JSON，字段用 camelCase。
- 时间一律用 ISO 8601 UTC 字符串，如 `2026-12-20T06:00:00.000Z`；前端按手机本地时区显示。
- 凭证放在请求头里：发起人凭证 `X-Organizer-Token`，报名凭证 `X-Registration-Token`。不放在网址和请求体里（网址会进浏览器历史和日志）。
- 文字字段（`title`、`location`、`description`、`phone`）先去掉首尾空格，再校验、入库、比较和返回；库里存的、接口返回的都是去掉首尾空格后的值。昵称按下方“昵称处理”执行，禁止预先去掉首尾空白。
- “字数”按 Unicode 字符数算（`Array.from(s).length`）。
- `/api` 下所有返回都带 `Cache-Control: no-store`，浏览器和代理不缓存（返回里可能有手机号和凭证）。

## 失败时的返回

`/api` 下所有失败都用同一个格式，包括请求格式错误、路径不存在和服务出错：

```json
{ "error": { "code": "VALIDATION_FAILED", "fields": { "nickname": "NICKNAME_TAKEN" } } }
```

`fields` 只在 `VALIDATION_FAILED` 时有；前端按字段把原因显示在对应输入框下。

| HTTP | code | 什么时候 |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | 请求体超过 100kb、Content-Type 不是 application/json、请求体不是合法 JSON 对象、路径编码不合法，或字段类型不对，见下面的分界规则 |
| 400 | `VALIDATION_FAILED` | 字段校验不过，见下表 |
| 403 | `FORBIDDEN` | 取消或移除时没有带任何一个正确的凭证（没带，或带了但不对） |
| 404 | `EVENT_NOT_FOUND` | 活动不存在（和 5xx 区分开） |
| 404 | `NOT_FOUND` | `/api` 下没有这个路径（不回退到页面的 `index.html`） |
| 409 | `EVENT_FULL` | 已报满 |
| 409 | `EVENT_STARTED` | 活动已开始，名单锁定 |
| 500 | `INTERNAL` | 服务出错 |

各种失败在页面上怎么显示，以 Issue #2 为准（报名、取消报名、移除失败见其中“操作失败时”一节），这里不另写规则。

字段原因（`fields` 里的值）：

| 字段 | 规则 | 原因标识 |
| --- | --- | --- |
| `title` | 必填，1–30 字 | `TITLE_REQUIRED`、`TITLE_TOO_LONG` |
| `startAt` | 必填；只接受带 `Z` 的完整 UTC 时间字符串，格式 `YYYY-MM-DDTHH:mm:ssZ` 或 `YYYY-MM-DDTHH:mm:ss.sssZ`，且是真实存在的时刻；晚于当前时间 | `START_AT_REQUIRED`（缺少或空字符串）、`START_AT_INVALID`（其余任何写法，包括不带 `Z`、带 `+08:00`、只有日期）、`START_AT_NOT_FUTURE` |
| `location` | 必填，最多 40 字 | `LOCATION_REQUIRED`、`LOCATION_TOO_LONG` |
| `capacity` | 1–99 的整数（JSON 数字） | `CAPACITY_NOT_INTEGER`（缺少、`null` 或小数）、`CAPACITY_OUT_OF_RANGE` |
| `description` | 选填，最多 200 字 | `DESCRIPTION_TOO_LONG` |
| `nickname` | 清理后 1–12 字，同一活动内不重复 | `NICKNAME_INVALID_CHAR`、`NICKNAME_REQUIRED`、`NICKNAME_TOO_LONG`、`NICKNAME_TAKEN` |
| `phone` | 1 开头的 11 位数字 | `PHONE_INVALID`（空也算这个） |

上表里除 `NICKNAME_TAKEN` 以外的原因都叫“格式类字段错误”：不用查库就能判断，有几个就一次全部返回。`NICKNAME_TAKEN` 要查库，只在没有任何格式类字段错误时才会返回，而且单独返回。

`BAD_REQUEST` 和字段原因的分界：

- 字段缺少、值为 `null`、或类型对但内容不合规则（空字符串、太长、小数、不在范围、手机号格式不对、时间写法不对，含 NUL 除外，见下）：返回字段原因（`VALIDATION_FAILED`）。正常用页面操作只会出现这一类。
- 字段有值但 JSON 类型不对：文字字段（`title`、`startAt`、`location`、`description`、`nickname`、`phone`）不是字符串，或 `capacity` 不是数字（包括 `"8"` 这样的字符串）：返回 `BAD_REQUEST`。只有绕过页面直接调接口才会出现。
- 在字段类型检查这一步，文字字段含 NUL（`\u0000`）时返回 `BAD_REQUEST`，孤立的 UTF-16 代理项替换为 U+FFFD，合法代理对保持不变。
- 请求里多出的字段忽略，不报错。

### 昵称处理

1. 按上述字段类型规则处理原串。缺少或 `null` 视为空串，非字符串或含 NUL 返回 `BAD_REQUEST`，孤立代理项替换为 U+FFFD。
2. 含 U+0001–U+001F、U+007F–U+009F、U+2028 或 U+2029 时返回 `NICKNAME_INVALID_CHAR`，包括出现在首尾的换行或制表符。
3. 删除所有位置的 U+00AD、U+034F、U+061C、U+115F、U+1160、U+3164、U+FFA0、U+180E、U+200B、U+200C、U+200E、U+200F、U+202A–U+202E、U+2060–U+2064、U+2066–U+206F、U+FEFF、U+FFF9–U+FFFB。仅删除列出的码位，保留 U+2065、U+200D、U+FE00–U+FE0F、U+E0100–U+E01EF、U+20E3、U+1F3FB–U+1F3FF 和 U+E0020–U+E007F。
4. 调用 `trim()` 去掉首尾空白。
5. 空串或只含空白、U+2800 和 Unicode 默认忽略码位（`Default_Ignorable_Code_Point`）的任意组合时返回 `NICKNAME_REQUIRED`。默认忽略码位的范围以服务端运行时的 Unicode 版本为准。该属性仅用于判空，删除范围仍以第 3 步为准。
6. 用 `Array.from` 统计清理后的码位数，超过 12 返回 `NICKNAME_TOO_LONG`。
7. 以清理结果入库、判重和返回，区分大小写，不做额外规范化。

第一版按清理后的实际码位判重。给“土豆”末尾加 U+FE0F，或在“土”和“豆”之间插入 U+200D，都会得到与“土豆”不同的昵称。开头是保留字符时，紧随其后的空格不在字符串首部，`trim()` 会保留这些空格。

共享函数 `normalizeNickname(raw)` 处理第 2–5 步。报名检查顺序表第 5 步只返回最先命中的一个昵称格式错误，同时汇总手机号格式错误。没有格式错误才会判重。

## 建活动 `POST /api/events`

请求：

```json
{ "title": "周六羽毛球局", "startAt": "2026-12-20T06:00:00.000Z", "location": "示例体育馆 3 号场", "capacity": 8, "description": "" }
```

`description` 可省略。成功 `201`：

```json
{ "slug": "k3Fz9QaB1x", "organizerToken": "<43 位随机串>", "event": { "...": "同“看活动”的返回" } }
```

返回里的 `event` 就是用这个发起人凭证读活动时的结果：`viewer.isOrganizer` 为 `true`，`viewer.registrationId` 为 `null`，`registrations` 为空数组。

失败：`400 BAD_REQUEST`、`400 VALIDATION_FAILED`。

## 看活动 `GET /api/events/:slug`

可选请求头 `X-Organizer-Token`、`X-Registration-Token`。成功 `200`：

```json
{
  "slug": "k3Fz9QaB1x",
  "title": "周六羽毛球局",
  "startAt": "2026-12-20T06:00:00.000Z",
  "location": "示例体育馆 3 号场",
  "description": "",
  "capacity": 8,
  "registeredCount": 5,
  "started": false,
  "registrations": [
    { "id": "r8Hd2kLq0z", "nickname": "土豆", "registeredAt": "2026-12-16T08:00:00.000Z" }
  ],
  "viewer": { "isOrganizer": false, "registrationId": null }
}
```

- `registrations` 按报名先后排列。
- 只有 `X-Organizer-Token` 正确时，`viewer.isOrganizer` 为 `true`，每条报名多一个 `phone` 字段。没带或凭证不对都按公开结果返回，不报错。公开结果里任何地方都没有手机号。
- `X-Registration-Token` 对应本活动里一条现存报名时，`viewer.registrationId` 是那条的 id，前端据此标“（你）”和强调座位；否则是 `null`。
- “还剩 N 个”和“是否已报满”由前端用 `capacity - registeredCount` 算，不另给字段。
- 失败：`404 EVENT_NOT_FOUND`。

## 报名 `POST /api/events/:slug/registrations`

请求：

```json
{ "nickname": "土豆", "phone": "13800000001" }
```

成功 `201`：

```json
{ "registration": { "id": "r8Hd2kLq0z", "nickname": "土豆", "registeredAt": "2026-12-16T08:00:00.000Z" }, "registrationToken": "<43 位随机串>" }
```

同时有多个问题时，按这个顺序只返回第一种：

0. 请求体超过 100kb、`Content-Type` 不是 `application/json`、请求体不是合法 JSON 对象或路径编码不合法时，在读取活动前返回 `400 BAD_REQUEST`。
1. 活动不存在：`404 EVENT_NOT_FOUND`
2. 活动已开始：`409 EVENT_STARTED`
3. 已报满：`409 EVENT_FULL`。不管提交的昵称和手机号对不对（包括字段类型不对），都先返回这个。
4. 字段类型不对：`400 BAD_REQUEST`
5. 格式类字段错误：`400 VALIDATION_FAILED`，`fields` 里列出所有格式错误
6. 写库时名额已满：`409 EVENT_FULL`（正常不会走到这里，见 architecture.md）
7. 昵称重复：`400 VALIDATION_FAILED`，`fields` 里只有 `nickname: NICKNAME_TAKEN`

建活动没有第 1–3、6、7 步，其余顺序相同：请求体解析失败 → 字段类型不对 → 格式类字段错误。

后端怎么保证这个顺序，见 [architecture.md](architecture.md) “最后一个名额不超卖”一节。

前端收到 `EVENT_FULL` 或 `EVENT_STARTED` 时重新读取活动；页面怎么显示以 Issue #2 为准。

## 取消报名 / 移除 `DELETE /api/events/:slug/registrations/:id`

一个接口，两种身份：

- 带正确的 `X-Organizer-Token`：发起人移除这条报名；
- 带 `X-Registration-Token`，且正是这条报名的凭证：本人取消。

后端按（活动，id）一起查这条报名：`id` 不属于路径里这个活动时，当作“报名不存在”处理，不删任何东西。所以一个活动的发起人凭证删不了别的活动的报名。

同时有多个情况时，按这个顺序只返回第一种：

| 顺序 | 情况 | 返回 |
| --- | --- | --- |
| 1 | 活动不存在 | `404 EVENT_NOT_FOUND` |
| 2 | 活动已开始（不管报名在不在、凭证对不对） | `409 EVENT_STARTED` |
| 3 | 这个活动下没有这条报名（含重复提交、`id` 属于别的活动；不管带没带凭证、凭证对不对） | `204` |
| 4 | 这个活动下有这条报名，但没有带任何一个正确的凭证（没带，或带了但不对） | `403 FORBIDDEN` |
| 5 | 删除成功 | `204`，无返回体 |

前端收到 `EVENT_STARTED` 或 `FORBIDDEN` 时重新读取活动；页面怎么显示以 Issue #2 为准。

## 凭证

- 发起人凭证在建活动成功时返回，报名凭证在报名成功时返回，都只返回这一次。
- 前端存在 `localStorage`，每个活动一个键 `laibulai:event:<slug>`，值为：

  ```json
  { "organizerToken": "...", "registration": { "id": "...", "token": "...", "nickname": "..." } }
  ```

  两个字段都可能没有。前端只在 `web/src/storage.ts` 一处读写它。
- 前端只在这两种情况下清掉本地存的报名凭证：
  - 本人取消返回 `204`；
  - 带着这个报名凭证读活动，返回 `200`，而 `viewer.registrationId` 是 `null` 或不等于本地存的 `id`（说明已被移除）。

  网络不通、`5xx`、`404` 和其他失败都不清，下次再试。发起人凭证前端不主动清。
- 浏览器按地址分开存数据：换浏览器、清浏览器数据，或者打开页面用的地址变了（`localhost` 和局域网地址算两个，电脑的局域网 IP 变了也算），都认不出发起人和报名人。第一版接受。
