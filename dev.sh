#!/usr/bin/env bash
#
# GNOME Shell 扩展开发调试启动器
# ------------------------------------------------------------
# 在独立窗口里启动一个「嵌套 GNOME Shell」，改完代码后关掉该窗口
# 重新运行本脚本即可加载新版本 —— 无需注销主会话（Wayland 友好）。
#
# 用法：./dev.sh
#   首次运行前先装 devkit 依赖（一次性）：
#     sudo apt install mutter-dev-bin
# ------------------------------------------------------------

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['uuid'])" "$HERE/metadata.json" 2>/dev/null || echo '<your-uuid>')"

# 1. 检测 GNOME 主版本，决定用 --devkit（49+）还是 --nested（48 及以下）
GNOME_MAJOR="$(gnome-shell --version 2>/dev/null | awk '{print $3}' | cut -d. -f1)"
GNOME_MAJOR="${GNOME_MAJOR:-0}"

if [ "$GNOME_MAJOR" -ge 49 ]; then
    FLAGS=(--devkit)
    # devkit 需要单独的包，未装则给出明确提示后退出
    if ! dpkg -s mutter-dev-bin >/dev/null 2>&1; then
        echo "⚠️  GNOME ${GNOME_MAJOR} 需要 --devkit，但未安装 mutter-dev-bin。" >&2
        echo "   请先执行：  sudo apt install mutter-dev-bin" >&2
        exit 1
    fi
else
    FLAGS=(--nested)
fi

# 2. 调试环境：让 JS 警告 / 错误附带 JS 调用栈
export SHELL_DEBUG="${SHELL_DEBUG:-backtrace-warnings}"
# 如需 GLib / mutter 的详细日志，取消下一行注释：
# export G_MESSAGES_DEBUG=all

echo "▶ 启动嵌套 GNOME Shell  (GNOME ${GNOME_MAJOR}, ${FLAGS[*]}, SHELL_DEBUG=$SHELL_DEBUG)"
echo
echo "   窗口弹出后，在里面执行（启用本扩展）："
echo "       gnome-extensions enable ${UUID}"
echo
echo "   改完代码：关掉嵌套窗口，重新运行 ./dev.sh 即可重载。"
echo "   看日志（另开终端）："
echo "       journalctl -f -o cat /usr/bin/gnome-shell"
echo

# 3. 启动：独立 D-Bus 会话，避免污染主会话
exec dbus-run-session -- gnome-shell "${FLAGS[@]}" --wayland
