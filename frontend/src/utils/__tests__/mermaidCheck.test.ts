import { describe, expect, it } from "vitest";
import { autoFixRequest, isAutoFixRequest, parseAutoFixRequest } from "../mermaidCheck";

describe("autoFixRequest", () => {
  it("includes the error and the full code, in the user's language", () => {
    const es = autoFixRequest("graph TD\n  A-->", "Parse error on line 2", "es");
    const en = autoFixRequest("graph TD\n  A-->", "Parse error on line 2", "en");
    expect(es).toContain("Corrección automática");
    expect(es).toContain("Parse error on line 2");
    expect(es).toContain("```mermaid\ngraph TD\n  A-->\n```");
    expect(en).toContain("Automatic fix");
  });
});

describe("parseAutoFixRequest", () => {
  it("recognizes requests in both languages and extracts error and code", () => {
    for (const language of ["es", "en"] as const) {
      const message = autoFixRequest("graph TD\n  A-->", "Parse error on line 2", language);
      expect(isAutoFixRequest(message)).toBe(true);
      expect(parseAutoFixRequest(message)).toEqual({ error: "Parse error on line 2", code: "graph TD\n  A-->" });
    }
  });

  it("ignores regular messages", () => {
    expect(isAutoFixRequest("Make the arrows thicker")).toBe(false);
    expect(parseAutoFixRequest("Error: something\n\n```mermaid\nx\n```")).toBeNull();
  });
});
