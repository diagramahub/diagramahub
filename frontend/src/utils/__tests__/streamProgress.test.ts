import { describe, expect, it } from "vitest";
import {
  initialProgress,
  isCodeReply,
  progressReducer,
  statusKey,
  stepFromLabel,
  stepperSteps,
  type ProgressEvent,
} from "../streamProgress";

const run = (...events: ProgressEvent[]) => events.reduce(progressReducer, initialProgress);
const statuses = (events: ProgressEvent[]) => stepperSteps(run(...events)).map((s) => `${s.id}:${s.status}`);

describe("stepFromLabel", () => {
  it("maps the Spanish and English server labels", () => {
    expect(stepFromLabel("Pensando…")).toBe("thinking");
    expect(stepFromLabel("Thinking…")).toBe("thinking");
    expect(stepFromLabel("Analizando tu diagrama…")).toBe("analyzing");
    expect(stepFromLabel("Analyzing your diagram…")).toBe("analyzing");
    expect(stepFromLabel("Generando código…")).toBe("generating");
    expect(stepFromLabel("Validando sintaxis…")).toBe("validating");
    expect(stepFromLabel("Corrigiendo un error de sintaxis…")).toBe("fixing");
    expect(stepFromLabel("Fixing a syntax error…")).toBe("fixing");
    expect(stepFromLabel("Something else")).toBeNull();
    expect(stepFromLabel(undefined)).toBeNull();
  });
});

describe("progressReducer", () => {
  it("starts thinking with no mode", () => {
    expect(initialProgress).toMatchObject({ mode: null, step: "thinking", attempt: 0 });
    expect(statusKey(initialProgress)).toBe("thinking");
  });

  it("follows the stable step ids of a code reply", () => {
    const state = run(
      { type: "mode", mode: "code" },
      { type: "phase", phase: "Pensando…", step: "thinking" },
      { type: "phase", phase: "Analizando…", step: "analyzing" },
      { type: "phase", phase: "Generando…", step: "generating" },
      { type: "phase", phase: "Validando…", step: "validating" },
    );
    expect(state.step).toBe("validating");
    expect(statusKey(state)).toBe("validating");
    expect(isCodeReply(state)).toBe(true);
  });

  it("falls back to the label when the server sends no step", () => {
    expect(run({ type: "phase", phase: "Generating code…" }).step).toBe("generating");
    expect(run({ type: "phase", phase: "???" })).toBe(initialProgress);
  });

  it("never moves backwards", () => {
    const state = run({ type: "phase", phase: "", step: "generating" }, { type: "phase", phase: "", step: "thinking" });
    expect(state.step).toBe("generating");
  });

  it("tracks corrective attempts and lets validating and fixing alternate", () => {
    const fixing = run(
      { type: "phase", phase: "", step: "validating" },
      { type: "phase", phase: "", step: "fixing", attempt: 1 },
    );
    expect(fixing).toMatchObject({ step: "fixing", attempt: 1 });
    expect(statusKey(fixing)).toBe("fixing");
    const second = progressReducer(fixing, { type: "phase", phase: "Corrigiendo…" });
    expect(second.attempt).toBe(2);
  });

  it("detects a diagram in the streamed text", () => {
    const state = run({ type: "token", diagramInProgress: false }, { type: "token", diagramInProgress: true });
    expect(state).toMatchObject({ hasText: true, diagramDetected: true, step: "generating" });
    expect(isCodeReply(state)).toBe(true);
  });

  it("says 'writing' for a text reply that is streaming", () => {
    const state = run(
      { type: "mode", mode: "text" },
      { type: "phase", phase: "", step: "analyzing" },
      { type: "token", diagramInProgress: false },
    );
    expect(statusKey(state)).toBe("writing");
    expect(isCodeReply(state)).toBe(false);
  });

  it("ignores unknown events gracefully and finishes on done", () => {
    const state = run({ type: "phase", step: "bogus" }, { type: "done" });
    expect(state.step).toBe("done");
    expect(statusKey(state)).toBe("done");
  });
});

describe("stepperSteps", () => {
  it("marks thinking active at start (analyzing included)", () => {
    expect(statuses([])).toEqual(["thinking:active", "generating:pending", "validating:pending", "done:pending"]);
    expect(statuses([{ type: "phase", step: "analyzing" }])[0]).toBe("thinking:active");
  });

  it("keeps validating active while fixing", () => {
    expect(statuses([{ type: "phase", step: "fixing", attempt: 1 }])).toEqual([
      "thinking:complete",
      "generating:complete",
      "validating:active",
      "done:pending",
    ]);
  });

  it("completes everything when done (even if validation was skipped)", () => {
    expect(statuses([{ type: "phase", step: "generating" }, { type: "done" }])).toEqual([
      "thinking:complete",
      "generating:complete",
      "validating:complete",
      "done:complete",
    ]);
  });
});
