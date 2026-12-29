# This machine's Herdr setup

- Active layout: `herdr` (`layouts/herdr.json`), a clone of `main` with a **Projects**
  section at the top of the sidebar (`mods/projects/`). Switch back with `ctrl-shift-l`.
- **Projects panel** (`mods/projects/main.js`):
  - Lists project folders from `~/projects` (plus any folder added from the panel;
    hidden list and per-project state live in the mod's `localStorage` under
    `projects.v1`).
  - Only **OMP** and **OpenCode** are offered as agents, OMP first and default.
    Resume commands: `omp --continue`, `opencode --continue`.
  - Click a project: focuses the live agent in its space, or starts/resumes one
    in the project folder (space name = project folder name).
  - Right-click a project: **Switch to OMP / Switch to OpenCode** writes
    `.herdr/handoff.md` in the project (git status, recent commits, last screen
    excerpt of the outgoing agent) and starts the incoming agent with the
    takeover prompt; **Catch up** sends the repo-status prompt to the live agent
    or relaunches one; **Remove from list** only forgets it from the panel.
  - `+` in the Projects heading picks another folder to add.
  - Palette commands: "Add project folder" (`projects.add`), "Refresh projects"
    (`projects.refresh`).
- Shipped mods/layouts are untouched; `herdr-app check ~/.config/herdr-app/mods/projects`
  passes and `herdr-app status` has no errors.
- Terminal clipboard: `keys.json` is tracked (`dot_config/herdr-app/keys.json`).
  Mouse selection copies automatically (`copy_on_select = true`). `Ctrl+Shift+C ||
  Ctrl+Insert` copy; `Ctrl+Shift+V || Shift+Insert || Ctrl+V` paste text;
  `Ctrl+Alt+V` pastes clipboard images. `Ctrl+C` remains SIGINT.
