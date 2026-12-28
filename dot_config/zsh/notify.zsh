# ===== Long-command notification =====
# Desktop notification when an interactive command runs for at least
# CMD_NOTIFY_THRESHOLD seconds (default 10) while a terminal isn't focused.

typeset -g _cmd_notify_start=0
typeset -g _cmd_notify_cmd=""

_cmd_notify_preexec() {
  _cmd_notify_start=$EPOCHREALTIME
  _cmd_notify_cmd=$1
}

_cmd_notify_terminal_focused() {
  command -v hyprctl >/dev/null 2>&1 || return 1
  local cls
  cls=$(hyprctl -j activewindow 2>/dev/null | jq -r '.class // empty' 2>/dev/null)
  case ${cls:l} in
    *ghostty*|*kitty*|*alacritty*|*foot*|*herdr*) return 0 ;;
  esac
  return 1
}

_cmd_notify_precmd() {
  local exit_status=$?
  [[ -n $_cmd_notify_start && $_cmd_notify_start != 0 ]] || return
  local elapsed=$(( EPOCHREALTIME - _cmd_notify_start ))
  local cmd=$_cmd_notify_cmd
  _cmd_notify_start=0
  _cmd_notify_cmd=""

  local threshold=${CMD_NOTIFY_THRESHOLD:-10}
  (( elapsed < threshold )) && return
  command -v notify-send >/dev/null 2>&1 || return
  _cmd_notify_terminal_focused && return

  local secs=${elapsed%.*}
  local cmd_short=${cmd//$'\n'/ }
  (( ${#cmd_short} > 80 )) && cmd_short="${cmd_short[1,77]}..."
  local urgency=normal
  (( exit_status != 0 )) && urgency=critical

  notify-send --app-name=zsh --urgency="$urgency" \
    --hint=int:transient:1 \
    "Command finished in ${secs}s (exit ${exit_status})" \
    "${cmd_short}" >/dev/null 2>&1 &
}

preexec_functions+=(_cmd_notify_preexec)
precmd_functions+=(_cmd_notify_precmd)
