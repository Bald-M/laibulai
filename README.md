# laibulai
来不来：活动报名小站

查看[更新日志](CHANGELOG.md)。

## 当前可运行的检查

开发和构建推荐使用 Node.js 22.22.2。在仓库根目录运行：

```sh
npm install
npm test
```

根目录的 `npm test` 先检查共享契约和工作区类型，再运行共享常量测试及各工作区测试。接口测试使用临时数据库。

指向 `main` 的 PR 和推送到 `main` 的提交会由 GitHub Actions（`.github/workflows/ci.yml`）自动运行 `npm ci`、`npm test`、`npm run lint --workspace web`、`npm run build` 和空白检查。

## Node.js 版本与开发依赖

根包的 `engines.node` 保留运行下限 `>=22.18.0`，在该版本上，后端无需额外参数就能直接运行项目里的 TypeScript 文件。

开发工具链有更严格的要求。当前锁文件中，`@vue/test-utils` 通过 `js-beautify` 引入的 `nopt@10.0.1` 和 `abbrev@5.0.0` 要求 `^22.22.2 || ^24.15.0 || >=26.0.0`。在 Node.js 22.18.0 和 22.19.0 上，默认配置下的 `npm ci` 会提示两条 `EBADENGINE` 警告，安装、测试和构建仍可通过。其他 Node.js 主版本（如 23、25）未验证。启用 `engine-strict` 时，请使用符合开发依赖要求的版本。

根目录 `package.json` 的两处 `overrides` 仅针对 `js-beautify@2.0.3` 这条开发依赖链，用来消除旧版依赖的审计告警。升级 `js-beautify` 后要重新核对每条覆盖。若仍需覆盖，将键名中的版本号改为新版本，若不再需要则删除对应覆盖。

- `js-beautify` 要求 `glob@^13.0.6`，会间接引入 `minimatch` 10，且 `glob` 13 自身也有安全告警。覆盖为 `glob@^14.0.9` 后可使用 `minimatch` 11。
- 同一依赖链上的 `editorconfig@3.0.2` 直接要求 `minimatch@~10.2.4`。仅升级 `glob` 仍会保留这份旧依赖，因此另行覆盖为 `minimatch@^11.0.13`。

当上游放宽版本范围，允许直接安装修复版时，逐条移除对应覆盖并在仓库根目录验证。

1. 运行 `npm update js-beautify editorconfig glob minimatch`，让 npm 重新解析依赖并更新锁文件。在当前锁文件和 npm 10.9.7 下，仅运行 `npm install` 不会更新这些条目。
2. 运行 `npm ci`，再运行 `npm ls js-beautify glob editorconfig minimatch`。后者须以退出码 0 结束，依赖树中不能有 `invalid`，已移除覆盖的依赖不能再标为 `overridden`。两条覆盖都移除后，输出中不应再出现 `overridden`。
3. 运行 `npm audit`、`npm test` 和 `npm run build`。只有原有安全告警没有恢复且测试、构建均通过，才保留这次移除。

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
CI 空白检查验证（临时） 
