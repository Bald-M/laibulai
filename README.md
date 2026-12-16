# laibulai
来不来：活动报名小站

查看[更新日志](CHANGELOG.md)。

## 当前可运行的检查

使用 Node.js 22.18 或更高版本，在仓库根目录运行：

```sh
npm install
npm test
```

根目录的 `npm test` 先检查共享契约和工作区类型，再运行共享常量测试及各工作区测试。接口测试使用临时数据库。

## 启动

安装依赖后在根目录运行：

```sh
npm run seed
npm start
```

`npm run seed` 是可选步骤，载入四个示例活动。重复载入只重置这四个示例活动，并换发发起人凭证；载入时终端输出的凭证仅供本地测试，请勿分享。

`npm start` 先用 `npm run build` 打包前端，再启动后端。页面和接口由后端在同一个端口提供（默认 `8787`，接口在 `/api` 下），不用另外启动前端。

启动时终端会打印 `http://<电脑局域网 IP>:8787` 这样的地址。电脑和连着同一个 Wi-Fi 的手机都用这个地址打开，电脑上也不要用 `localhost`：

- “复制链接”按当前打开页面的地址生成。用 `localhost` 建活动，复制出来的链接也是 `localhost`；手机上的 `localhost` 指的是手机自己，打不开。
- 浏览器按地址分开保存发起人和报名人的身份。在一个地址下建的活动、报的名，换另一个地址打开（`localhost` 和局域网地址算两个，电脑的局域网 IP 变了也算），就认不出你是发起人或已经报名；换回原来的地址又能认出来。

只想运行后端、不打包页面时，用 `npm start --workspace server`，再用打印的地址加 `/api/events/demo-open` 查看示例。

默认数据库为 `data/laibulai.db`。备份时先停止服务，再复制整个 `data/` 目录（自定义目录时复制整个 `DATA_DIR`）。用 `DATA_DIR` 更改数据目录时，载入示例和启动服务要使用同一目录。端口可通过 `PORT` 调整。局域网 HTTP 是明文传输，只用编造的数据。

从版本 1 升级到版本 2 时，程序会在数据目录中自动保存迁移前的备份 `laibulai-v1-*.db`。确认迁移无误且不再需要回滚后，可以删除这些备份。

开发时，`npm run dev` 同时运行两个工作区的 `dev` 脚本。只开发页面时可用 `npm run dev:mock` 启动前端的内存示例模式。

详见[架构和分步计划](docs/architecture.md)与[接口约定](docs/api.md)。开发规则见 [CLAUDE.md](CLAUDE.md) 和 [docs/rules/](docs/rules/)。
