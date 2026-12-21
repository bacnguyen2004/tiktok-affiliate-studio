/** Shared by the V7 writer and the final video prompt. */
export const STABLE_SHOT = "Keep the item's configuration, material and operating mode consistent within each shot. Cut to a verified finished state with parts already in place and controls untouched. If the result is unverified, show a visible detail instead. Allow natural gestures, carrying and steady use that preserve the item's shape and function. Simple use from the outside is fine, including pouring, holding, wiping, or setting the item down. For every product, skip hard details: interiors, mechanisms, filters, mesh, cartridges, blades, valves, and anything that must be opened or taken apart.";

const HARD_DETAIL = /\b(?:inside|interior|inner|cross-section|exploded|mechanism|impeller|valve|coil|gear|circuit|motor)\b|\b(?:mesh|strainer|infuser|cartridge|blade|screw)s?\b|\bfilters?\b|\b(?:look(?:ing)?|peer(?:ing)?)\s+(?:down\s+)?(?:into|inside)\b|\b(?:detach(?:ed)?|unscrewed|disassembl(?:ed|ing)|taken apart)\b|\blid[- ]and[- ]filter\b|\b(?:lid|cap)\s+(?:off|removed|detached)\b/i;
const OPEN_BODY = /\bopen\s+(?:the\s+)?(?:pot|bottle|flask|kettle|thermos|jar|pitcher|housing|unit)\b/i;
const SIMPLE_USE = /\bpour(?:s|ing)?\b|\btilt(?:s|ing)?\b[^.]{0,48}\b(?:pot|kettle|flask|pitcher|bottle)\b|\b(?:hold(?:s|ing)?|set(?:s|ting)? down|wip(?:e|es|ing))\b/i;

export const EXTERIOR_SHOT = "Show the whole product from the outside, recognizable and in use. Skip internal parts, mechanisms, and anything that must be opened or taken apart.";
export const POUR_SHOT = "Show the product in use from the outside. Pouring, holding, or setting it down is fine. Do not open it or show an internal part.";

export function exteriorOnly(text) {
  const value = String(text || "");
  if (!value.trim()) return value;
  const hard = HARD_DETAIL.test(value);
  const opened = OPEN_BODY.test(value);
  if (!hard && !opened) return value;
  if (SIMPLE_USE.test(value) && !hard) return value;
  if (SIMPLE_USE.test(value)) return POUR_SHOT;
  return EXTERIOR_SHOT;
}

export const SHOT_PLANNING = "Finish each spoken thought on the feature it describes. Start the next shot when the subject changes. Keep short qualifiers with their subject, including across a comma. For every product, compare the proposed start and end of each shot. If the action changes how something is assembled, fastened, powered, or transformed, or relies on precise finger contact, show the supported result from the first frame of that shot. A pour or serve from outside the vessel stays as that action. Do not replace it with a still full cup, and do not open the vessel to show a filter. A real detail is enough when the result is not pictured. Keep each shot useful and distinct. Check titles, visuals and secondary shots. Carry the relevant constraint into the final shot description.";

// Fallback for generated English instructions, including Web replies without
// structured motion metadata. Inspect actions, never product titles or dialogue.
const configurationActions = [
  /\b(?:open(?:s|ing)?|clos(?:es?|ing)|(?:un)?fold(?:s|ing)?|(?:un)?zip(?:s|ping)?)\s+(?:the|its|this|a|an)\s+(?!(?:shot|frame|scene|view|palm|hand|video|story|sequence)\b)/i,
  /\b(?:unscrew(?:s|ing)?|unfasten(?:s|ing)?|fasten(?:s|ing)?|unclip(?:s|ping)?|latch(?:es|ing)?|tighten(?:s|ing)?|unseal(?:s|ing)?)\s+(?:it|the|a|an|this|its)\b/i,
  /\b(?:insert(?:s|ing)?|attach(?:es|ing)?|detach(?:es|ing)?|connect(?:s|ing)?|disconnect(?:s|ing)?|assembl(?:es?|ing)|disassembl(?:es?|ing)|(?:un)?plug(?:s|ging)?)\s+(?:it|in|the|a|an|this|its)\b/i,
  /\b(?:snaps?|clicks?|locks?|folds?|slides?|flips?|twists?)\s+(?:open|shut|closed|into place)\b/i,
  /\b(?:she|he|presenter|hand|acc \d+)\s+(?:gently |slowly )?(?:opens|closes|unfolds|folds|unzips|zips|twists|removes|reattaches|adjusts)\s+it\b/i,
];
const powerActions = [
  /\b(?:press(?:es|ing)?|push(?:es|ing)?|tap(?:s|ping)?|flip(?:s|ping)?|click(?:s|ing)?|thumb|fingertips?)\b[^.,;]{0,32}\b(?:button|switch|trigger)\b/i,
  /\b(?:switch(?:es|ing)?|turn(?:s|ing)?|power(?:s|ing)?)\s+(?:it |(?:the|a|its|this)\s+(?:[\w-]+\s+){1,3})?(?:on|off)\b/i,
  /\b(?:lights up|comes on|flickers on|powers up|shuts down|changes modes?|switches modes?)\b/i,
  /\b(?:activat|deactivat|toggl)(?:es?|ing)\s+(?:it|the|a|an|this|its)\b/i,
];
const contact = /\b(?:twist(?:s|ing)?|remov(?:es?|ing)|turn(?:s|ing)?|press(?:es|ing)?|touch(?:es|ing)?|tap(?:s|ping)?|fingertips?|fingers?|thumb)\b[^.,;]{0,32}\b(cap|lid|stopper|latch|hinge|clasp|fastener|dial|knob|slider|zipper|lever|lock)\b/i;
const accessory = /\b(?:plac(?:es?|ing)|sets|setting|pick(?:s|ing)? up|fit(?:s|ting)?)\b[^.,;]{0,20}\b(?:included|detachable|tiny|small|loose|removable|supplied)\b/i;

export function finishedView(sentence) {
  const action = String(sentence || "").toLowerCase()
    .replace(/\b(?:no|never|without|avoid|do not|does not|don't|doesn't|clear of|away from)\b[^.,;]*/g, "");
  const part = action.match(contact)?.[1];
  if (part) return "Show the " + part + " already in its photographed position. Keep it still and untouched.";
  if (powerActions.some(pattern => pattern.test(action))) {
    return "Show the product already operating steadily if that state is pictured. Otherwise hold on its exterior with the controls untouched.";
  }
  if (accessory.test(action)) return "Show the matching accessory already in place as pictured, with the product still visible.";
  if (configurationActions.some(pattern => pattern.test(action))) {
    return "Cut directly to the verified configuration that illustrates this line. Hold on the relevant detail with all parts in place.";
  }
  return "";
}

export function steadyVisual(text) {
  return text.replace(/[^.!?]+[.!?]?/g, sentence => {
    const replacement = finishedView(sentence);
    return replacement ? sentence.match(/^\s*/)[0] + replacement : sentence;
  });
}
