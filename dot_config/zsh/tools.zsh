# ===== Tool integrations =====
# Load order matters. Heavy/early stuff first.

# --- mise: auto-use project-local versions ----------------------------------
if command -v mise >/dev/null; then
  eval "$(mise activate zsh)"
fi

# --- fzf-git: show git objects in fzf ----------------------------------------
# https://github.com/junegunn/fzf-git
if command -v fzf >/dev/null && [[ -f $HOME/.fzf-git/fzf-git.sh ]]; then
  source $HOME/.fzf-git/fzf-git.sh
fi

# --- zsh-autosuggestions ----------------------------------------------------
# (Fish-like autosuggestions from history)
for plugin in \
  /usr/share/zsh/plugins/zsh-autosuggestions/zsh-autosuggestions.zsh \
  /opt/homebrew/share/zsh-autosuggestions/zsh-autosuggestions.zsh \
  /usr/local/share/zsh-autosuggestions/zsh-autosuggestions.zsh \
  $HOME/.zsh/plugins/zsh-autosuggestions/zsh-autosuggestions.zsh
do
  [[ -f $plugin ]] && source $plugin && break
done

# zsh-syntax-highlighting is sourced at the end of .zshrc so it stays last
# after fzf-tab, fzf bindings, and atuin.
