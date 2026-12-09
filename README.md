# 墨读 · Bilingual Reader

面向 Windows 的本地双语阅读器。连续三栏布局、衬线字体和磨砂材质，阅读、查词、划线与 AI 答疑在同一个窗口中完成。

## 功能

- 顶栏主题图标切换浅色、深色、护眼暖色；全界面配色同步，选择保存在本机，下次打开自动恢复。

- 导入 EPUB、HTML、UTF-8 TXT，保留可支持的章节、图片和内部链接。
- 双语 HTML 默认展开英文原文；导入普通书籍不会自动翻译。`samples/demo.html` 是可自由使用的合成双语示例。
- 中英双向本地词典；中文选词显示简短英文对应词。查词不会调用 AI。
- 划线、笔记、恢复阅读位置、每 5 分钟按变化备份与 JSON 导入/导出。
- 顶栏时钟图标查看今日、本周、累计、近七天趋势与各书阅读时长。仅估算前台阅读：失焦、最小化、书库、设置或答疑输入时暂停，静读按屏幕文字量等待约 1–3 分钟；滚动或操作正文后恢复。每 15 秒及切书/退出时保存，随阅读记录备份。旧版本时长无法追溯；异常断电可能丢失末次保存后的少量时长。
- AI 流式答疑、连续追问、停止生成和对话历史。接入本机 Codex / Claude CLI，或 OpenAI 兼容、Anthropic Messages API。
- 点击输入框底部模型名切换接入和模型；顶部滑杆图标打开 API 设置。支持获取模型列表、自定义模型和连接测试。
- 共用可中断的动效实现，支持减少动态效果。具体规则见 [AGENTS.md](AGENTS.md)，检查结果见 [动效检查](docs/motion-audit.md)。

## 本地运行

Windows、Python 3.13、近期版本的 Microsoft Edge WebView2 Runtime。首次安装依赖需要网络；阅读和查词之后可以离线使用。AI 依赖所选服务与登录配置。

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe scripts\build_dictionary.py
.venv\Scripts\python.exe desktop.py
```

词库脚本从 ECDICT、CC-CEDICT 的公开来源下载数据并生成本地索引。原始下载放在 `.cache/`，索引放在 `data/dictionary/`；都不纳入 Git。也可以使用已有的 `ecdict.csv` 和 `cedict.gz`：

```powershell
.venv\Scripts\python.exe scripts\build_dictionary.py --source-dir C:\path\to\dictionary-sources
```

不生成词库也能阅读和使用 AI，查词会提示尚未安装。浏览器调试可运行 `python server.py`，默认地址为 `http://127.0.0.1:18765`；Windows 应用使用独立本机端口，不安装系统服务。

## AI 配置

- **Codex**：安装并登录本机 CLI；读取其实际模型列表，沿用本地服务商和认证。可选“沿用本地默认”。
- **Claude**：使用本机 Claude Code CLI 的登录与用户配置。模型别名的实际可用性由本地服务商和账户决定，可先测试连接。
- **第三方 API**：填写基础 URL（例如 `https://api.example.com/v1`）、Key、协议和模型 ID。支持 Chat Completions SSE 与 Anthropic Messages SSE，不保证所有厂商的私有协议兼容。

桌面应用单独的登录态仅在本机 CLI 共享时才能复用；阅读器不会提取其他应用的私有登录凭据。可通过 `READER_CODEX` / `READER_CLAUDE` 环境变量指定 CLI 可执行文件。

测试连接只发送简短测试文字；正常提问会把所选片段、附近上下文及近期对话发给当前接入。切换模型从下一次回答生效，回答记录实际模型。

## 数据与安全

- `data/library.sqlite3`：书籍、笔记、进度和 AI 历史。
- `data/library-before-state-parts.sqlite3`：首次升级增量存储前自动保留的旧数据库副本，仅用于恢复升级前的数据。
- `data/reading-backup.json`：阅读记录备份，不含 API 配置或 Key。
- `data/ai-settings.json`：AI 设置；Key 使用 Windows 当前用户的 DPAPI 加密。更换电脑或 Windows 账户后需重新填写。
- `data/webview-profile/`：窗口内浏览器的本地配置。

修改 API 地址或协议后不会沿用旧 Key。HTTP 重定向不会携带 Key 跳转到其他端点。本机服务限制请求来源和写请求标记。阅读器不是其他应用的凭据管理器。

迁移前退出程序，再备份整个 `data/`。更新已安装应用时仅替换 exe 和 `_internal`，保留 `data/`。仓库不含任何真实书籍、译文、阅读记录、登录凭据或预配置 API Key。

## 构建 Windows 免安装版

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-build.txt
.venv\Scripts\python.exe scripts\build_windows.py
```

输出在 `dist/墨读/`。保留整个文件夹，双击 `墨读.exe`。构建脚本只打包程序、网页、图标、许可证和生成的词典；不打包个人书库。建议先生成词典再构建。

## 测试

Node.js 22.12+。所有默认测试使用合成数据、模拟流与临时目录；不调用真实付费模型。

```powershell
npm ci
npm test
.venv\Scripts\python.exe tests\test_backend.py
.venv\Scripts\python.exe tests\test_reading_stats.py
.venv\Scripts\python.exe tests\test_state_store.py
.venv\Scripts\python.exe tests\test_ai_providers.py
```

JS 测试验证交互状态和动画中断逻辑，不能替代实际 WebView2 动画观感检查。GitHub Actions 在 Windows 上运行这些自动检查。

增量保存、搜索索引及阅读统计的优化和验证范围见 [性能检查记录](docs/performance.md)。

## 结构

- `desktop.py`：pywebview Windows 外壳与退出保存。
- `server.py` / `books.py` / `dictionary.py`：本地服务、导入与离线查词。
- `ai_providers.py` / `codex_bridge.py`：AI 接入、流式协议和加密设置。
- `web/`：阅读器界面、主题、动效与 AI 设置。
- `scripts/` / `tests/`：词库生成、打包与合成测试。

第三方词库的许可与出处见 `licenses/`。CC-CEDICT 的派生词库遵循 CC BY-SA 4.0；ECDICT 许可独立保留。
