/**
 * Split a meal's free-text instructions into display steps: one step per
 * non-empty line, with any leading "1.", "2)", "-", "*" or bullet removed so
 * the cook view can number the steps itself without doubling up.
 */
export function parseSteps(instructions?: string | null): string[] {
  return (instructions ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(\d+\s*[.):]|[-*•])\s+/, "").trim())
    .filter(Boolean);
}
