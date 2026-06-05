#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const TUI_PATH = join(homedir(), ".config", "opencode", "tui.json")
const PLUGIN_NAME = "@kuso_zz/opencode-token-dashboard"

let cfg
if (existsSync(TUI_PATH)) {
  cfg = JSON.parse(readFileSync(TUI_PATH, "utf-8"))
} else {
  cfg = {}
}

cfg.$schema = cfg.$schema ?? "https://opencode.ai/tui.json"
cfg.plugin = cfg.plugin ?? []

const exists = cfg.plugin.some((p) => {
  if (typeof p === "string") return p === PLUGIN_NAME
  if (Array.isArray(p)) return p[0] === PLUGIN_NAME
  return false
})

if (exists) {
  console.log("  " + PLUGIN_NAME + " 已在 tui.json 中")
} else {
  cfg.plugin.push(PLUGIN_NAME)
  const dir = join(homedir(), ".config", "opencode")
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(TUI_PATH, JSON.stringify(cfg, null, 2) + "\n")
  console.log("  " + PLUGIN_NAME + " 已写入 ~/.config/opencode/tui.json")
}
