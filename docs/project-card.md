# 项目卡片说明约束（`.github/project-card.json`）

你正在处理 GitHub 仓库 `cmixed/<repo>`。请根据本仓库当前的代码与文档，创建或更新 `.github/project-card.json`，让 `cmixed.github.io` 首页的「项目」卡片能自动同步本项目的介绍。

只修改 `.github/project-card.json` 这一个文件，不要修改主页仓库，也不要编造仓库里不存在的功能。

## 文件位置与格式

- 路径：仓库根目录下的 `.github/project-card.json`，没有 `.github` 目录就创建
- 编码：UTF-8、LF 换行、无 BOM
- 格式：合法 JSON，两空格缩进；不要写注释、尾逗号或 Markdown 代码围栏
- `id`、`title`、`url` 以及项目展示顺序由主页仓库维护，**不要**写进这个文件

示例：

```json
{
  "schema": 1,
  "subtitle": "一句话说明项目定位",
  "desc": "面向桌面端的示例工具：支持批量处理、配置热重载与快捷键操作，减少重复步骤。",
  "language": "Rust",
  "platform": "Windows",
  "tags": ["Tool", "Desktop", "CLI"]
}
```

## 字段要求

| 字段 | 必填 | 类型 / 长度 | 说明 |
| --- | --- | --- | --- |
| `schema` | 是 | 数字，固定为 `1` | 格式版本，当前只能是 `1` |
| `subtitle` | 是 | 字符串，1–24 字 | 一句话中文定位，例如「单头文件 C++23 终端颜色库」 |
| `desc` | 是 | 字符串，20–160 字 | 1–3 句中文简介：说明项目做什么、核心能力或亮点；纯文本，不换行，不放 Markdown 链接或 HTML |
| `language` | 是 | 字符串，1–24 字 | 主语言或带版本的主语言，例如 `Python`、`C++20`、`C++23`、`Rust`、`TypeScript`；只填一个，不要并列多种 |
| `platform` | 否 | 字符串，只能是 `Windows` / `Linux` / `macOS` / `Web` | 不适用就省略整个字段，不要写 `PC`、`跨平台` 等其他值 |
| `tags` | 是 | 字符串数组，1–3 个，每个 1–16 字 | 技术关键词 / 特性标签，不重复，不带 `#`，例如 `["LLM", "RAG", "AI"]` |

除上面 6 个字段外，不接受任何其他字段。

## 内容写法

- **先核实再写**：读 README、构建文件（`package.json` / `CMakeLists.txt` / `Cargo.toml` 等）和主要源码，只写已经实现、可以验证的能力
- **保持简洁**：`subtitle` 是一句定位，不重复仓库名；`desc` 用 1–3 句概括用途与最有辨识度的 2–3 个能力，不写路线图、不写「即将支持」
- **中文为主**：`subtitle` 与 `desc` 用中文；`tags` 与 `language` 保留技术专名原本大小写（如 `C++23`、`Vite`、`TypeScript`）
- **纯文本**：`subtitle`、`desc`、`language`、`platform` 都不能包含换行、制表符或控制字符；不要在 `desc` 里放 Markdown 语法、链接或 HTML 标签
- **不要泄露无关信息**：不写服务器地址、密钥、个人联系方式或未公开的内部信息
- **保留准确内容**：如果文件已存在，先读一遍；已经准确且仍符合格式的字段可以保留，只更新与当前项目不一致的部分

## 执行步骤

1. 查看仓库根目录是否已有 `.github/project-card.json`
2. 阅读 README 与主要项目文件，确认项目当前的功能、主语言、运行平台
3. 按上面的字段要求创建或更新 `.github/project-card.json`
4. 检查 JSON 能否解析、字段是否合法、有没有多写字段或改到其他文件
5. 按本仓库的提交约定提交；没有约定时可以提交 `docs: update project card`，并在回复里说明修改了哪些字段

## 完成前自检

- [ ] 文件路径是 `.github/project-card.json`，且只改了这一个文件
- [ ] `schema` 是 `1`
- [ ] `subtitle` 1–24 字，`desc` 20–160 字，都是中文纯文本、无换行
- [ ] `language` 只有一种，`platform` 若填写则在 `Windows` / `Linux` / `macOS` / `Web` 之内
- [ ] `tags` 1–3 个、互不重复、每个不超过 16 字
- [ ] 没有 `id`、`title`、`url` 等多余字段，没有注释或尾逗号
- [ ] 描述内容与仓库当前实现一致，没有编造或过期信息
