import { describe, expect, it } from "vitest";
import i18next from "i18next";
import en from "../../i18n/locales/en.json";
import es from "../../i18n/locales/es.json";
import { PRESET_ACTIONS, presetFromContent, presetPrompt } from "../chatPresets";

async function translator(lng: string) {
  const instance = i18next.createInstance();
  await instance.init({ lng, resources: { es: { translation: es }, en: { translation: en } } });
  return instance.t;
}

describe("chat presets", () => {
  it("round-trips every preset prompt to its action", async () => {
    const t = await translator("es");
    for (const action of PRESET_ACTIONS) {
      expect(presetFromContent(t, presetPrompt(t, action))).toBe(action);
    }
  });

  it("recognizes a prompt sent in the other UI language", async () => {
    const tEn = await translator("en");
    const tEs = await translator("es");
    expect(presetFromContent(tEs, presetPrompt(tEn, "improve_ui"))).toBe("improve_ui");
  });

  it("returns undefined for free text", async () => {
    const t = await translator("es");
    expect(presetFromContent(t, "Agrega un nodo de inicio")).toBeUndefined();
  });
});
