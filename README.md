<p align="center">
  <img width="140" src="docs/icon.png" alt="Kumone Logo" />
</p>

<h1 align="center">Kumone · Windows 移植版</h1>

<p align="center">
  <a href="https://github.com/StarrySkyehk/kumone_Windows/actions/workflows/windows.yml">
    <img src="https://github.com/StarrySkyehk/kumone_Windows/actions/workflows/windows.yml/badge.svg?branch=main" alt="Windows Build" />
  </a>
  <img src="https://img.shields.io/badge/base-v0.4.2-blue" alt="Base version" />
  <img src="https://img.shields.io/badge/platform-Windows%2010%2F11-0078D4?logo=windows" alt="Windows 10/11" />
  <img src="https://img.shields.io/badge/Tauri-2.x-24C8DB?logo=tauri&logoColor=white" alt="Tauri 2" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-LGPL--3.0--only-orange" alt="License" />
  </a>
</p>

<p align="center">
  <strong>雲の音</strong> — 基于 <a href="https://github.com/missuo/kumone">missuo/kumone</a> 的非官方 Windows 桌面移植版<br/>
  Tauri 2（Rust 核心 + React / TypeScript / Tailwind CSS 前端）· 无第三方 API 服务器
</p>

> [!IMPORTANT]
> 本仓库与网易云音乐没有任何关系，也不包含任何网易云音乐的域名和 API 地址。
>
> 本仓库为社区非官方 Windows 移植版本，**与原项目作者 missuo 无关**。如遇 Windows 版特有问题请在本仓库提交 Issue，勿打扰上游仓库。

---

## 致谢

- 上游原项目：[missuo/kumone](https://github.com/missuo/kumone)（LGPL-3.0-only）— 核心协议设计、功能规划与 UI 视觉参考
- 原项目致谢中提到的开源项目：[YesPlayMusic](https://github.com/qier222/YesPlayMusic)、[kaset](https://github.com/sozercan/kaset)、[LyricsX](https://github.com/ddddxxx/LyricsX)

---

## 目录说明

- `windows/`：Windows 移植版全部源码（前端 + `src-tauri/kumone-core` 纯 Rust 核心 + Tauri 2 桌面壳层）
- 其余目录：保留上游 `missuo/kumone` 的 macOS / iOS 源码作为参考，便于后续跟进上游更新
- `.github/workflows/windows.yml`：Windows 自动测试与打包工作流

---

## 已移植功能与特性

- 🔐 **首次使用配置门控** — 完整移植 `Upstream.swift` 算术验证初始化流程，配置仅本地保存
- 🔑 **多种登录方式** — 扫码登录（自动轮询状态）、手机短信验证码登录、Cookie 登录；本地 Cookie 持久化与自动续期
- 🏠 **推荐与发现** — 每日推荐（支持不感兴趣换一首）、私人漫游、心动模式、雷达歌单、推荐歌单、排行榜、新碟上架、推荐歌手、精选分类歌单
- 🔍 **搜索与链接直达** — 综合 / 单曲 / 歌手 / 专辑 / 歌单 / 播客，支持热搜榜、搜索历史、实时联想及粘贴链接跳转
- 📚 **音乐库与播客** — 我喜欢的音乐、创建 / 删除 / 收藏歌单、添加 / 移除歌曲、收藏专辑、关注歌手、最近播放 / 听歌排行、音乐云盘、播客订阅与节目播放
- 🎵 **播放与解锁** — 播放队列 / 下一首播放 / 随机 / 单曲循环 / 列表循环、标准 ~ Hi-Res 音质选择、定时关闭、听歌打卡、灰色歌曲第三方音源解锁（pyncmd / 酷狗 / 酷我，支持自定义优先级）
- 🖼 **沉浸播放页** — 封面取色渐变背景、**经典 / 黑胶唱片 / 极简** 三种布局、LRC/YRC 逐字卡拉 OK 歌词进度、内嵌评论栏
- 🪟 **桌面悬浮歌词** — 独立透明置顶窗口，支持鼠标穿透锁定、拖动记忆位置、双行 / 翻译 / 字号 / 颜色 / 卡拉 OK 高亮
- 💬 **评论与音效** — 热门 / 最新评论、点赞、楼中楼回复；10 段 Web Audio EQ 均衡器与 10 套预设
- ⌨️ **Windows 系统集成** — 无边框窗口、Windows 11 Mica 材质、系统托盘控制、Windows SMTC 媒体键、全局快捷键、GitHub Releases 更新检查
- 🌐 **主题与语言** — 浅色 / 深色 / 跟随系统，简体中文与 English

### 已知限制 / 与原版差异

- 暂未移植 macOS 专属功能：AutoMix（MLX/Metal 离线人声分离过渡）、iCloud 跨设备同步、自定义 LX Music 脚本音源
- 部分第三方音频 CDN 未开放 CORS 响应头，Web Audio 均衡器仅在兼容音频流下生效（音频本身可正常播放）
- 当前版本刚完成 CI 打包验证，如在 Windows 实机遇到界面细节或兼容问题欢迎反馈 Issue

---

## 下载与安装

### 系统要求

- Windows 10 / 11（`x64`）
- Microsoft Edge WebView2 Runtime（Windows 11 及新版 Windows 10 通常已预装）

### 获取安装包

- **方式一（GitHub Actions）**：前往 [Actions → Windows Build](https://github.com/StarrySkyehk/kumone_Windows/actions/workflows/windows.yml)，打开最近一次成功的构建，在页面底部 **Artifacts** 下载 `Kumone-Windows-Installers`，解压后包含：
  - NSIS 安装包（`*.exe`，推荐）
  - MSI 安装包（`*.msi`）
  - 独立可执行文件（`kumone-windows.exe`）
- **方式二（GitHub Releases）**：推送 `win-v*` 或 `v*` 标签后会自动发布到 [Releases](https://github.com/StarrySkyehk/kumone_Windows/releases)
- **方式三（自行构建）**：Fork 本仓库后在 `Actions → Windows Build → Run workflow` 即可触发托管的 `windows-latest` 构建

---

## CI 自动构建说明

工作流文件：[`.github/workflows/windows.yml`](.github/workflows/windows.yml)

- `core-tests`（`ubuntu-latest`）：运行 `kumone-core` 纯 Rust 单元测试（加密、算术门控、解锁匹配、版本比较）
- `build-windows`（`windows-latest`）：自动构建并上传 NSIS（`.exe`）与 MSI 安装包
- 推送 `windows/**` 变更、手动触发或推送 `win-v*` / `v*` 标签时自动执行；标签推送会额外创建 GitHub Release 并附带安装包

---

## 本地开发与构建

环境要求：Node.js 20+、Rust stable toolchain、Windows WebView2 Runtime。

```bash
# 运行纯 Rust 核心单元测试（可在 Linux / macOS / Windows 上执行）
cargo test --manifest-path windows/src-tauri/Cargo.toml -p kumone-core

# 前端依赖与构建
cd windows
npm ci
npx tsc --noEmit
npm run build

# 启动 Tauri 2 开发模式 / 打包 Windows 安装包
npm run tauri dev
npm run tauri build -- --bundles nsis,msi
```

---

## 许可协议与免责声明

本项目以 [LGPL-3.0-only](LICENSE) 协议开源（随附 [GPL-3.0](COPYING) 文本），仅供学习交流。

1. 本仓库不包含任何第三方音乐平台的域名、API 地址或版权音频资源。
2. 音乐数据与版权归各自权利人及音源平台所有；请尊重版权，支持正版。
3. 请勿在违反当地法律法规的情况下使用本项目。
