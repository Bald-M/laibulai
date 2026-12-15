# 第一版架构

范围以 Issue #1（数据和接口）和 #2（手机端页面）的验收标准和非目标为准。接口细节见 [api.md](api.md)。

## 结论

一个仓库、一个 Node.js 进程：后端用 Node 22 + Express 5，数据存在本机一个 SQLite 文件里（Node 自带的 `node:sqlite`，不装数据库）；前端用 Vue 3 + Vite 做单页，打包后由同一个后端进程提供。`npm start` 一条命令启动，同一 Wi‑Fi 下的手机用 `http://<电脑局域网 IP>:8787` 访问。

为什么这样定：

- 只在本机运行、几个朋友用，单进程加单文件数据库足够，重启不丢数据，没有额外服务要维护。
- SQLite 有事务和唯一约束，“最后一个名额不超卖”和“昵称不重复”交给数据库保证，不靠自己写锁。
- 页面和接口同一个地址、同一个端口：没有跨域问题，手机只要记一个地址。

考虑过但没选：

- 原生 http + 一个 JSON 文件存数据：零依赖，但并发、写文件中途出错、唯一性都要自己写对，验收里专门有 10 个并发抢 1 个名额这一条。
- 更重的技术栈（Java 后端、uni-app 前端等）：对一个本机小站启动和维护成本都太高。

## 技术选型

| 部分 | 选什么 | 说明 |
| --- | --- | --- |
| 运行环境 | Node ≥ 22.18，写进 `package.json` 的 `engines` | 后端 `.ts` 直接用 Node 运行，不加编译步骤；只用可擦除的 TS 写法（不用 `enum`、`namespace`、参数属性） |
| 后端 | Express 5 | 只做路由和 JSON；校验手写，字段少，用不着校验库 |
| 数据存储 | SQLite 单文件，`node:sqlite`，WAL 模式 | 文件在 `data/`，整个目录 gitignore |
| 前端 | Vue 3（`<script setup>` + TS）+ Vite + Vue Router | 不用 UI 组件库、不用 Pinia；样式手写 |
| 测试 | 单元测试由写代码的开发自己写；后端接口测试用 Node 自带 `node:test` | 功能验收由测试按 Issue 手工进行，见“分步实施” |

## 目录结构

```
laibulai/
├─ package.json        # npm workspaces；根脚本见下表
├─ README.md           # 启动、载入示例数据、手机访问
├─ AGENTS.md
├─ docs/
│  ├─ api.md           # 接口约定
│  └─ architecture.md  # 本文
├─ shared/
│  └─ contract.ts      # 前后端共用：字段上限、失败原因标识、请求和返回的类型
├─ server/
│  ├─ src/
│  │  ├─ main.ts       # 读 PORT / DATA_DIR，监听 0.0.0.0，打印局域网地址
│  │  ├─ app.ts        # 路由、错误转换、提供 web/dist 静态文件和单页回退
│  │  ├─ db.ts         # 打开数据库、建表（启动时 CREATE TABLE IF NOT EXISTS）
│  │  ├─ events.ts     # 业务规则：校验、建活动、报名、取消、移除、转成返回结构
│  │  ├─ tokens.ts     # 生成凭证、算摘要
│  │  └─ seed.ts       # 示例数据
│  └─ test/            # 接口测试，每个测试用临时数据库
└─ web/
   ├─ vite.config.ts   # 开发时把 /api 转给后端
   └─ src/
      ├─ api/          # client.ts（真接口）、mock.ts（内存假数据），同一组函数
      ├─ storage.ts    # 浏览器里存凭证，唯一读写 localStorage 的地方
      ├─ pages/        # CreatePage、CreatedPage、EventPage
      └─ components/
```

| 命令 | 作用 |
| --- | --- |
| `npm install` | 装依赖 |
| `npm start` | 打包前端，然后启动后端，同一端口提供页面和接口 |
| `npm run seed` | 载入示例数据（可重复运行，只重置示例活动，不动其他活动） |
| `npm run dev` | 开发：后端 + Vite 热更新，Vite 把 `/api` 转给后端 |
| `npm run dev:mock` | 只起前端，用 `web/src/api/mock.ts` 的假数据 |
| `npm test` | 跑测试 |

前端路由：`/` 建活动；`/e/:slug/created` 活动已建好；`/e/:slug` 活动页（朋友和发起人视角、各种状态都由接口返回的数据决定）。后端对所有不以 `/api` 开头的 GET 返回 `index.html`。

## 数据

```
events
  id              INTEGER PRIMARY KEY
  slug            TEXT UNIQUE NOT NULL     -- 公开标识，随机 10 位
  title           TEXT NOT NULL
  start_at        INTEGER NOT NULL         -- UTC 毫秒
  location        TEXT NOT NULL
  capacity        INTEGER NOT NULL         -- 1–99
  description     TEXT NOT NULL DEFAULT ''
  organizer_hash  TEXT NOT NULL            -- 发起人凭证的 SHA-256，不存原文
  created_at      INTEGER NOT NULL

registrations
  id              TEXT PRIMARY KEY         -- 随机 10 位，可以公开
  event_id        INTEGER NOT NULL REFERENCES events(id)
  nickname        TEXT NOT NULL
  phone           TEXT NOT NULL
  token_hash      TEXT NOT NULL UNIQUE     -- 报名凭证的 SHA-256
  created_at      INTEGER NOT NULL
  UNIQUE (event_id, nickname)
```

- 取消、移除直接删掉这一行：名额和昵称立刻空出，没有“已取消”状态要过滤。
- 活动没有修改接口，“建好不能改”靠不提供接口来保证。
- 名单按 `created_at, rowid` 排序，就是报名先后。
- 后端只存 UTC 时间；“活动已开始”由后端按当前时间判断。

## 凭证和手机号

- 凭证用 `crypto.randomBytes(32).toString('base64url')` 生成，256 位随机，猜不到。活动 slug 和报名 id 也用 `randomBytes` 生成，不用自增数字，别人不能挨个试出别的活动。
- 数据库只存凭证的 SHA-256 摘要；数据库文件被拷走也拿不到能用的凭证。
- 怎么传、浏览器里怎么存，见 [api.md](api.md#凭证)。
- 公开接口不返回手机号，两层保证：公开查询不查 `phone` 列；`events.ts` 里只有一个函数把报名转成返回结构，只有 `isOrganizer` 为真时才加 `phone`。接口测试断言公开结果和错误凭证的结果里没有 `phone` 字段，也匹配不到 11 位数字。

## 最后一个名额不超卖

1. 报名用一条带条件的插入，插入行数为 0 就是已报满：

   ```sql
   INSERT INTO registrations (...)
   SELECT ... WHERE (SELECT COUNT(*) FROM registrations WHERE event_id = ?) < ?
   ```

   检查开始时间和插入放在同一个 `BEGIN IMMEDIATE` 事务里，中间没有 `await`。
2. 只有一个 Node 进程，`node:sqlite` 是同步调用，两个请求在进程里本来就不会交错；第 1 条保证以后就算换成多进程也不会超卖。

昵称重复同理，由 `UNIQUE (event_id, nickname)` 保证。

这样写，报名失败的原因自然按这个顺序出来（和 [api.md](api.md#失败时的返回) 的检查顺序一致）：在事务里先查活动是否存在、是否已开始；再做格式校验（不查库）；然后执行条件插入——活动已报满时条件不成立，一行都不插，也就碰不到唯一约束，返回 `EVENT_FULL`；没报满但昵称重复时插入撞上唯一约束，返回 `NICKNAME_TAKEN`。不要为了先报昵称重复而在插入前另查一次昵称。

接口测试：建名额 1 的活动，同时发 10 个报名请求，断言恰好 1 个 `201`、9 个 `409 EVENT_FULL`，再读活动 `registeredCount` 为 1。

## 本机运行和手机访问

- 后端监听 `0.0.0.0:8787`（`PORT` 可改），启动时打印本机局域网地址。
- **电脑上也用局域网地址打开，不用 `localhost`**：报名链接按当前地址拼，用 `localhost` 建活动，拼出的链接手机打不开；浏览器按地址分开存凭证，混用就认不出发起人。
- macOS 第一次启动时防火墙可能询问是否允许 node 接收连接，选允许。
- 局域网地址由路由器分配，可能会变；变了以后旧链接打不开，数据还在。需要固定就在路由器里给电脑绑定 IP，代码不处理。
- 局域网的 `http://` 地址不是浏览器认定的安全环境，手机上 `navigator.clipboard` 和 `crypto.randomUUID` 都不能用。“复制链接”先试 `navigator.clipboard`，不行用隐藏文本框加 `document.execCommand('copy')`，再不行让链接可长按选中。前端不用 `crypto.randomUUID`。
- 数据文件在 `data/laibulai.db`（`DATA_DIR` 可改）。重启不丢；删掉这个目录就是清空。

## 示例数据

- `npm run seed` 写入 4 个活动，slug 固定（`demo-open` 有人报名没满、`demo-full` 已报满、`demo-empty` 没人报名、`demo-started` 已开始）。每次运行先删这 4 个再重建。
- 时间按运行时刻算：未开始的是“现在 + 3 天”，已开始的是“现在 − 1 小时”。
- 示例活动直接写库生成，不走接口（接口建不出已开始的活动）。
- 名称、昵称都是编造的；手机号用 `13800000001` 这类明显的假号。
- 每次运行给这 4 个活动生成新的发起人凭证，只打印在终端：一段可以贴进浏览器开发者工具控制台的 `localStorage.setItem(...)`，用来测发起人视角。凭证不写进仓库。

## 前端先用 mock 开发

- `web/src/api/client.ts` 和 `mock.ts` 导出同一组函数（`createEvent`、`getEvent`、`register`、`deleteRegistration`），返回值和抛出的错误（含 `code`、`fields`）严格照 [api.md](api.md)。
- `mock.ts` 用内存数据，预置和示例数据一样的 4 个活动，每次请求延迟约 500 毫秒，能触发 `EVENT_FULL`、`EVENT_NOT_FOUND` 和网络失败。
- 页面只调这组函数，不直接 `fetch`。

## 分步实施

每步都能单独合并、单独退回。

| 步 | 做什么 | 谁做 |
| --- | --- | --- |
| 0 | 本文、`api.md`、`AGENTS.md` | 架构 |
| 1 | 仓库骨架：根 `package.json` 和 workspaces、`shared/contract.ts`、`.gitignore`（含 `data/`）、README 启动说明 | 后端开发 |
| 2a | 后端：建表、四个接口、凭证、不超卖、示例数据，接口测试覆盖 #1 全部验收标准 | 后端开发 |
| 2b | 前端：三个页面全部状态，用 mock 开发 | 前端开发 |
| 3 | 前端接真接口，`npm start` 由后端提供页面；按 #2 功能验收 | 前端开发；验收由测试负责 |

2a 和 2b 在第 1 步合并后可以同时做。单元测试由写代码的开发自己写。功能验收只在桌面浏览器的手机尺寸下进行（宽 390，另查 360 和 430），不用真机和虚拟机，不验微信内置浏览器。

## 风险

- `node:sqlite` 在 Node 22 是实验特性，启动时打印一行 ExperimentalWarning；已在 Node 22.22 上确认可用。以后接口有变就换 `better-sqlite3`，用法几乎一样，只改 `db.ts`。
- Node 直接运行 `.ts` 需要 Node ≥ 22.18。遇到不支持的写法时，加 `tsx` 一个开发依赖。
- 手机连不上时，先查路由器是否开了“设备隔离”（访客 Wi‑Fi 常见）。

## 什么时候该重新考虑

- 要放到公网、让不在同一个 Wi‑Fi 的人用：要加 HTTPS、限流，凭证和手机号的保护要重新看。
- 要开多个后端进程或多台机器：SQLite 单文件不再合适，换 PostgreSQL；接口约定不用变。
- 要“我建过的活动”、换手机还认得出发起人：需要账号或可导出的凭证，属于新需求。
