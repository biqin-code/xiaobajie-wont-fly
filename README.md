# 飞行小八戒

微信小游戏项目，使用 Cocos Creator 3.8.8（3.8 LTS）与 TypeScript 开发。

## 工程信息

- 项目显示名：飞行小八戒
- 技术包名：`flying-bajie`
- Cocos Creator：`3.8.8`
- 项目类型：2D
- 设计分辨率：`750 × 1334`，竖屏
- 目标平台：微信小游戏

## 打开工程

1. 启动 Cocos Creator 3.8.8。
2. 在项目管理器中选择“导入”。
3. 选择本目录作为项目目录。
4. 首次打开时等待 Creator 完成资源导入并生成 `library/`、`temp/` 和 `local/`。

不要提交或手工修改上述三个生成目录。美术源图保存在 `art_source/`，运行资源保存在 `assets/`。

## 当前阶段

已实现连续点击飞行、随机与动态障碍、计分、暂停、结算重开、角色动画、背景视差和六类音频。2026-12-08 补齐最高分保存、音乐/音效独立开关、安全区布局及音频裁剪压缩。

当前处于微信小游戏验收阶段，真机测试由项目所有者执行。历史验收见 [修复前报告](./docs/v1/15-WECHAT-QA-REPORT-20261208.md)，修复和复测见 [修复复测记录](./docs/v1/16-WECHAT-FIXES-20261208.md)。

## 构建与检查

```bash
npm run test:qa
npm run build:wechat
```

构建输出：`build/wechatgame`。构建脚本先执行严格 TypeScript 检查，再调用 Cocos Creator 3.8.8，按官方文档将成功退出码 36 转换为标准退出码 0，并校验 AppID 和基础库配置。日志与证据保存在 `outputs/qa-fixes-20261208/`。

当前调试基础库固定为 3.18.1，配置保存在 `build-templates/wechatgame/project.config.json`，避免重新构建时丢失。音频原件保存在 `art_source/audio-originals-20261208/`，运行资源为 AAC `.m4a`。

详细目录职责见 [项目结构说明](./docs/v1/09-PROJECT-STRUCTURE.md)。

