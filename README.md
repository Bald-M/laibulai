# laibulai
来不来：活动报名小站

## 当前可运行的检查

使用 Node.js 22.18 或更高版本，在仓库根目录运行：

```sh
npm install
npm test
```

根目录的 `npm test` 先检查共享契约和工作区类型，再运行共享常量测试及各工作区测试。接口测试使用临时数据库。

## 单独运行后端

当前版本提供接口和示例数据，页面工作区尚未加入。安装依赖后在根目录运行：

```sh
npm run seed
npm start --workspace server
```

载入示例是可选步骤。服务启动后，用终端打印的局域网地址加 `/api/events/demo-open` 查看示例。重复载入只重置四个示例活动，并换发发起人凭证。载入时终端输出的凭证仅供本地测试，请勿分享。

## 页面工作区加入后

1. 可选：运行 `npm run seed` 载入四个示例活动。重复执行只重置示例活动。
2. 运行 `npm start`，先用 `npm run build` 打包前端，再启动后端。
3. 电脑和手机连同一个 Wi-Fi，都用终端打印的 `http://<电脑局域网 IP>:8787` 打开。不要混用 `localhost`，否则手机无法打开分享链接，浏览器也无法识别原地址保存的凭证。

默认数据库为 `data/laibulai.db`。备份时先停止服务，再复制整个 `data/` 目录（自定义目录时复制整个 `DATA_DIR`）。用 `DATA_DIR` 更改数据目录时，载入示例和启动服务要使用同一目录。端口可通过 `PORT` 调整。局域网 HTTP 是明文传输，只用编造的数据。

从版本 1 升级到版本 2 时，程序会在数据目录中自动保存迁移前的备份 `laibulai-v1-*.db`。确认迁移无误且不再需要回滚后，可以删除这些备份。

开发时，`npm run dev` 同时运行两个工作区的 `dev` 脚本。只开发页面时可用 `npm run dev:mock` 启动前端的内存示例模式。

详见[架构和分步计划](docs/architecture.md)与[接口约定](docs/api.md)。开发规则见 [CLAUDE.md](CLAUDE.md) 和 [docs/rules/](docs/rules/)。
