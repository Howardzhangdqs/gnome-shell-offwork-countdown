# AGENTS.md

GNOME Shell 扩展「下班倒计时」（`offwork-countdown@example.com`）。
单文件扩展，核心逻辑全部在 `extension.js`。

## 预览 / 调试：必须用 `dev.sh`

本仓库已提供 `dev.sh`，用于在**独立的嵌套 GNOME Shell 窗口**里加载本扩展。
**不要**尝试在主会话上热重载——本机是 Wayland，`Alt+F2 → r` 被禁用，`gnome-shell --replace`
会崩掉整个桌面。所有视觉验证都走 `dev.sh`。

### 前置依赖

- GNOME ≥ 49 走 `--devkit`，需要 `mutter-dev-bin`（本机已装）
- GNOME ≤ 48 走 `--nested`
- `dev.sh` 会自动按 `gnome-shell --version` 选择分支，未装依赖时会明确报错退出

### 标准流程

```bash
# 1. 启动嵌套 Shell（必须用 setsid + 重定向，否则会阻塞调用方 shell）
setsid nohup ./dev.sh > /tmp/devshell.log 2>&1 < /dev/null &
sleep 5  # 等窗口起来

# 2. 在弹出的嵌套窗口里（开一个终端）启用扩展
gnome-extensions enable offwork-countdown@example.com

# 3. 改完代码后重载：关掉嵌套窗口，再跑一次步骤 1
pkill -f "gnome-shell --devkit"   # 关掉旧窗口（见下方"杀进程注意事项"）

# 4. 看运行时日志（另开终端）
journalctl -f -o cat /usr/bin/gnome-shell
# 或看启动日志
tail -f /tmp/devshell.log
```

### 杀进程注意事项（重要）

直接 `pkill -f "gnome-shell --devkit"` **会让当前 shell 命令阻塞到超时**——
`dbus-run-session` 的退出流程会拖住管道。正确做法：

```bash
# 推荐：setsid 启动 + 显式 disown，杀的时候分两步
pkill -f "gnome-shell --devkit"
pkill -f "dbus-run-session -- gnome-shell"
sleep 2
pgrep -fa "gnome-shell --devkit" || echo "已干净退出"
```

如果杀进程的命令本身阻塞，把 `bash` 工具的 `timeout` 设小（如 10000ms），
不要等它自然超时。
