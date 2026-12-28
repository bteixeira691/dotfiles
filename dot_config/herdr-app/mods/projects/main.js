import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import * as fs from "fs/promises";
import {
  agents, checking, closeOverlay, exec, hc, home, knownAgents, layout, nextCommand, notify,
  openOverlay, pickFolder, props, run, setShared, shared, spaces, theme, window,
} from "herdr";

// Projects panel for the Herdr sidebar, modelled on the setup in
// NO SIGNAL's "How I Build Huge Apps With AI Agents" video:
// - lists project folders (default ~/projects, plus folders added with +)
// - each project is tied to its folder and remembers its last agent and session
// - click: open / resume the project (focus a live agent, or relaunch + resume)
// - right-click: switch agent (writes .herdr/handoff.md, new agent reads it),
//   catch up (asks the live agent to check the repo), remove from list (memory only)

const LS = "projects.v1";
const ROOT_NAME = "projects";
const HANDOFF_FILE = ".herdr/handoff.md";
const STATUS_RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

const HANDOFF_TASK = (from) =>
  `You're now taking over the project from another coding agent${from ? ` (${from})` : ""}. ` +
  "First read .herdr/handoff.md, then check git status and recent commits. " +
  "Pick up where the previous agent left off and continue; don't redo completed work.";

const CATCHUP_TASK =
  "Catch up on this project: check git status, the diff, and recent commits, then tell me " +
  "where things stand and what needs doing next. Flag any problems.";

const CONTINUE_TASK =
  "Continue this project from where we left off: check git status and recent commits, " +
  "then pick up the next piece of work.";

const norm = (p) => String(p ?? "").replace(/\/+$/, "");
const base = (p) => norm(p).split("/").filter(Boolean).pop() || norm(p) || "project";
const projectsRoot = () => `${home()}/${ROOT_NAME}`;
const shellQuote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(LS) ?? "{}");
    return {
      projects: s.projects && typeof s.projects === "object" ? s.projects : {},
      hidden: Array.isArray(s.hidden) ? s.hidden : [],
      extra: Array.isArray(s.extra) ? s.extra : [],
    };
  } catch {
    return { projects: {}, hidden: [], extra: [] };
  }
}

function saveState(s) {
  localStorage.setItem(LS, JSON.stringify(s));
}

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function narrowSidebar() {
  const sidebar = findNode(layout(), "sidebar");
  const px = sidebar?.size?.px;
  return typeof px === "number" && px < 160;
}

function spaceFor(path) {
  const p = norm(path);
  return spaces().find((s) => norm(s.folder) === p) ?? null;
}

function liveAgentsIn(spaceId) {
  return agents()
    .filter((a) => a.space === spaceId)
    .sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0));
}

function projectStatus(space) {
  if (!space) return null;
  const list = liveAgentsIn(space.id);
  if (!list.length) return null;
  return list.reduce(
    (worst, a) => ((STATUS_RANK[a.status] ?? 0) > (STATUS_RANK[worst] ?? 0) ? a.status : worst),
    list[0].status,
  );
}

function statusColor(t, status) {
  return { blocked: t.blocked, done: t.done, working: t.working, idle: t.idle }[status] ?? t.dim;
}

// How to continue the last conversation for each agent where the CLI supports it.
function resumeArgv(agent) {
  const key = (agent.key ?? "").toLowerCase();
  const name = (agent.name ?? "").toLowerCase();
  const run = agent.run ?? [];
  if (!run.length) return null;
  if (key === "claude" || name.includes("claude")) return [...run, "--continue"];
  if (key === "codex" || name.includes("codex")) return [...run, "resume", "--last"];
  if (key === "opencode" || name.includes("opencode")) return [...run, "--continue"];
  if (key === "omp" || name.includes("omp") || name.includes("oh-my-pi")) return [...run, "--continue"];
  if (key === "pi" || name === "pi") return [...run, "--continue"];
  return null;
}

function installedAgents(list) {
  const installed = list.filter((a) => a.installed !== false);
  return installed.length ? installed : list;
}

// Only OMP and OpenCode are offered here, OMP first.
function isOmp(agent) {
  const key = (agent.key ?? "").toLowerCase();
  const name = (agent.name ?? "").toLowerCase();
  return key === "omp" || name === "omp" || name.includes("oh-my-pi") || name.includes("oh my pi");
}

function isOpencode(agent) {
  const key = (agent.key ?? "").toLowerCase();
  const name = (agent.name ?? "").toLowerCase();
  return key === "opencode" || name.includes("opencode");
}

function agentChoices(list) {
  const installed = installedAgents(list);
  const allowed = installed.filter((a) => isOmp(a) || isOpencode(a));
  return [...allowed].sort((a, b) => (isOmp(a) ? 0 : 1) - (isOmp(b) ? 0 : 1));
}

function agentByKey(list, key) {
  return list.find((a) => a.key === key) ?? null;
}

function agentIcon(agent, size, t) {
  if (!agent?.icon) return svg("mods/workspace-chrome/terminal.svg").size(size).flex_none().text_color(t.muted);
  return agent.tint
    ? svg(agent.icon).size(size).flex_none().text_color(agent.color ?? t.foreground)
    : image(agent.icon).size(size).flex_none();
}

function sidebarIcon(name, size) {
  return svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();
}

function clip(text, max) {
  const s = String(text ?? "").trim();
  return s.length > max ? s.slice(-max) : s;
}

export default class Projects extends View {
  init(_props, cx) {
    this.options = props() ?? {};
    this.agents = shared("projects.agents") ?? [];
    this.projects = [];

    if (this.options.menu === "project") {
      this.at = 0;
      this.focus = cx.focus_handle();
      this.focus.focus();
      if (!checking()) this.loadAgents(cx);
      return;
    }

    this.scroll = ScrollHandle.new();
    if (checking()) return;
    this.loadAgents(cx);
    this.scan(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "add") this.runAction(cx, () => this.addFolder());
        else if (c === "refresh") this.runAction(cx, () => this.scan(cx));
      }
    });
    cx.timer.every(8000, (cx) => {
      if (window()?.visible === false) return;
      this.scan(cx);
    });
  }

  touch() {
    setShared("projects.version", Date.now());
  }

  async loadAgents(cx) {
    try {
      this.agents = await knownAgents();
      setShared("projects.agents", this.agents);
      cx.notify();
    } catch {
      // keep the cached list
    }
  }

  async scan(cx) {
    const root = projectsRoot();
    let dirs = [];
    try {
      const entries = await fs.readdir(root, { withFileTypes: true });
      dirs = entries
        .filter((e) => e.isDirectory() && !e.name.startsWith("."))
        .map((e) => ({ name: e.name, path: `${root}/${e.name}` }));
    } catch {
      dirs = [];
    }
    const st = loadState();
    for (const raw of st.extra ?? []) {
      const path = norm(raw);
      if (path && !dirs.some((d) => d.path === path)) dirs.push({ name: base(path), path });
    }
    const hidden = new Set((st.hidden ?? []).map(norm));
    this.projects = dirs
      .filter((d) => !hidden.has(d.path))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    cx.notify();
  }

  runAction(cx, fn) {
    Promise.resolve()
      .then(fn)
      .catch((e) => notify({ title: "Projects", body: String(e?.message ?? e), level: "error" }))
      .finally(() => {
        this.touch();
        try { cx?.notify?.(); } catch {}
      });
  }

  // --- actions -------------------------------------------------------------

  // Launch an agent in the project's space, or create the space.
  launch(project, agent, mode, from = null) {
    const st = loadState();
    const rec = st.projects[project.path] ?? { agents: {} };
    const prev = rec.agents?.[agent.key];
    const runArgv = [...(agent.run ?? [])];
    if (!runArgv.length) throw new Error(`${agent.name} has no launch command`);
    let argv = runArgv;
    if (mode !== "fresh" && prev?.launched) {
      const resumed = resumeArgv(agent);
      if (resumed) argv = resumed;
    }
    let task;
    if (mode === "handoff") task = HANDOFF_TASK(from);
    else if (mode === "catchup") task = CATCHUP_TASK;
    else if (mode === "continue") task = CONTINUE_TASK;

    rec.agents = { ...(rec.agents ?? {}) };
    rec.agents[agent.key] = {
      ...(prev ?? {}),
      run: runArgv,
      name: agent.name,
      launched: true,
      lastUsed: Date.now(),
    };
    rec.lastAgent = agent.key;
    rec.lastUsed = Date.now();
    st.projects[project.path] = rec;
    saveState(st);

    const space = spaceFor(project.path);
    if (space) {
      run("space.select", { id: space.id });
      run("tab.new", { space: space.id, folder: project.path, argv, task, focus: true });
    } else {
      run("space.new", { name: project.name, folder: project.path, argv, task, focus: true });
    }
  }

  async openProject(project) {
    const st = loadState();
    const rec = st.projects[project.path] ?? {};
    const space = spaceFor(project.path);
    if (space) {
      run("space.select", { id: space.id });
      const live = liveAgentsIn(space.id)[0];
      if (live) {
        run("tab.select", { id: live.tab });
        run("agent.focus", { terminal: live.address });
        rec.lastUsed = Date.now();
        st.projects[project.path] = rec;
        saveState(st);
        return;
      }
    }
    const choices = agentChoices(this.agents);
    const agent = agentByKey(choices, rec.lastAgent) ?? choices[0];
    if (!agent) throw new Error("No coding agent found (need OMP or OpenCode)");
    const launched = Boolean(rec.lastAgent && rec.agents?.[rec.lastAgent]?.launched);
    this.launch(project, agent, launched ? "continue" : "fresh");
  }

  async catchUp(project) {
    const st = loadState();
    const rec = st.projects[project.path] ?? {};
    const space = spaceFor(project.path);
    if (space) {
      const live = liveAgentsIn(space.id)[0];
      if (live) {
        run("space.select", { id: space.id });
        run("tab.select", { id: live.tab });
        run("agent.focus", { terminal: live.address });
        await hc(["send", live.address, CATCHUP_TASK]);
        return;
      }
    }
    const choices = agentChoices(this.agents);
    const agent = agentByKey(choices, rec.lastAgent) ?? choices[0];
    if (!agent) throw new Error("No coding agent found (need OMP or OpenCode)");
    this.launch(project, agent, "catchup");
  }

  async switchTo(project, target) {
    const st = loadState();
    const rec = st.projects[project.path] ?? {};
    const space = spaceFor(project.path);
    const live = space ? liveAgentsIn(space.id)[0] : null;
    const from = live?.program?.name ?? rec.agents?.[rec.lastAgent]?.name ?? "previous agent";
    if (space) run("space.select", { id: space.id });
    // The outgoing side leaves notes; the incoming agent reads them first.
    try {
      await this.writeHandoff(project, from, target.name, live);
    } catch (e) {
      console.log("handoff write failed:", e);
    }
    this.launch(project, target, "handoff", from);
  }

  async writeHandoff(project, from, to, live) {
    const [gitStatus, gitLog, screen] = await Promise.all([
      exec("git", ["status", "--short", "--branch"], { cwd: project.path, timeout: 8000 }).catch(() => null),
      exec("git", ["log", "-5", "--oneline"], { cwd: project.path, timeout: 8000 }).catch(() => null),
      live ? hc(["read", live.address, "--lines", "100"]).catch(() => null) : Promise.resolve(null),
    ]);
    const lines = [
      `# Handoff — ${project.name}`,
      "",
      `- When: ${new Date().toISOString()}`,
      `- From: ${from}`,
      `- To: ${to}`,
      `- Folder: ${project.path}`,
      "",
      "## Git",
      "```",
      clip(gitStatus?.stdout || "(not a git repo, or git failed)", 3000) || "(empty)",
      "```",
      "",
      "## Recent commits",
      "```",
      clip(gitLog?.stdout || "(none)", 2000) || "(none)",
      "```",
    ];
    const excerpt = clip(screen?.stdout ?? "", 6000);
    if (excerpt) {
      lines.push("", "## Previous agent's screen (latest lines)", "```", excerpt, "```");
    }
    lines.push(
      "",
      "## Next steps",
      "- Read this file and inspect the repo before changing anything.",
      "- Continue the work where the previous agent left off; do not redo completed work.",
    );
    const content = lines.join("\n") + "\n";
    await exec(
      "sh",
      ["-c", `mkdir -p .herdr && printf '%s' ${shellQuote(content)} > ${HANDOFF_FILE}`],
      { cwd: project.path, timeout: 8000 },
    );
  }

  async addFolder() {
    const folder = await pickFolder({ prompt: "Add project" });
    if (!folder) return;
    const path = norm(folder);
    const st = loadState();
    st.hidden = (st.hidden ?? []).filter((x) => norm(x) !== path);
    if (!path.startsWith(`${projectsRoot()}/`) && !(st.extra ?? []).some((x) => norm(x) === path)) {
      st.extra = [...(st.extra ?? []), path];
    }
    saveState(st);
    const projects = this.projects ?? [];
    if (!projects.some((p) => p.path === path)) {
      this.projects = [...projects, { name: base(path), path }].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      );
    }
  }

  async remove(project) {
    const st = loadState();
    st.hidden = [...new Set([...(st.hidden ?? []).map(norm), project.path])];
    st.extra = (st.extra ?? []).filter((x) => norm(x) !== project.path);
    delete st.projects[project.path];
    saveState(st);
    this.projects = (this.projects ?? []).filter((p) => p.path !== project.path);
  }

  openMenu(project) {
    const count = Math.max(1, agentChoices(this.agents).length);
    openOverlay({
      mod: "projects",
      kind: "popup",
      width: 236,
      height: Math.min(430, 40 + (count + 2) * 31 + 18),
      props: { menu: "project", path: project.path },
    });
  }

  // --- drawing -------------------------------------------------------------

  row(t, project, st, narrow) {
    const space = spaceFor(project.path);
    const rec = st.projects?.[project.path] ?? {};
    const agent = agentByKey(agentChoices(this.agents), rec.lastAgent);
    const status = projectStatus(space);
    const active = Boolean(space?.active);
    const open = (cx) => this.runAction(cx, () => this.openProject(project));

    if (narrow) {
      const mark = project.name.trim().charAt(0).toUpperCase() || "?";
      return h_flex()
        .id(`proj-${project.path}`)
        .relative()
        .w(28)
        .h(26)
        .flex_none()
        .rounded(6)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .tooltip(project.path)
        .when(active, (el) => el.bg(t.selected))
        .when(!active, (el) => el.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => open(cx))
        .on_mouse_down("right", () => this.openMenu(project))
        .child(div().text_size(11).font_semibold().text_color(active ? t.foreground : t.muted).child(mark))
        .when(Boolean(status), (el) =>
          el.child(div().absolute().right(3).bottom(3).size(5).rounded_full().bg(statusColor(t, status))));
    }

    const tip = `${project.path}${agent ? ` — ${agent.name}` : ""}${status ? ` — ${status}` : ""}`;
    return h_flex()
      .id(`proj-${project.path}`)
      .h(30)
      .flex_none()
      .px(8)
      .gap(8)
      .rounded(7)
      .items_center()
      .cursor_pointer()
      .tooltip(tip)
      .when(active, (el) => el.bg(t.selected))
      .when(!active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => open(cx))
      .on_mouse_down("right", () => this.openMenu(project))
      .child(
        h_flex().w(12).flex_none().items_center().justify_center()
          .when(Boolean(status), (el) => el.child(div().size(7).rounded_full().bg(statusColor(t, status))))
          .when(!status, (el) => el.child(sidebarIcon("folder", 12).text_color(t.dim))),
      )
      .child(div().flex_1().min_w(0).truncate().text_color(active ? t.foreground : t.muted).child(project.name))
      .when(Boolean(agent), (el) => el.child(agentIcon(agent, 14, t)));
  }

  renderList(t) {
    shared("projects.version");
    const st = loadState();
    const narrow = narrowSidebar();
    const projects = this.projects ?? [];
    const plus = h_flex()
      .id("projects-add")
      .size(26)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(7)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .cursor_pointer()
      .tooltip("Add project folder")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => this.runAction(cx, () => this.addFolder()))
      .child(sidebarIcon("plus", 15));

    const header = h_flex()
      .h(30)
      .flex_none()
      .px(8)
      .mt(6)
      .items_center()
      .justify_between()
      .text_size(11.5)
      .font_medium()
      .text_color(t.dim)
      .child(
        h_flex().gap(6).items_center().child("Projects").when(projects.length > 0, (el) =>
          el.child(div().text_color(t.dim).opacity(0.8).child(String(projects.length)))),
      )
      .child(plus);

    return v_flex()
      .size_full()
      .min_h(0)
      .text_size(13)
      .when(!narrow, (el) => el.child(header))
      .when(narrow, (el) => el.child(h_flex().h(32).flex_none().items_center().justify_center().child(plus)))
      .child(
        v_flex()
          .id("projects-list")
          .flex_1()
          .min_h(0)
          .px(narrow ? 0 : 8)
          .overflow_y_scrollbar()
          .mode("hover")
          .track_scroll(this.scroll)
          .when(!narrow && projects.length === 0, (el) =>
            el.child(
              div()
                .px(8)
                .py(4)
                .text_size(12)
                .line_height("18px")
                .text_color(t.dim)
                .child(`No projects in ~/${ROOT_NAME}. Use + to add a folder.`),
            ))
          .children(projects.map((p) => this.row(t, p, st, narrow))),
      );
  }

  menuItems(t) {
    const path = norm(props().path);
    const project = { name: base(path), path };
    const st = loadState();
    const rec = st.projects?.[path] ?? {};
    const space = spaceFor(path);
    const live = space ? liveAgentsIn(space.id)[0] : null;
    const currentKey = live?.program?.key ?? rec.lastAgent ?? null;
    const close = () => closeOverlay(props().overlay);
    const items = [];

    for (const agent of agentChoices(this.agents)) {
      const label = isOmp(agent) ? "OMP" : agent.name;
      items.push({
        label: `Switch to ${label}`,
        icon: agentIcon(agent, 14, t),
        checked: agent.key === currentKey,
        action: () => {
          close();
          this.runAction(null, () => this.switchTo(project, agent));
        },
      });
    }
    items.push({
      label: "Catch up",
      icon: sidebarIcon("clock", 14).text_color(t.muted),
      action: () => {
        close();
        this.runAction(null, () => this.catchUp(project));
      },
    });
    items.push({
      label: "Remove from list",
      icon: sidebarIcon("x", 14).text_color(t.muted),
      separated: true,
      action: () => {
        close();
        this.runAction(null, () => this.remove(project));
      },
    });
    return items;
  }

  renderMenu(t) {
    const items = this.menuItems(t);
    if (this.at >= items.length) this.at = 0;
    return v_flex()
      .id("projects-menu")
      .track_focus(this.focus)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          closeOverlay(props().overlay);
        } else if (e.key === "up" || e.key === "down") {
          this.at = (this.at + (e.key === "down" ? 1 : items.length - 1)) % items.length;
        } else if (e.key === "enter") {
          items[this.at]?.action();
        } else {
          return;
        }
        cx.stopPropagation();
        cx.notify();
      })
      .children(
        items.flatMap((item, i) => {
          const row = h_flex()
            .id(`proj-menu-${i}`)
            .h(31)
            .px(8)
            .gap(9)
            .rounded(7)
            .items_center()
            .flex_none()
            .text_color(t.foreground)
            .when(i === this.at, (el) => el.bg(t.selected))
            .hover((s) => s.bg(t.hover))
            .cursor_pointer()
            .on_click((_e, cx) => {
              this.at = i;
              item.action();
              cx.notify();
            })
            .child(item.icon)
            .child(div().flex_1().truncate().child(item.label))
            .when(item.checked, (el) => el.child(sidebarIcon("check", 14).text_color(t.foreground)));
          if (item.separated) {
            return [v_flex().flex_none().child(div().mx(7).my(4).h(1).bg(t.border)).child(row)];
          }
          return [row];
        }),
      );
  }

  render() {
    const t = theme();
    if (this.options.menu === "project") return this.renderMenu(t);
    return this.renderList(t);
  }
}
