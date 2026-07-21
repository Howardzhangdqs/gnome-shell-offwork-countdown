# 下班倒计时 · GNOME Shell 扩展

> 在顶栏实时显示距离下班的倒计时，以及今天已经「赚」到多少工资。

<!-- ![preview](./screenshot.png) -->
<!-- 截图占位：把截图放到仓库根目录命名为 screenshot.png，然后去掉本行注释 -->

## 功能

- **下班倒计时**：`下班 HH:MM:SS`，秒针匀速、每秒一跳。
- **今日已挣**：`已挣 ¥xxx.xx`，按「整分钱」离散累加（每挣 ¥0.01 跳一次，约 0.81s 一跳），不会出现浮点抖动。
- **三种状态**自动切换：
  - 工作中：`下班 HH:MM:SS · 已挣 ¥xxx.xx`
  - 已下班：`已下班 🎉 · 今日 ¥400.00 · 记得倒垃圾 🗑️`
  - 休息日：`休息中 🌴`
- **排班可配置**：按星期设默认下班时间；可用 `SPECIAL_DATES` 按日期临时覆盖（调休 / 节假日）。

## 环境要求

- GNOME Shell 45 / 46 / 47 / 48 / 49 / 50
- Wayland 或 X11 均可

## 安装（手动）

```bash
# 1. 克隆到 GNOME 扩展目录（目录名必须等于 UUID）
git clone https://github.com/Howardzhangdqs/gnome-shell-offwork-countdown.git \
  ~/.local/share/gnome-shell/extensions/offwork-countdown@example.com

# 2. 重启 GNOME Shell
#    Wayland：注销后重新登录
#    X11：Alt+F2 → 输入 r → 回车

# 3. 启用
gnome-extensions enable offwork-countdown@example.com
```

## 配置

所有配置都在 `extension.js` 顶部，改完需重启 Shell 生效：

```js
const SCHEDULE = {
    1: null,        // 周一 - 休
    2: [18, 30],    // 周二 [下班时, 下班分]
    3: [18, 30],    // 周三
    4: [18, 30],    // 周四
    5: [18, 30],    // 周五
    6: [18, 30],    // 周六
    7: null,        // 周日 - 休
};

const SPECIAL_DATES = {
    '2026-07-01': [18, 30],  // 按日期覆盖（调休），值同 SCHEDULE
};

const DAILY_SALARY = 400;    // 日薪（元）
const WORK_HOURS   = 9;      // 每日工作时长（小时），上班时间 = 下班时间 - WORK_HOURS
```

## 开发调试

本仓库提供 `dev.sh`，在独立嵌套窗口里加载扩展，**不污染主会话**（Wayland 下不能热重载主 Shell）：

```bash
# 前置：GNOME ≥ 49 走 --devkit，需要 devkit 依赖
sudo apt install mutter-dev-bin

# 启动嵌套 Shell（必须 setsid + 重定向，否则会阻塞当前终端）
setsid nohup ./dev.sh > /tmp/devshell.log 2>&1 < /dev/null &
sleep 5

# 在弹出的嵌套窗口里开一个终端，启用扩展
gnome-extensions enable offwork-countdown@example.com

# 改完代码：关掉嵌套窗口，重跑上面的启动命令即可重载
```

代码校验：

```bash
node --check extension.js               # 语法
npx --yes eslint@latest extension.js    # lint（或 npm run lint）
```

> 更详细的开发约定（杀进程注意事项、状态切换验证、已知坑等）见 [`AGENTS.md`](./AGENTS.md)。

## 实现要点

扩展用**两个独立计时器**驱动顶栏刷新，节奏互不干扰：

| 计时器 | 对齐目标 | 节奏 | 职责 |
|---|---|---|---|
| 秒针 | 下一个整秒边界 | ~1000ms | 倒计时秒匀速走 |
| 分钱 | 下一个整分钱边界 | ~810ms（9h / ¥400） | 金额一分一分涨 |

「已挣金额」与调度共用同一套连续公式 `floor(elapsedUs * centsPerDay / workDurationUs)` 反推「整分钱翻转点」，因此对任意日薪（不止整除日薪）都能保证「计时器一跳，显示就跟着跳」，不会出现浮点跳变不齐。详见 `extension.js` 内注释。

## 文件说明

| 文件 | 说明 |
|---|---|
| `extension.js` | 核心逻辑（排班、计时、金额计算、UI） |
| `stylesheet.css` | 顶栏标签样式（等宽固定宽度，防每秒 `set_text` 引起的按钮宽度抖动） |
| `metadata.json` | 扩展元数据 |
| `dev.sh` | 嵌套 Shell 开发启动器 |
| `eslint.config.mjs` | ESLint 配置（自包含，零外部依赖） |
| `AGENTS.md` | 给 AI 协作者的上下文（开发约定、已知坑） |
