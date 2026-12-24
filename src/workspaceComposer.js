/** Interview chips on Agent. A typed composer line is the answer — Custom is optional. */

export function typedWorkspaceAnswer(questions, customAnswerFor) {
  if (customAnswerFor) return customAnswerFor;
  const q = Array.isArray(questions) ? questions[0] : null;
  return q || null;
}

export function composerBlockedByWorkspace({
  questions = [],
  ideas = [],
  selectedIdea = "",
  customAnswerFor = null,
  prompt = "",
} = {}) {
  const hasQuestions = questions.length > 0;
  const unresolvedIdeas = ideas.length > 0 && !selectedIdea;
  if (hasQuestions) {
    if (customAnswerFor) return false;
    return !String(prompt || "").trim();
  }
  return unresolvedIdeas;
}
