# Windows 软件与目录清单

---
title: Windows 软件与目录清单
date: 2026-12-10
tags: [Windows, 软件, 工具, 开发环境, 目录]
description: 按当前 D 盘实际目录与 winget 安装记录整理的 Windows 软件、游戏与工作区清单。
---

> 更新于 2026-12-10。口径是 **D 盘实际目录 + winget / UniGetUI 安装记录**，不再沿用旧版按 C / D 盘混排的「软件列表」。  
> 旧路径 `D:\base\winget` 已不存在；安装记录里仍指向它的条目不再计入当前安装。  
> 本文原名 `software-list.md`，现改名为 `Windows 软件与目录清单.md`。

## 磁盘结构

```text
D:\
├─ usr\                    Linux 风格的程序前缀
│  ├─ bin\                 软件、winget 软件安装包
│  ├─ fun\                 游戏、游戏平台
│  └─ local\bin\           便携软件快捷方式
├─ etc\                    配置文件（对应 Linux /etc）
├─ home\cmixed\            用户数据与工作区
│  ├─ code\                语言项目
│  ├─ project\             项目
│  ├─ system\              包括字体
│  ├─ Documents\           文档、Obsidian 等知识库软件仓库
│  ├─ Desktop\             学校事务 / 学校课程 / extra
│  ├─ Pictures\            壁纸 / 手机图片 / 档案
│  └─ Music\  Videos\
├─ lib\                    cargo / pixi / uv 等包管理工具缓存
├─ opt\driver_bak\         驱动备份
├─ var\                    运行数据与缓存
│  ├─ cache\               应用缓存（QQ 音乐 / 微信 / 腾讯会议 / Bandizip 等）
│  └─ lib\containers\do\  WSL / Docker 的 ext4.vhdx
├─ tmp\                    临时目录
└─ ...
```

**命名约定**：`usr/bin` 下每个软件一个目录，目录名尽量保持 `PackageId` 或原安装名；**不改成中文名**。winget 的卸载、升级和开始菜单快捷方式都按这个路径工作，改名会让它们找不到程序。中文说明只写在本清单里。

## D:\usr\bin

### 开发与终端

- **CMake** — `Kitware.CMake`
- **Ninja** — `Ninja-build.Ninja`
- **Node.js** — `OpenJS.NodeJS`
- **pixi** — `prefix-dev.pixi`
- **Lua Language Server** — `LuaLS.lua-language-server`
- **Visual Studio Code** — `Microsoft VS Code`
- **Flutter SDK** — `flutter`
- **ccswitch** — Claude Code 配置切换
- **Qoder CN** — `Alibaba.Qoder.CN`
- **Winc** — `DEEIX-AI.Winc`
- **Bionic** — `ElementLabs.Bionic`
- **ArtCraft** — `ArtCraft.ArtCraft`
- **WorkBuddy** — `workbuddy`

> Git 实际在 `C:\Program Files\Git`；winget 历史里曾指向 `D:\usr\bin\Git.Git`，当前目录不存在，不重复列在这里。

### 系统、文件与硬件

- **Process Lasso (Beta)** — `BitSum.ProcessLasso.Beta`
- **FastCopy** — `FastCopy.FastCopy`
- **Filee** — `KnifeLemon.Filee`
- **QuickView** — `justnullname.QuickView`
- **WinMerge** — `WinMerge.WinMerge`
- **WSL Dashboard** — `Owu.WSLDashboard`
- **Magpie** — 窗口放大 / 缩放
- **BibaInspection** — 验机 / 硬件检测
- **Flydigi Space Station** — `Flydigi.FlydigiSpaceStation`

### 网络、远程与下载

- **Clash Verge** — `ClashVergeRev.ClashVergeRev`
- **ToDesk** — `todesk`
- **LeiGod 加速器** — `LeiGod_Acc`
- **Ghost Downloader** — `XiaoYouChR.GhostDownloader`

### 文件、阅读与创作

- **Bandizip** — 压缩 / 解压
- **Bandicam** — `BandicamCompany.Bandicam`
- **HandBrake** — `HandBrake.HandBrake`
- **UPDF** — `Superace.UPDF`
- **Typora** — Markdown 编辑器
- **Obsidian** — `Obsidian.Obsidian`
- **Zotero** — `DigitalScholar.Zotero`（旧 `zotero` 目录待清理）
- **DaVinci Resolve** — `davinci`

### 通讯与娱乐

- **QQ** — `qq`
- **微信** — `Weixin`
- **QQ 音乐** — `QQMusic`
- **bilibili** — 网页版，无独立客户端目录

## D:\usr\fun

- **Steam** — `steam`
- **Xbox** — `xbox`
- **米哈游** — `mihoyo`
- **JJ 对战平台** — `JJPlatform`
- **RA3 战网** — `RA3BattleNet`
- **植物大战僵尸融合版 4.2** — `植物大战僵尸融合版4.2`
- **红色警戒 II** — `Command and Conquer Red Alert II.7z`（压缩包，未展开）

## C 盘：系统、驱动与大型套件

C 盘只留**系统级、驱动、Office / Visual Studio / WSL** 这类不适合搬家的东西：

- **Windows / 驱动**：NVIDIA、AMD、Intel、Lenovo、X-Rite Color Assistant
- **开发**：Visual Studio、LLVM、Git、PowerShell 7、WSL、Windows Kits、MSBuild、NuGet
- **办公**：Microsoft Office、Microsoft 365 组件
- **系统工具**：Everything、Huorong（火绒）、PixPin、UniGetUI
- **运行库**：.NET Desktop Runtime、Microsoft Visual C++ Redistributable
- **容器**：Podman Desktop / Podman CLI（`C:\Users\cmixe\AppData\Local\Programs\Podman`）

其余可移植软件统一放 `D:\usr\bin`，避免 C 盘继续膨胀。

## D:\home\cmixed

### code

| 目录 | 内容 |
| --- | --- |
| `cs` | C# 实验与 `bin` / `obj` |
| `cxx` | C++：`CnC_Remastered_Collection` / `dsh-acl-recovery` / `pixi` / `QuickView` / `zcol` |
| `py` | Python |
| `rs` | Rust：`accent-colors` / `ra2-clicker` |
| `ts` | TypeScript |
| `vs` | Visual Studio 相关 |

### project

- `craft-anything`
- `InnoSetup`
- `Resolve Project Library`（DaVinci Resolve 项目库）

### 其他

- `system\01 字体`：字体资源
- `Documents\ob_cmx`：Obsidian 仓库（本清单在 `cmixed/blog/`）
- `Desktop`：学校事务 / 学校课程 / extra
- `Pictures`、`Music`、`Videos`：个人媒体

## D:\etc 与 D:\var

这一层是照着 Linux 的目录职责做的，不按「哪个软件」分：

- **`D:\etc`**：配置文件位。对应 Linux `/etc`，放应用配置、脚本、服务的环境文件；当前是空目录，后续新增长期配置时优先放这里，不再散落到软件安装目录。
- **`D:\var\cache`**：应用缓存。当前有 Bandizip、FilmCraft、QQ 音乐、Tencent Files、TencentMeeting、微信（`xwechat_files`）等。
  - QQ 音乐 / Bandizip 等纯缓存可以清；
  - `xwechat_files` 里可能混有微信聊天数据，不能按「缓存」整目录删除。
- **`D:\var\lib\containers\do\ext4.vhdx`**：WSL / Docker 的虚拟磁盘，当前约 59GB。**不要当临时文件删**；WSL 发版迁移或扩容时先备份。
- **`D:\var\lib\containers_bak\do.tar.gz`**：上面的备份归档，当前约 23GB；确认新虚拟机可用前不要清。
- **`D:\var\lib\containers\do\shortcut.ico`**：启动入口图标，随虚拟磁盘保留。

## winget 安装记录

当前 `D:\usr\bin` 中能从 winget 记录对上版本的软件：

| 软件 | winget ID | 版本 |
| --- | --- | --- |
| CMake | `Kitware.CMake` | 4.4.4 |
| FastCopy | `FastCopy.FastCopy` | 5.12.0 |
| Filee | `KnifeLemon.Filee` | 2.6.0 |
| HandBrake | `HandBrake.HandBrake` | 1.11.2 |
| Lua Language Server | `LuaLS.lua-language-server` | 3.19.2 |
| ninja | `Ninja-build.Ninja` | 1.13.2 |
| Node.js | `OpenJS.NodeJS` | 26.12.1 |
| pixi | `prefix-dev.pixi` | 0.86.0 |
| Process Lasso (Beta) | `BitSum.ProcessLasso.Beta` | 19.2.0.40 |
| Qoder CN | `Alibaba.Qoder.CN` | 0.6.2 |
| Winc | `DEEIX-AI.Winc` | 0.2.719 |
| WinMerge | `WinMerge.WinMerge` | 2.16.60.2 |
| WSL Dashboard | `Owu.WSLDashboard` | 0.14.0 |
| Zotero | `DigitalScholar.Zotero` | 10.0.10 |
| Bionic | `ElementLabs.Bionic` | 1.2.6+2 |
| Clash Verge | `ClashVergeRev.ClashVergeRev` | 2.5.10 |
| Ghost Downloader | `XiaoYouChR.GhostDownloader` | 4.4.5 |
| UPDF | `Superace.UPDF` | 3.0.2.641 |
| Obsidian | `Obsidian.Obsidian` | 1.15.1 |
| Bandicam | `BandicamCompany.Bandicam` | 27.0.6.2686 |

`winget list` 里仍可能看到旧路径 `D:\base\winget\...` 的记录；那些目录已经不存在，以本文的 `D:\usr\bin` 实盘为准。

## 维护约定

1. 新软件优先用 winget 安装到 `D:\usr\bin\<PackageId>`；不把程序目录改成中文名。
2. 每月执行一次 `winget list`，更新本文的 winget 表；需要备份时用 `winget export -o D:\home\cmixed\Documents\winget-packages.json`。
3. 新增分类时先看 `D:\usr\bin` 的实际目录，不凭旧清单猜路径。
4. 删除软件前先看 `D:\usr\bin` 对应目录；旧 `D:\base\winget` 只作历史记录，不再当作安装位置。
5. `D:\var\cache` 可定期清理；`D:\var\lib\containers`（WSL / Docker 虚拟磁盘）不能当缓存删；`D:\etc` 只放配置，不塞安装包。
