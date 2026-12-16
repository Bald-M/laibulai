# laibulai
来不来：活动报名小站

## 当前可运行的检查

使用 Node.js 22.18 或更高版本，在仓库根目录运行：

```sh
npm install
npm test
```

目前只有仓库骨架。根目录声明了 `server` 和 `web` 两个 npm 工作区，尚未提供服务、页面或示例数据。
`npm test` 先运行 `npm run typecheck` 检查 [契约类型用例](shared/contract.types.ts)，
再用 `node --test shared/contract.test.mjs` 检查共享常量。当前测试范围仅限[共享契约](shared/contract.ts)，不覆盖接口或页面。

## 工作区就绪后的启动步骤

以下命令依赖后续工作区，目前执行会失败。工作区加入后先在根目录重新运行 `npm install`。

1. 可选：运行 `npm run seed` 载入四个示例活动。重复执行只重置示例活动。
2. 运行 `npm start`，先用 `npm run build` 打包前端，再启动后端。
3. 电脑和手机连同一个 Wi-Fi，都用终端打印的 `http://<电脑局域网 IP>:8787` 打开。不要混用 `localhost`，否则手机无法打开分享链接，浏览器也无法识别原地址保存的凭证。

默认数据库为 `data/laibulai.db`。用 `DATA_DIR` 更改数据目录时，载入示例和启动服务要使用同一目录。端口可通过 `PORT` 调整。局域网 HTTP 是明文传输，只用编造的数据。

开发时，`npm run dev` 同时运行两个工作区的 `dev` 脚本。只开发页面时可用 `npm run dev:mock` 启动前端的内存示例模式。

详见[架构和分步计划](docs/architecture.md)与[接口约定](docs/api.md)。
