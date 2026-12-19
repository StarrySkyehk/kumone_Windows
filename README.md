<p align="center"><a href="https://github.com/StarrySkyehk/lx-music-mobile-ios"><img width="160" src="https://github.com/lyswhut/lx-music-mobile/blob/master/doc/images/icon.png" alt="lx-music logo"></a></p>

<h1 align="center">LX Music 移动版 · iOS 移植版</h1>

<p align="center">
  <a href="https://github.com/StarrySkyehk/lx-music-mobile-ios/actions/workflows/ios-ipa.yml"><img src="https://github.com/StarrySkyehk/lx-music-mobile-ios/actions/workflows/ios-ipa.yml/badge.svg?branch=ios-adaptation" alt="Build iOS IPA"></a>
  <img src="https://img.shields.io/badge/base-v1.9.4-blue" alt="Base version">
  <img src="https://img.shields.io/badge/iOS-13.4%2B-lightgrey" alt="iOS 13.4+">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-green" alt="License"></a>
</p>

<p align="center">基于 <a href="https://github.com/lyswhut/lx-music-mobile">lyswhut/lx-music-mobile</a> <code>v1.9.4</code> 的非官方 iOS 移植版本（仅供学习与技术交流）。</p>

> **声明**：本仓库为社区非官方 iOS 移植版本，**与原项目作者 lyswhut 无关**。如遇 iOS 移植特有问题请在本仓库提交 Issue，勿打扰上游仓库。

---

## 致谢

- 上游原项目：[lyswhut/lx-music-mobile](https://github.com/lyswhut/lx-music-mobile)（Apache-2.0）
- iOS 移植参考：[Q-1515/lx-music-mobile](https://github.com/Q-1515/lx-music-mobile)（`ios-adaptation` 分支）

---

## 分支说明

- `master`：同步上游 `lyswhut/lx-music-mobile` 源码，便于后续合并上游更新
- `ios-adaptation`：iOS 移植代码与 GitHub Actions 构建配置

---

## 已适配的 iOS 功能与特性

- 基于上游 **`v1.9.4`**（保留最新音乐源更新、官方 QRC 歌词解密、音频卸载修复等）
- **最低系统要求**：iOS 13.4 及以上（`arm64`）
- **后台播放与锁屏控制**：支持音频后台保活与 NowPlaying 信息/封面/进度控制
- **FLAC 原生解码链路**：集成 `LXLibFLAC`（XCFramework）
- **音效系统**：10 段均衡器、环境音效（IR 卷积）、音调调节、3D 环绕及自定义预设
- **数据同步**：支持连接 [lx-music-sync-server](https://github.com/lyswhut/lx-music-sync-server)，切回前台自动重连
- **应用内更新检查**：已禁用 Android APK 更新检测

### 已知限制 / 与 Android 版差异

- 不支持桌面歌词（iOS 系统限制）
- 不支持 Android 专属蓝牙歌词广播接口
- 默认提供**未签名 IPA**，需自行签名安装
- 在线音频仍需自行导入自定义音源脚本后使用

---

## 下载与安装

### 1. 获取 IPA

- **方式一（GitHub Actions）**：前往 [Actions → Build iOS IPA](https://github.com/StarrySkyehk/lx-music-mobile-ios/actions/workflows/ios-ipa.yml)，打开最近一次成功的构建，下载 `ios-ipa-v1.9.4-unsigned` 并解压得到 `lx-music-mobile-v1.9.4-ios-unsigned.ipa`。
- **方式二（自行触发构建）**：Fork 本仓库后，进入 `Actions → Build iOS IPA → Run workflow` 即可使用 GitHub 托管的 macOS runner 编译。

### 2. 签名与安装

未签名 IPA 可通过以下常见工具安装到 iPhone / iPad：

- **TrollStore**（若设备系统版本支持，免重签）
- **SideStore / AltStore**
- **Sideloadly / 爱思助手** 等自签工具
- 个人开发者证书 / 企业签 / 第三方签名工具

> 如需在首次安装后导入音源或备份，App 已开启 `UIFileSharingEnabled`，也可通过系统「文件」App 访问。

---

## CI 自动构建与签名（可选）

工作流文件：[`.github/workflows/ios-ipa.yml`](.github/workflows/ios-ipa.yml)（运行环境：`macos-15` + `Xcode 16.4`）。

默认每次推送至 `ios-adaptation` 分支、推送 `v*` 标签或手动触发时，都会构建并上传**未签名 IPA**。

如需同时导出**已签名 IPA**，可在仓库 `Settings → Secrets and variables → Actions` 中配置以下 Secrets：

| Secret 名称 | 必填 | 说明 |
| --- | :---: | --- |
| `IOS_P12_BASE64` | 是 | `.p12` 证书文件的 Base64 内容 |
| `IOS_P12_PASSWORD` | 是 | `.p12` 证书密码 |
| `IOS_MOBILEPROVISION_BASE64` | 是 | `.mobileprovision` 描述文件的 Base64 内容 |
| `IOS_TEAM_ID` | 是 | Apple Developer Team ID |
| `IOS_BUNDLE_IDENTIFIER` | 否 | 自定义 Bundle ID（默认 `cn.toside.music.mobile`） |
| `IOS_EXPORT_METHOD` | 否 | 导出方式（默认 `ad-hoc`） |

---

## 本地开发说明

```bash
npm ci               # 安装依赖并自动执行 dependencies-patch.js
npx tsc --noEmit     # TypeScript 类型检查
npm run lint:sound-effect-dsp
```

在 macOS 上编译 iOS 工程：

```bash
cd ios
bundle install
NO_FLIPPER=1 bundle exec pod install --repo-update
open LxMusicMobile.xcworkspace
```

---

## 许可协议与免责声明

本项目基于 [Apache License 2.0](LICENSE) 开源，并完整沿用上游 [lx-music-mobile](https://github.com/lyswhut/lx-music-mobile) 的补充协议与免责声明：

1. 本项目本身不内置获取音频数据的能力，在线音频需由使用者自行配置的“自定义源”返回。
2. 使用过程中产生的版权数据请于 **24 小时内** 清除；请尊重版权，支持正版。
3. 本项目完全免费且仅用于技术学习与交流，**禁止在违反当地法律法规的情况下使用**，不接受任何商业合作及捐赠。
4. 使用本项目即表示你已阅读并接受上述协议及上游仓库中的完整[项目协议](https://github.com/lyswhut/lx-music-mobile#项目协议)。
