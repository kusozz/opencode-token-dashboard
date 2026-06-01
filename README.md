# opencode-token-dashboard

OpenCode TUI 侧边栏 Token 用量看板。

## 安装

```bash
# 一行命令
npx opencode-token-dashboard
```

或手动配置 `~/.config/opencode/tui.json`：

```json
{
  "plugin": ["opencode-token-dashboard"]
}
```

重启 OpenCode 生效。

## 用法

侧边栏显示当前会话 token 用量 + 今日/7天/30天汇总。

通过命令面板切换时间范围：
- `今日` — 今天数据
- `7天` — 最近 7 天
- `30天` — 最近 30 天

## License

MIT
