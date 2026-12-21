/** v3.7.1: OpenAI text model default + one-time migration to gpt-6.2-sol. */

export const DEFAULT_OPENAI_MODEL = "gpt-6.2-sol";
export const MODEL_MIGRATION_FLAG = "migratedModelTo62Sol";

/** Legacy/retired defaults that are upgraded once to gpt-6.2-sol. */
export function isLegacyDefaultModel(model) {
  const name = String(model ?? "").trim().toLowerCase();
  if (!name) return true;
  return /^gpt-5\.4-mini(?:-\d{4}-\d{2}-\d{2})?$/.test(name)
    || /^gpt-4o-mini(?:-\d{4}-\d{2}-\d{2})?$/.test(name)
    || /^gpt-image-1(?:-mini)?$/.test(name);
}

/**
 * Pure migration. stored: { openaiModel?, migratedModelTo62Sol? }.
 * Returns { patch, model } — patch is what must be written to chrome.storage.local ({} if nothing).
 * Runs once: after the flag is set, any later manual choice (including gpt-5.4-mini) is respected.
 */
export function planModelMigration(stored = {}) {
  const current = String(stored?.openaiModel ?? "").trim();
  if (stored?.[MODEL_MIGRATION_FLAG] === true) {
    return { patch: {}, model: current || DEFAULT_OPENAI_MODEL };
  }
  const model = isLegacyDefaultModel(current) ? DEFAULT_OPENAI_MODEL : current;
  const patch = { [MODEL_MIGRATION_FLAG]: true };
  if (model !== current) patch.openaiModel = model;
  return { patch, model };
}

/** Apply the one-time migration against chrome.storage.local. Returns the effective model. */
export async function migrateOpenAIModel(storage = globalThis.chrome?.storage?.local) {
  if (!storage) return DEFAULT_OPENAI_MODEL;
  const stored = await storage.get(["openaiModel", MODEL_MIGRATION_FLAG]);
  const { patch, model } = planModelMigration(stored);
  if (Object.keys(patch).length) await storage.set(patch);
  return model;
}
