/**
 * Existing-goal token budget updates: explicit set/remove operations preserve
 * cumulative usage and make budget-limited recovery user-owned via resume.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import goalExtension from "../extensions/goal.ts";
import { createGoal, goalFocusDetails, type GoalStatus } from "../extensions/goal-record.ts";
import { parseGoalFile, writeActiveGoalFile } from "../extensions/storage/goal-files.ts";

function createHarness(cwd: string, focusedGoalId: string) {
	const handlers = new Map<string, Function>();
	const tools = new Map<string, any>();
	let activeTools = ["read", "bash", "edit", "write"];
	const sessionEntries = [{
		type: "custom",
		customType: "pi-goal-focus",
		data: goalFocusDetails(focusedGoalId, "created"),
	}];
	const pi = {
		registerTool: (def: any) => { tools.set(def.name, def); },
		registerCommand: () => {},
		on: (event: string, handler: Function) => { handlers.set(event, handler); },
		appendEntry: () => {},
		registerMessageRenderer: () => {},
		sendUserMessage: () => {},
		sendMessage: () => {},
		getActiveTools: () => [...activeTools],
		setActiveTools: (names: string[]) => { activeTools = [...names]; },
		hasUI: false,
	};
	const ctx = {
		cwd,
		hasUI: false,
		sessionManager: {
			getBranch: () => sessionEntries,
			getCwd: () => cwd,
			getSessionId: () => "budget-update-test-session",
			getRoot: () => cwd,
		},
		ui: {
			notify: () => {},
			setStatus: () => {},
			setWidget: () => {},
			onTerminalInput: () => () => {},
			select: async () => undefined,
			confirm: async () => false,
			custom: async () => undefined,
		},
		getSystemPrompt: () => "base",
		isIdle: () => true,
		hasPendingMessages: () => false,
		abort: () => {},
	} as unknown as ExtensionContext;
	goalExtension(pi as any, {});
	return { handlers, tools, ctx };
}

function fixture(args: { status?: GoalStatus; budget?: number; used?: number } = {}) {
	const cwd = mkdtempSync(path.join(tmpdir(), "goal-budget-update-"));
	const goal = createGoal({ objective: "Budget update goal", autoContinue: true, sisyphus: false }, Date.UTC(2026, 7, 31, 9, 0, 0));
	goal.status = args.status ?? "active";
	goal.tokenBudget = args.budget ?? 100;
	goal.usage.tokensUsed = args.used ?? 40;
	const written = writeActiveGoalFile({ cwd }, goal);
	const cleanup = () => { try { rmSync(cwd, { recursive: true, force: true }); } catch {} };
	return { cwd, goal: written, cleanup };
}

function readGoal(cwd: string, activePath: string) {
	const parsed = parseGoalFile(path.resolve(cwd, activePath));
	assert.ok(parsed, "goal file must parse");
	return parsed;
}

function resultText(result: any): string {
	return result?.content?.map((part: any) => part?.type === "text" ? part.text : "").join("\n") ?? "";
}

test("update_goal raises an active goal budget without resetting usage", async () => {
	const f = fixture({ budget: 100, used: 40 });
	try {
		const h = createHarness(f.cwd, f.goal.id);
		await h.handlers.get("session_start")?.({ reason: "start" }, h.ctx);
		const result = await h.tools.get("update_goal")!.execute("budget-raise", { token_budget: 180 }, new AbortController().signal, undefined, h.ctx);
		const disk = readGoal(f.cwd, f.goal.activePath!);
		assert.equal(disk.tokenBudget, 180);
		assert.equal(disk.usage.tokensUsed, 40, "usage remains cumulative");
		assert.equal(disk.status, "active");
		assert.match(resultText(result), /Token budget set to 180 tokens/);
	} finally {
		f.cleanup();
	}
});

test("raising a budget-limited goal cap moves it to paused for explicit resume", async () => {
	const f = fixture({ status: "budget_limited", budget: 100, used: 100 });
	try {
		const h = createHarness(f.cwd, f.goal.id);
		await h.handlers.get("session_start")?.({ reason: "start" }, h.ctx);
		const result = await h.tools.get("update_goal")!.execute("budget-recover", { token_budget: 200 }, new AbortController().signal, undefined, h.ctx);
		const disk = readGoal(f.cwd, f.goal.activePath!);
		assert.equal(disk.tokenBudget, 200);
		assert.equal(disk.usage.tokensUsed, 100);
		assert.equal(disk.status, "paused");
		assert.equal(disk.autoContinue, false);
		assert.equal(result?.terminate, true);
		assert.match(resultText(result), /run \/goal-resume to continue/);
	} finally {
		f.cleanup();
	}
});

test("remove_token_budget removes the cap and pauses a budget-limited goal", async () => {
	const f = fixture({ status: "budget_limited", budget: 100, used: 100 });
	try {
		const h = createHarness(f.cwd, f.goal.id);
		await h.handlers.get("session_start")?.({ reason: "start" }, h.ctx);
		await h.tools.get("update_goal")!.execute("budget-remove", { remove_token_budget: true }, new AbortController().signal, undefined, h.ctx);
		const disk = readGoal(f.cwd, f.goal.activePath!);
		assert.equal(disk.tokenBudget, undefined);
		assert.equal(disk.usage.tokensUsed, 100);
		assert.equal(disk.status, "paused");
		assert.equal(disk.autoContinue, false);
	} finally {
		f.cleanup();
	}
});

test("update_goal rejects a finite budget that is already exhausted", async () => {
	const f = fixture({ budget: 200, used: 120 });
	try {
		const h = createHarness(f.cwd, f.goal.id);
		await h.handlers.get("session_start")?.({ reason: "start" }, h.ctx);
		const result = await h.tools.get("update_goal")!.execute("budget-too-low", { token_budget: 120 }, new AbortController().signal, undefined, h.ctx);
		const disk = readGoal(f.cwd, f.goal.activePath!);
		assert.equal(disk.tokenBudget, 200, "rejected update leaves the previous budget intact");
		assert.equal(disk.usage.tokensUsed, 120);
		assert.equal(disk.status, "active");
		assert.match(resultText(result), /must be greater than already-accounted usage/);
	} finally {
		f.cleanup();
	}
});

test("update_goal rejects combining lifecycle and budget mutations", async () => {
	const f = fixture({ budget: 100, used: 40 });
	try {
		const h = createHarness(f.cwd, f.goal.id);
		await h.handlers.get("session_start")?.({ reason: "start" }, h.ctx);
		const result = await h.tools.get("update_goal")!.execute("budget-mixed", { status: "paused", reason: "stop", token_budget: 200 }, new AbortController().signal, undefined, h.ctx);
		const disk = readGoal(f.cwd, f.goal.activePath!);
		assert.equal(disk.tokenBudget, 100);
		assert.equal(disk.status, "active");
		assert.match(resultText(result), /choose a lifecycle status or a token-budget change/);
	} finally {
		f.cleanup();
	}
});
