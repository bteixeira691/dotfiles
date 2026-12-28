# ===== zsh-syntax-highlighting =====
# Valid commands (PATH, aliases, builtins, functions) render green; unknown
# commands render red so typos are visible before pressing Enter.
# Source this LAST in .zshrc, after every plugin that binds ZLE widgets.

for plugin in \
  /usr/share/zsh/plugins/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh \
  /opt/homebrew/share/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh \
  /usr/local/share/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh \
  $HOME/.zsh/plugins/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh
do
  [[ -f $plugin ]] && source $plugin && break
done

# Explicit command-validity colors (also the plugin defaults).
if (( $+ZSH_HIGHLIGHT_STYLES )); then
  ZSH_HIGHLIGHT_STYLES[arg0]='fg=green,bold'
  ZSH_HIGHLIGHT_STYLES[unknown-token]='fg=red,bold'
fi
