# Kumone for Windows (雲の音)

基于原项目 [missuo/kumone](https://github.com/missuo/kumone) 的 **Windows 桌面版**，采用 **Tauri 2（Rust 后端 + React/TypeScript/Tailwind CSS 前端）** 构建，延续原项目简洁通透的视觉设计语言与「无内置第三方域名、无第三方 API 服务器」的原则。

## 功能特性

- **首次使用配置门控**：完整移植原项目 `Upstream.swift` 算术验证初始化流程，仓库内不包含任何第三方域名。
- **多种登录方式**：扫码登录（自动轮询状态）、手机短信验证码登录、Cookie 登录；Cookie 本地持久化与自动续期。
- **发现与浏览**：
  - **推荐**：每日推荐、私人漫游、心动模式、雷达歌单、推荐歌单、排行榜、新碟上架、推荐歌手
  - **精选**：分类歌单（全部 / 精品 / 华语 / 欧美 / 日语 / 韩语 / 流行 / 摇滚 / 场景等）无限加载
  - **排行榜**：官方与全球榜单总览
  - **搜索**：热搜榜、搜索历史、实时搜索建议、粘贴链接直达，支持综合 / 单曲 / 歌手 / 专辑 / 歌单 / 播客
- **完整音乐库与播客**：我喜欢的音乐、创建 / 删除 / 收藏歌单、添加 / 移除歌曲、收藏专辑、关注歌手、最近播放 / 听歌排行、音乐云盘、播客与节目播放。
- **播放与解锁**：播放队列 / 下一首播放 / 随机 / 单曲循环 / 列表循环、标准 ~ Hi-Res 音质选择、定时关闭、听歌打卡、灰色歌曲第三方音源解锁（内置 `pyncmd` / 酷狗 / 酷我，支持导入 **洛雪音乐 / LX Music** 格式自定义源脚本，文件 / URL / 粘贴三种方式，统一优先级排序与沙盒 Web Worker 运行；支持**一键测试延迟 / 按延迟排序**，播放时**并发竞速前 20 个已启用音源**优先采用最快返回链接）。
- **歌词与沉浸播放页**：
  - 右侧毛玻璃歌词 / 播放队列抽屉
  - 沉浸播放页：封面取色渐变背景、**经典 / 黑胶唱片 / 极简** 三种布局、逐字卡拉 OK 歌词进度、内嵌评论栏
  - **桌面悬浮歌词**：独立透明置顶窗口，支持鼠标穿透锁定、拖动记忆位置、双行 / 翻译 / 字号 / 颜色 / 卡拉 OK 高亮
- **评论与音效均衡器**：热门 / 最新评论、点赞、楼中楼回复；10 段 Web Audio EQ 均衡器与 10 套预设。
- **Windows 系统集成**：自定义无边框窗口、Windows 11 Mica 材质、系统托盘控制、Windows SMTC 媒体键（`souvlaki`）、全局快捷键、GitHub Releases 更新检查。
- **外观与多语言**：浅色 / 深色 / 跟随系统，简体中文与 English。

## 目录结构

```
windows/
├── src/                    # React + TypeScript + Tailwind v4 前端
│   ├── components/         # Sidebar, TopBar, PlayerBar, NowPlaying, DesktopLyrics, EQ, Comments...
│   ├── pages/              # Home, Explore, FM, Toplists, Search, Playlist, Album, Artist, Cloud, Podcasts...
│   ├── stores/             # Zustand 状态管理 (app / player / settings)
│   └── lib/                # API 封装, LRC/YRC 歌词解析, 音频引擎, 取色, i18n
└── src-tauri/
    ├── kumone-core/        # 纯 Rust 核心库（eapi 加密、Cookie/HTTP 客户端、解锁音源、存储、更新检查）
    └── src/                # Tauri 2 壳层（托盘、桌面歌词窗口、Windows SMTC）
```

## 本地构建

环境要求：
- Node.js 20+
- Rust stable toolchain
- Windows WebView2 Runtime（Windows 10/11 通常已内置）

```bash
cd windows
npm install
npm run build         # 仅构建前端
npm run tauri dev     # 启动开发模式
npm run tauri build   # 打包 NSIS (.exe) 与 MSI 安装包
```

运行纯 Rust 核心单元测试：

```bash
cargo test --manifest-path windows/src-tauri/Cargo.toml -p kumone-core
```

## 自动构建 Windows 安装包（GitHub Actions）

已配置 [`.github/workflows/windows.yml`](../.github/workflows/windows.yml)：推送 `windows/**` 变更、手动触发 `workflow_dispatch`，或推送 `win-v*` / `v*` 标签时，GitHub Actions 会自动在 `windows-latest` 上编译并产出 `.exe`（NSIS）和 `.msi` 安装包供下载。

## 协议

与原项目一致，采用 [LGPL-3.0-only](../LICENSE) 协议开源。
