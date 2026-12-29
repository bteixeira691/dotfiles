# Dotfiles

Cross-platform dev environment for **Linux (Arch/Fedora/Debian)**, **macOS**, and **WSL2**.
Managed by [chezmoi](https://chezmoi.io) with [age](https://age-encryption.org) for secrets.

---

## Quickstart (new machine)

Three commands from a blank machine to a fully configured environment:

```bash
# 1. Clone the repo
git clone https://github.com/bteixeira691/dotfiles.git ~/dotfiles

# 2. Run bootstrap — detects OS, installs packages + configs
bash ~/dotfiles/scripts/bootstrap.sh

# 3. Restart your shell
exec zsh
```

That's it. The bootstrap script handles everything:
- Detects your OS (Arch/Fedora/Debian/macOS/WSL/Windows)
- Installs **chezmoi** + **age** if missing
- Installs all 50+ CLI tools via the OS-specific package manager, plus **Herdr** TUI (`install_herdr` in `scripts/lib.sh`)
- Configures `chezmoi` `sourceDir` and runs `chezmoi apply` to install all configs (backs up conflicting files)
- Runs `mise install` for global tools (`oh-my-pi` → `omp`, OpenCode, Codex, dolt, dotnet, go, node)
- Installs the **Herdr app** (Projects panel + `herdr` layout), seeds the layout, and installs Herdr integrations for OMP and OpenCode
- Installs the **OMP ECC plugin** (`ecc-universal`: skills, commands, lifecycle hooks, engineering rules)
- Sets up **Git-backed OMP sync** (sessions, blobs, and Sharpshooter memory in a private repo) and enables Sharpshooter memory
- Enables **Atuin Threads** for OMP session capture/search/resume, imports existing OMP sessions, and registers Atuin's local MCP server
- Sets up zsh plugins, git stubs, OpenCode scaffolds, and scaffolders
- Installs gas town (`gt`, `bd`, `bv`) via `go install`

> **After bootstrap:** existing OMP sessions started before the ECC install need
> `/reload` (or a restart) to pick up ECC. Run `/ecc-doctor` inside OMP to verify
> the plugin, and `herdr-app` then `ctrl+shift+l` to select the `herdr` layout if
> it is not active.

**After bootstrap, open nvim once** to let LazyVim install plugins:
```bash
nvim
```

**Then set your git identity:**
```bash
nvim ~/.gitconfig.local      # add your name and email
nvim ~/.gitconfig.work        # work identity (if applicable)
nvim ~/.gitconfig.personal    # personal identity (if applicable)
```

---

## What's included

### Reference
- **[Keymaps & shortcuts](docs/keymaps.md)** — Neovim, Herdr, Ghostty, tmux, PowerShell, zsh.

### Editor
- **Neovim** with **LazyVim** distribution, Tokyo Night theme
- **LSPs:** pyright, lua_ls, rust_analyzer, csharp_ls, sqls
- **Tools:** conform, nvim-lint, nvim-dap, neotest, gitsigns

### Shell (zsh)
- **zsh-vi-mode** with vim cursor shapes
- **Starship** prompt (Oh My Posh on Windows)
- **Atuin** for encrypted, searchable shell history (replaces Ctrl+R) and **Atuin Threads** for searching/resuming agent sessions across machines and harnesses
- **fzf-tab** for fzf-powered tab completion
- **direnv** for per-directory environments
- **fzf, zoxide, autosuggestions, syntax-highlighting**
- **Long-command notifications** (`notify.zsh`): desktop notification with duration + exit code after ≥10 s when no terminal/Herdr window is focused (`CMD_NOTIFY_THRESHOLD` to override)
- `herdr` CLI completions + `h` alias; zoxide registers the shell's start directory

### Terminal & multiplexer
- **Ghostty** with cross-platform keybinds, Tokyo Night palette, 98% opacity, and a global quick terminal on `` Super+` ``
- **Herdr** TUI with `Ctrl+b` prefix, Neovim-aware pane nav, `prefix+f` zoxide jump, lazygit/lazydocker panes, and `herdr-nvim` sidebar/picker
- **Herdr app** Projects panel (`dot_config/herdr-app/`): project list from `~/projects`, per-project OMP/OpenCode session memory, handoff via `.herdr/handoff.md`, catch-up prompt, remove-from-list (disk untouched)
- **tmux** with `Ctrl+Space` prefix (`Ctrl+b` secondary), vim-style copy mode

### Modern CLI tools (50+)
| Category | Tools |
|---|---|
| Core | fzf, ripgrep, fd, bat, eza, lsd, zoxide, btop, yazi, dust, glow |
| Git | lazygit, gitui, delta, git-absorb, gitleaks |
| Shell | starship, atuin, direnv, uv, mise |
| Languages | node, python, go, rust, dotnet, bun |
| Docker | lazydocker, dive, ctop, bandwhich |
| Extras | hyperfine, watchexec, mprocs, xh, miller, sd, trash-cli, axel |

See [`packages/manifest.yaml`](packages/manifest.yaml) for the full list with OS-specific package names.

### AI agent & gas town
- **OMP (oh-my-pi)** — terminal agent installed via mise (`oh-my-pi`, exposed as `omp`), configured in `private_dot_omp/private_agent/config.yml`; sessions/blobs and Sharpshooter memory are Git-backed by post-install
- **ECC** (`ecc-universal`) — OMP plugin installed by post-install: 329 skills, 99 prompt commands (`/ecc-doctor`, `ecc-guide`, ...), engineering rules injected every turn (`<ecc-engineering-rules>`), session hooks, and Herdr OMP integration
- **Atuin Threads** — captures OMP sessions into Atuin's encrypted store, imports existing sessions, exposes `atuin threads search/show/list`, `atuin resume`, and the local `atuin mcp` server registered in `~/.omp/agent/mcp.json`
- **OpenCode** — configured via `dot_config/opencode/`; Herdr integration installed by post-install
- **Herdr app** — Projects mod + layout in `dot_config/herdr-app/`; pick projects, switch OMP ↔ OpenCode (writes `.herdr/handoff.md`), catch up, and resume sessions
- **Gas town** — multi-agent orchestrator (`gt`, `bd`, `bv`)

---

### OMP sessions & memory across PCs

Bootstrap creates/clones the private `omp-sessions` Git repo at `~/git/omp-sessions`
and links OMP's state into it:

- `~/.omp/agent/sessions` → `~/git/omp-sessions/sessions/`
- `~/.omp/agent/blobs` → `~/git/omp-sessions/blobs/`
- `~/.local/state/omp/memories` → `~/git/omp-sessions/memories/` (Sharpshooter decision files)

The remote defaults to `git@github.com:<dotfiles-owner>/omp-sessions.git` (or HTTPS
if dotfiles was cloned over HTTPS, with automatic SSH/HTTPS fallback). If `gh` is
authenticated and the repo does not exist, bootstrap creates it as a **private**
repo. On a fresh PC, authenticate `gh auth login` (or have SSH access to GitHub)
before bootstrap so the private repo can clone; otherwise setup creates a local-only
repo and can be re-run after authentication. Override with `OMP_SYNC_REMOTE=...`,
`OMP_SYNC_DIR=...`, or `OMP_SYNC_REPO_NAME=...`; disable auto-creation with
`OMP_SYNC_CREATE=0`.

Sync is automatic when `omp` starts and stops. `~/.local/bin/omp` is a wrapper ahead
of the mise shim that runs a safe fast-forward pull before starting the real OMP,
and a commit + push after OMP exits. Concurrent OMP sessions are tracked; the push
is deferred until the last session exits so active session files are never committed
mid-write. Control subcommands (`omp config`, `omp plugin`, etc.), internal OMP
workers, and nested shells spawned by OMP bypass the wrapper.

```bash
omp-sync status   # repo/link/active sessions + recent sync log
omp-sync pull     # manual safe fast-forward pull
omp-sync push     # manual commit + integrate remote + push
omp-sync sync     # manual pull, then commit + push
```

Automatic sync skips safely when a pull would overwrite local changes or when local
and remote history diverged; check `omp-sync status` or `git -C ~/git/omp-sessions`
and run `omp-sync sync` manually to resolve. Do not resume the same session on two
PCs at once. The sync repo contains session transcripts and command output — keep it
private.

**Atuin Threads** runs alongside the raw Git backup:

- Post-install enables `[threads]` capture and the Atuin daemon, imports OMP
  sessions, and registers `atuin mcp` for OMP.
- `atuin threads search <query>` / `ats <query>` searches captured prompts and
  tool calls; `atuin resume` / `ar` picks a session and resumes, forks, or continues
  it in another supported agent; `atuin threads list` / `atl` lists recent threads.
- Threads stay local until you sign in (`atuin login` or `atuin register`) and run
  `atuin sync`; Atuin sync is end-to-end encrypted and shares threads plus shell
  history across PCs.
- The Git repo remains the exact raw backup of OMP JSONL sessions, blobs, and
  Sharpshooter memory. Atuin Threads is the indexed search/resume/MCP layer.

---

## Daily workflow

```bash
# ZDOTDIR is ~/.config/zsh, so the interactive config is not ~/.zshrc
chezmoi edit ~/.config/zsh/.zshrc
chezmoi diff           # see what would change
chezmoi apply          # apply source → destination
chezmoi re-add ~/.config/zsh/.zshrc   # pull an edited live file into source
git -C ~/dotfiles status
git -C ~/dotfiles add -A && git -C ~/dotfiles commit -m "update config"
git -C ~/dotfiles push

# Verify everything is set up correctly
~/dotfiles/scripts/verify.sh

# Add a new tool
# 1. Install it: add to packages/manifest.yaml + OS install script
# 2. Add config: dot_config/<toolname>/ (chezmoi apply)
# 3. Add alias:  dot_config/zsh/aliases.zsh
# 4. Track it:  chezmoi add ~/.config/<toolname>/<config>
```

---

## Step-by-step guide (full detail)

### Prerequisites

Your machine needs **git** and **curl**. That's it — bootstrap installs everything else.

| OS | git comes with |
|---|---|
| Arch | `sudo pacman -S git curl` |
| Fedora | `sudo dnf install git curl` |
| Debian/Ubuntu | `sudo apt-get install git curl` |
| macOS | Xcode Command Line Tools (`xcode-select --install`) |
| WSL | `sudo apt-get install git curl` |
| Windows (native) | winget or Git for Windows |

### Bootstrap walkthrough

When you run `bootstrap.sh`, here's exactly what happens:

| Step | Action |
|---|---|
| 1 | Detects OS (arch/fedora/debian/macos/wsl/windows) |
| 2 | Installs **chezmoi** (if missing) |
| 3 | Installs **age** for encryption (if missing) |
| 4 | Installs all packages via OS-specific installer (pacman/dnf/apt/brew/winget) + **Herdr** TUI (`install_herdr`) + `mise` |
| 5 | Runs `go install` for gas town (`gt`, `bd`, `bv`) |
| 6 | Initializes git in the dotfiles checkout if needed |
| 7 | Writes `sourceDir` to `~/.config/chezmoi/chezmoi.toml` and runs `chezmoi apply --force` |
| 8 | Runs post-install: `mise install` (OMP/OpenCode), Herdr TUI fallback, Herdr app install + `herdr` layout seed, Herdr integrations (`omp`, `opencode`), OMP ECC plugin, Git-backed OMP sync (sessions/blobs/Sharpshooter memory), Atuin Threads + OMP MCP, OpenCode scaffold/skills, git stubs, zsh plugin fallbacks, scaffolders |

### After bootstrap

```bash
# 1. Let LazyVim install plugins (first nvim launch)
nvim

# 2. Edit git identity (these files are NOT in dotfiles — machine-specific)
nano ~/.gitconfig.local       # name + email
nano ~/.gitconfig.work        # work identity
nano ~/.gitconfig.personal    # personal identity

# 3. (Optional) Atuin cloud sync (also syncs Atuin Threads + shell history)
atuin register -u <username> -e <email>
atuin sync
# Atuin Threads are already enabled locally; inspect with:
atuin threads list        # or: atl
atuin resume              # or: ar
atuin threads search "..."

# 4. (Optional) Initialize gas town
gt town new

# 5. (Optional) Trust mise in projects
cd ~/work/myproject && mise trust && mise install

# 6. Verify agent stack (interactive OMP session)
omp                      # then run /ecc-doctor and /ecc-guide
herdr-app status         # with app open: layout "herdr", errors []; ctrl+shift+l cycles layouts
herdr integration status # omp/opencode should be "current"
```

---

## Managing dotfiles (chezmoi workflow)

```bash
# See what's managed
chezmoi managed

# See pending changes
chezmoi diff

# Pull an edited file back into the source repo (zsh lives under ZDOTDIR)
chezmoi re-add ~/.config/zsh/.zshrc

# Edit a managed file (opens in $EDITOR with chezmoi path)
chezmoi edit ~/.config/zsh/.zshrc

# See the source path of a managed file
chezmoi source-path ~/.config/zsh/.zshrc

# Commit and push
git -C ~/dotfiles add -A
git -C ~/dotfiles commit -m "update zsh config"
git -C ~/dotfiles push
```

### Adding a new tool to the dotfiles

1. **Install the tool** — add it to `packages/manifest.yaml` and the relevant `install-*.sh` scripts
2. **Add config file** — create `dot_config/<toolname>/<config>` (chezmoi maps this to `~/.config/<toolname>/<config>`)
3. **Add shell integration** — add aliases to `dot_config/zsh/aliases.zsh`
4. **Apply and verify** — `chezmoi apply`, then `scripts/verify.sh`
5. **Commit and push**

---

## Per-OS behavior

| Area | Linux | macOS | WSL | Windows native |
|---|---|---|---|---|
| Package manager | pacman/dnf/apt | Homebrew | apt | winget |
| Prompt | Starship | Starship | Starship | Oh My Posh |
| Fonts | JetBrains Mono Nerd | JetBrains Mono Nerd | JetBrains Mono Nerd | JetBrains Mono Nerd |
| Tmux clipboard | xclip | pbcopy | clip.exe | clip.exe |
| Ghostty | async-backend = epoll | macos-titlebar-style | async-backend | N/A |
| Terminal | Ghostty/Kitty | Ghostty/Kitty | Windows Terminal | Ghostty |
| Herdr app + OMP/ECC | yes | yes | yes (WSL) | Herdr TUI only |
| Gas town | go install | go install | go install (in WSL) | Not supported |

---

## Structure

```
dotfiles/
├── README.md                       ← this file
├── .chezmoiroot                    ← repo root marker
├── .chezmoiignore.tmpl             ← files chezmoi skips (docs, scripts, packages)
├── dot_gitconfig.tmpl              ← ~/.gitconfig (template)
├── dot_zshenv                      ← ~/.zshenv
├── private_dot_omp/private_agent/config.yml  ← OMP (oh-my-pi) config (private)
├── dot_config/                     ← ~/.config/ (chezmoi maps dot_ → .)
│   ├── nvim/                       ← LazyVim config
│   ├── zsh/                        ← aliases, exports, vi-mode, tools, notify, prompt, fzf-tab, .zshrc
│   ├── herdr/config.toml.tmpl      ← Herdr TUI workspaces/tabs/panes, zoxide jump, nvim nav
│   ├── herdr-app/                  ← Herdr app Projects mod + herdr layout + AGENTS.local.md
│   ├── mise/config.toml            ← global mise tools (oh-my-pi/omp, opencode, codex, dolt, dotnet, go, node)
│   ├── ghostty/config              ← Ghostty (Tokyo Night, quick terminal, CSI-u keybinds)
│   ├── starship.toml
│   ├── opencode/                   ← OpenCode agents/skills/commands/themes
│   └── ... (atuin, yazi, btop, lazygit, tmux, uv, ripgrep, etc.)
├── dot_local/bin/                  ← ~/.local/bin/ helpers (omp wrapper + omp-sync, herdr-zoxide, herdr-nvim-nav, herdr-move-workspace)
├── packages/
│   ├── manifest.yaml               ← single tool manifest (all tools, per OS)
│   ├── arch.txt                    ← Arch package list (reference)
│   └── fedora.txt                  ← Fedora package list (reference)
├── Brewfile                        ← macOS packages
├── scripts/
│   ├── bootstrap.sh                ← main entry point (clone → apply → post-install)
│   ├── lib.sh                      ← shared functions (detect OS, install Herdr, gas town, etc.)
│   ├── install-{arch,fedora,debian,mac}.sh   ← OS-specific installers
│   ├── install-windows.ps1         ← Windows (native) installer
│   ├── omp-sync-setup.sh           ← Git-backed OMP sessions/blobs/Sharpshooter memory
│   ├── post-install.sh             ← mise tools, Herdr app/integrations, OMP ECC, OMP sync, OpenCode, git stubs
│   └── verify.sh                   ← environment verification
├── templates/                      ← copy-once project templates
├── docs/                           ← documentation (keymaps, secrets, opencode, etc.)
└── justfile                        ← task runner template
```

---

## Reference

### Zsh load order (matters!)

```dot_zshrc (zshrc):
1.  Omarchy env bootstrap         (/usr/share/omarchy/default/bash/env-bootstrap, if present)
2.  options                       (EXTENDED_GLOB before compinit)
3.  compinit                      (daily cache at $ZDOTDIR/.zcompdump)
4.  User config files             (aliases, exports, vi-mode, tools, notify, prompt)
    └─ tools.zsh: mise, fzf-git, autosuggestions, syntax-highlighting last
5.  fzf-tab                       (styles + plugin, after compinit)
6.  fzf keybindings
7.  direnv hook
8.  zoxide init                   (also registers the shell's start dir)
9.  herdr completion
10. Atuin init                    (replaces Ctrl+R)
11. Local overrides               (~/.zshrc.local if present)
```

### Gas town quick reference

```sh
gt status                          # dashboard
gt convoy create "Feature X" gt-abc gt-def
gt sling <bead-id> <rig>           # assign work to a polecat
gt prime                           # re-inject context after compaction
bd ready                           # unblocked work
bd create --title="..." --type=task --priority=2
bd sync                            # git sync at session end
```

See `docs/gas-town-integration.md` for the full picture.

### Secrets

Private files live in `private_*` and are encrypted with age:

```bash
chezmoi age encrypt --output ~/dotfiles/private_dot_secrets/foo.txt.age
```

The age key is stored at `~/.config/chezmoi/key.txt`. **Back this up.**
See `docs/SECRETS.md`.

### Validation

```bash
~/dotfiles/scripts/verify.sh       # checks tools, configs, Herdr/OMP/ECC, chezmoi state
```

---

## License

MIT.
