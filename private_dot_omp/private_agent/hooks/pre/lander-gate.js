// Lander gate: main/master has one writer (AGENTS.md -> Software factory -> Landing).
// A session is the Lander only when omp started with OMP_LANDER=1. The gate reads the omp
// process env, so a command-level `OMP_LANDER=1 git push ...` cannot forge it.
// Same file lives at ~/.omp/agent/hooks/pre/lander-gate.js; this copy travels with the repo
// so project and cloud sessions load it without a machine-level install.

import { execFileSync } from "node:child_process";
import path from "node:path";

const MAIN_REFS = { main: true, master: true, "refs/heads/main": true, "refs/heads/master": true };
const MAIN_WRITES = {
	commit: true,
	merge: true,
	rebase: true,
	pull: true,
	"cherry-pick": true,
	revert: true,
	am: true,
};
const GIT_VALUE_OPTS = {
	"-C": true,
	"-c": true,
	"--git-dir": true,
	"--work-tree": true,
	"--namespace": true,
	"--config-env": true,
};
const PUSH_VALUE_OPTS = {
	"-o": true,
	"--push-option": true,
	"--repo": true,
	"--receive-pack": true,
	"--exec": true,
};

function hasKey(table, key) {
	return Object.hasOwn(table, key);
}

function isLander() {
	const v = process.env.OMP_LANDER;
	return v !== undefined && v !== "" && v !== "0" && v !== "false";
}

function segments(command) {
	return String(command ?? "")
		.replace(/'[^']*'|"[^"]*"/g, " ")
		.split(/\s*(?:&&|\|\||[;\n|])\s*/)
		.map((s) => s.trim().replace(/\s*&\s*$/, ""))
		.filter(Boolean);
}

function branchOf(dir, forced) {
	if (typeof forced === "string") return forced;
	try {
		const out = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
			cwd: dir,
			encoding: "utf8",
			timeout: 2000,
			stdio: ["ignore", "pipe", "ignore"],
		});
		return out.trim();
	} catch {
		return "";
	}
}

function pushTouchesMain(args, branch) {
	const refspecs = [];
	let i = 0;
	while (i < args.length) {
		const t = args[i];
		if (t === "--") {
			refspecs.push(...args.slice(i + 1));
			break;
		}
		if (t.startsWith("-")) {
			i += hasKey(PUSH_VALUE_OPTS, t) ? 2 : 1;
			continue;
		}
		refspecs.push(t);
		i += 1;
	}
	if (refspecs.length === 0) return hasKey(MAIN_REFS, branch) ? branch : "";
	for (const spec of refspecs) {
		const bare = spec.replace(/^\+/, "");
		const dst = (bare.includes(":") ? bare.split(":").pop() : bare).replace(/^refs\/heads\//, "");
		if (hasKey(MAIN_REFS, dst)) return dst;
		if (dst === "HEAD" && hasKey(MAIN_REFS, branch)) return branch;
	}
	return "";
}

function gitVerdict(args, dir, branch) {
	let i = 0;
	while (i < args.length) {
		const t = args[i];
		if (t === "-C") {
			dir = path.resolve(dir, args[i + 1] ?? "");
			i += 2;
			continue;
		}
		if (t.startsWith("-C") && t.length > 2) {
			dir = path.resolve(dir, t.slice(2));
			i += 1;
			continue;
		}
		if (hasKey(GIT_VALUE_OPTS, t)) {
			i += 2;
			continue;
		}
		if (t.startsWith("-")) {
			i += 1;
			continue;
		}
		break;
	}
	const sub = args[i];
	if (!sub) return "";
	const rest = args.slice(i + 1);
	if (sub === "push") {
		const target = pushTouchesMain(rest, branch);
		return target ? `git push to ${target}` : "";
	}
	if (hasKey(MAIN_WRITES, sub) && hasKey(MAIN_REFS, branch)) return `git ${sub} on ${branch}`;
	return "";
}

function parseParts(seg) {
	const tokens = seg.split(/\s+/);
	let i = 0;
	while (i < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[i])) i += 1;
	if (tokens[i] === "env") {
		i += 1;
		while (i < tokens.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[i]) || tokens[i].startsWith("-"))) i += 1;
	}
	if (tokens[i] === "command") i += 1;
	return { prog: (tokens[i] ?? "").replace(/^.*\//, ""), rest: tokens.slice(i + 1), seg };
}

function gitSubcommand(rest) {
	let i = 0;
	while (i < rest.length) {
		const t = rest[i];
		if (hasKey(GIT_VALUE_OPTS, t) || t === "-C") {
			i += 2;
			continue;
		}
		if (t.startsWith("-")) {
			i += 1;
			continue;
		}
		return t;
	}
	return "";
}

export function classify(command, opts = {}) {
	const cwd = opts.dir ?? process.cwd();
	let dir = cwd;
	const lead = /^\s*cd\s+(\S+)\s*&&/.exec(String(command ?? ""));
	if (lead) dir = path.resolve(cwd, lead[1].replace(/^['"]|['"]$/g, ""));
	const branch = branchOf(dir, opts.branch);
	const parts = segments(command).map(parseParts);

	for (const { prog, rest, seg } of parts) {
		if (prog === "git") {
			const hit = gitVerdict(rest, dir, branch);
			if (hit) return hit;
		}
		if (prog === "gh" && ((rest[0] === "pr" && rest[1] === "merge") || seg.includes("/merge"))) {
			return "gh pr merge";
		}
	}

	const switchIndex = parts.findIndex(({ prog, rest }) => {
		if (prog !== "git") return false;
		const sub = gitSubcommand(rest);
		if (sub !== "checkout" && sub !== "switch") return false;
		return rest
			.slice(rest.indexOf(sub) + 1)
			.some((name) => hasKey(MAIN_REFS, name.replace(/^refs\/heads\//, "")));
	});
	if (switchIndex >= 0) {
		for (const { prog, rest } of parts.slice(switchIndex + 1)) {
			if (prog !== "git") continue;
			const sub = gitSubcommand(rest);
			if (sub === "push" || hasKey(MAIN_WRITES, sub)) return `switch to main plus git ${sub} in one command`;
		}
	}
	return null;
}

export default function landerGate(pi) {
	pi.on("tool_call", async (event, ctx) => {
		if (event?.toolName !== "bash" || isLander()) return;
		const hit = classify(event.input?.command, { dir: ctx?.cwd ?? process.cwd() });
		if (!hit) return;
		return {
			block: true,
			reason:
				`lander gate: ${hit}. main/master has one writer (AGENTS.md -> Software factory -> Landing): ` +
				"this session is not the Lander. Work on a feature branch, push that branch, and hand off to the " +
				"Lander session (started with OMP_LANDER=1) or to the operator.",
		};
	});
}
