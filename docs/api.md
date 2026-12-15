# 接口约定

前端和后端都照这份开发；前端先按它写 mock。要改接口，先改这份文档。

字段上限、失败原因标识、请求和返回的类型在代码里只定义一次：`shared/contract.ts`，前后端共用。

## 通用

- 前缀 `/api`，请求和返回都是 JSON，字段用 camelCase。
- 时间一律用 ISO 8601 UTC 字符串，如 `2026-12-20T06:00:00.000Z`；前端按手机本地时区显示。
- 凭证放在请求头里：发起人凭证 `X-Organizer-Token`，报名凭证 `X-Registration-Token`。不放在网址和请求体里（网址会进浏览器历史和日志）。
- “字数”按 Unicode 字符数算（`Array.from(s).length`），先去掉首尾空格。

## 失败时的返回

```json
{ "error": { "code": "VALIDATION_FAILED", "fields": { "nickname": "NICKNAME_TAKEN" } } }
```

`fields` 只在 `VALIDATION_FAILED` 时有；前端按字段把原因显示在对应输入框下。格式类的字段错误（除 `NICKNAME_TAKEN` 外的所有原因）一次全部返回；`NICKNAME_TAKEN` 要查库，只会单独返回，见下面的检查顺序。

| HTTP | code | 什么时候 |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | 字段校验不过，见下表 |
| 403 | `FORBIDDEN` | 取消或移除时凭证不对 |
| 404 | `EVENT_NOT_FOUND` | 活动不存在（和 5xx 区分开） |
| 409 | `EVENT_FULL` | 已报满 |
| 409 | `EVENT_STARTED` | 活动已开始，名单锁定 |
| 500 | `INTERNAL` | 服务出错 |

字段原因（`fields` 里的值）：

| 字段 | 规则 | 原因标识 |
| --- | --- | --- |
| `title` | 必填，去掉首尾空格后 1–30 字 | `TITLE_REQUIRED`、`TITLE_TOO_LONG` |
| `startAt` | 必填，合法时间，晚于当前时间 | `START_AT_REQUIRED`、`START_AT_INVALID`、`START_AT_NOT_FUTURE` |
| `location` | 必填，最多 40 字 | `LOCATION_REQUIRED`、`LOCATION_TOO_LONG` |
| `capacity` | 1–99 的整数 | `CAPACITY_NOT_INTEGER`（小数、非数字）、`CAPACITY_OUT_OF_RANGE` |
| `description` | 选填，最多 200 字 | `DESCRIPTION_TOO_LONG` |
| `nickname` | 去掉首尾空格后 1–12 字，同一活动内不重复 | `NICKNAME_REQUIRED`、`NICKNAME_TOO_LONG`、`NICKNAME_TAKEN` |
| `phone` | 1 开头的 11 位数字 | `PHONE_INVALID`（空也算这个） |

同时有多个问题时，按这个顺序只返回第一种：

1. 活动不存在：`404 EVENT_NOT_FOUND`
2. 活动已开始：`409 EVENT_STARTED`
3. 格式类字段校验（不查库）：`400 VALIDATION_FAILED`，`fields` 里列出所有格式错误
4. 已报满：`409 EVENT_FULL`
5. 昵称重复：`400 VALIDATION_FAILED`，`fields` 里只有 `nickname: NICKNAME_TAKEN`

`NICKNAME_TAKEN` 只在其余字段都通过、且活动没报满时才返回：活动已报满时，昵称重复也返回 `EVENT_FULL`。这个顺序和后端的写法一致（见 [architecture.md](architecture.md#最后一个名额不超卖)）。

## 建活动 `POST /api/events`

请求：

```json
{ "title": "周六羽毛球局", "startAt": "2026-12-20T06:00:00.000Z", "location": "示例体育馆 3 号场", "capacity": 8, "description": "" }
```

`description` 可省略。成功 `201`：

```json
{ "slug": "k3Fz9QaB1x", "organizerToken": "<43 位随机串>", "event": { "...": "同“看活动”的返回" } }
```

失败：`400 VALIDATION_FAILED`。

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
- 只有 `X-Organizer-Token` 正确时，`viewer.isOrganizer` 为 `true`，每条报名多一个 `phone` 字段。凭证不对按公开结果返回，不报错。公开结果里任何地方都没有手机号。
- `X-Registration-Token` 对应本活动里一条现存报名时，`viewer.registrationId` 是那条的 id，前端据此标“（你）”和强调座位；报名已被取消或移除时是 `null`，前端据此清掉本地存的报名凭证。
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

失败：`404 EVENT_NOT_FOUND`、`409 EVENT_STARTED`、`400 VALIDATION_FAILED`、`409 EVENT_FULL`。前端收到 `EVENT_FULL` 时显示“刚刚报满了”，并重新读取活动，切到已报满。

## 取消报名 / 移除 `DELETE /api/events/:slug/registrations/:id`

一个接口，两种身份：

- 带正确的 `X-Organizer-Token`：发起人移除这条报名；
- 带 `X-Registration-Token`，且正是这条报名的凭证：本人取消。

后端按（活动，id）一起查这条报名：`id` 不属于路径里这个活动时，当作“报名不存在”处理，返回 `204`，不删任何东西。所以一个活动的发起人凭证删不了别的活动的报名。

| 结果 | 返回 |
| --- | --- |
| 删除成功 | `204`，无返回体 |
| 这个活动下没有这条报名（含重复提交、`id` 属于别的活动） | `204` |
| 这个活动下有这条报名，但两种凭证都不对 | `403 FORBIDDEN` |
| 活动已开始 | `409 EVENT_STARTED` |
| 活动不存在 | `404 EVENT_NOT_FOUND` |

## 凭证

- 发起人凭证在建活动成功时返回，报名凭证在报名成功时返回，都只返回这一次。
- 前端存在 `localStorage`，每个活动一个键 `laibulai:event:<slug>`，值为：

  ```json
  { "organizerToken": "...", "registration": { "id": "...", "token": "...", "nickname": "..." } }
  ```

  两个字段都可能没有。前端只在 `web/src/storage.ts` 一处读写它。
- 换浏览器、清浏览器数据后认不出发起人和报名人，第一版接受。
