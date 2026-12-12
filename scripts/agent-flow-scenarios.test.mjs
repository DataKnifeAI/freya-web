/**
 * Repeatable Agent chat scenario harness.
 * Uses mock /v1/chat and generic example-* fixtures only.
 *
 * Run: node --test scripts/agent-flow-scenarios.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { mockApi } from "../src/mockApi.js";

const PINNED = {
  name: "example-lora-character",
  path: "loras/example-lora-character.safetensors",
  triggerWord: "example_trigger",
  scale: 1,
};

function emptySession(extra = {}) {
  return {
    draft: {
      status: "idle",
      prompt: "",
      modality: "picture",
      interview: { answered: [], pending: [], notes: null },
      lastArtifactId: null,
    },
    pinnedLoras: [],
    messages: [],
    ...extra,
  };
}

async function chat(message, session, extra = {}) {
  return mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message,
      automationMode: extra.automationMode || "auto",
      confirm: extra.confirm || false,
      actions: extra.actions,
      answeredTopic: extra.answeredTopic,
      session,
      messages: session.messages || [],
      loras: session.pinnedLoras || [],
    }),
  });
}

function actionTypes(data) {
  return (data.actions || []).map((a) => a.type);
}

function generatePrompt(data) {
  const gen = (data.actions || []).find(
    (a) => a.type === "generate_image" || a.type === "generate_video" || a.type === "run_session",
  );
  return String(gen?.args?.prompt || gen?.args?.goal || data.artifacts?.[0]?.prompt || "");
}

function askedOrSuggested(data) {
  const questions = Array.isArray(data.questions) ? data.questions : [];
  const ideas = Array.isArray(data.ideas) ? data.ideas : [];
  return questions.length > 0 || ideas.length > 0 || Boolean(data.question);
}

function assertSubjectPreserved(prompt, subject) {
  const text = String(prompt || "").toLowerCase();
  assert.ok(
    text.includes(String(subject).toLowerCase()),
    `generate prompt lost subject ${subject}: ${prompt}`,
  );
}

test("vague prompt interviews instead of generating", async () => {
  const data = await chat("example-hero", emptySession());
  assert.equal(data.flow, "interview");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(askedOrSuggested(data), "vague prompt should ask or suggest");
  assert.ok(!actionTypes(data).includes("generate_image"));
});

test("specific scene brief generates and keeps the subject", async () => {
  const subject = "example-subject";
  const message =
    "example-subject running in a sunny race, motion blur, side view, track background";
  const data = await chat(message, emptySession());
  assert.equal(data.flow, "generate");
  assert.ok((data.artifacts || []).length >= 1);
  assertSubjectPreserved(generatePrompt(data), subject);
});

test("pinned LoRA plus open subject prompt asks before generating", async () => {
  const session = emptySession({ pinnedLoras: [PINNED] });
  const data = await chat(
    "Let's make some images of example-subject running in a race",
    session,
  );
  assert.equal(data.flow, "interview");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(askedOrSuggested(data), "open pinned-LoRA ask should ask or suggest");
  assert.ok(!actionTypes(data).includes("generate_image"));
});

test("pinned LoRA does not replace a conflicting user subject", async () => {
  const session = emptySession({
    pinnedLoras: [
      {
        name: "example-lora-landscape",
        path: "loras/example-lora-landscape.safetensors",
        triggerWord: "example_landscape",
        scale: 1,
      },
    ],
  });
  const data = await chat(
    "draw me example-character standing in a quiet kitchen",
    session,
  );
  assert.ok((data.artifacts || []).length >= 1 || data.pendingConfirmation);
  const prompt = generatePrompt(data);
  assertSubjectPreserved(prompt, "example-character");
  assert.ok(
    !prompt.toLowerCase().includes("example-lora-landscape"),
    `LoRA name replaced the subject: ${prompt}`,
  );
});

test("user decline of questions generates while keeping the subject", async () => {
  const first = await chat("example-hero", emptySession());
  assert.equal(first.flow, "interview");
  const session = emptySession({
    draft: first.draft,
    messages: [
      { role: "user", content: "example-hero" },
      { role: "assistant", content: first.reply },
    ],
  });
  const data = await chat("generate anyway", session);
  assert.ok(
    actionTypes(data).includes("generate_image") || (data.artifacts || []).length >= 1,
    "generate anyway should render",
  );
  assertSubjectPreserved(generatePrompt(data) || data.draft?.prompt, "example-hero");
});

test("Plan proposes generate; Auto executes a ready scene", async () => {
  const message =
    "example-subject running in a sunny race, motion blur, side view, track background";
  const plan = await chat(message, emptySession(), { automationMode: "plan" });
  assert.equal(plan.pendingConfirmation, true);
  assert.equal((plan.artifacts || []).length, 0);
  assert.ok(
    (plan.actions || []).some(
      (a) => a.type === "generate_image" && a.status === "proposed",
    ),
  );
  assertSubjectPreserved(generatePrompt(plan), "example-subject");

  const auto = await chat(message, emptySession(), { automationMode: "auto" });
  assert.ok((auto.artifacts || []).length >= 1);
  assert.equal(auto.pendingConfirmation, false);
});

test("iteration after the first image keeps the prior subject", async () => {
  const first = await chat(
    "example-subject running in a sunny race, motion blur, side view, track background",
    emptySession(),
  );
  assert.ok((first.artifacts || []).length >= 1);
  const session = emptySession({
    draft: first.draft,
    messages: [
      {
        role: "user",
        content:
          "example-subject running in a sunny race, motion blur, side view, track background",
      },
      { role: "assistant", content: first.reply },
    ],
  });
  const data = await chat("make it darker", session);
  assert.ok(
    data.flow === "iterate" || actionTypes(data).includes("generate_image"),
    `expected iterate/generate, got ${data.flow}`,
  );
  const prompt = generatePrompt(data) || data.draft?.prompt || "";
  assertSubjectPreserved(prompt, "example-subject");
});

test("video request keeps the subject and does not emit a still", async () => {
  const data = await chat("make a short video of example-subject running", emptySession());
  const types = actionTypes(data);
  assert.ok(
    types.includes("generate_video") || data.flow === "interview",
    `video ask should interview or generate video, got ${types.join(",")}`,
  );
  assert.ok(!types.includes("generate_image"), "video ask must not emit a still");
  if (types.includes("generate_video") || (data.artifacts || []).length) {
    assertSubjectPreserved(generatePrompt(data) || data.draft?.prompt, "example-subject");
  } else {
    assert.ok(askedOrSuggested(data));
  }
});

test("open video request asks before generating", async () => {
  const data = await chat("Let's make a video of example-subject running", emptySession());
  assert.equal(data.flow, "interview");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(askedOrSuggested(data));
  assert.ok(!actionTypes(data).includes("generate_video"));
  assert.ok(!actionTypes(data).includes("generate_image"));
});

test("finished collaborative scene still generates", async () => {
  const message =
    "Let's make a small pixel-art example-slime standing in a mossy forest clearing, game asset style, front view, bright lighting";
  const data = await chat(message, emptySession());
  assert.equal(data.flow, "generate");
  assert.ok((data.artifacts || []).length >= 1);
  assertSubjectPreserved(generatePrompt(data), "example-slime");
});

test("open request with a delta word starts a fresh interview", async () => {
  const first = await chat(
    "example-subject running in a sunny race, motion blur, side view, track background",
    emptySession(),
  );
  assert.ok((first.artifacts || []).length >= 1);
  const data = await chat(
    "Let's make some images of example-hero at night",
    emptySession({ draft: first.draft }),
  );
  assert.equal(data.flow, "interview");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(askedOrSuggested(data), "fresh open request should ask a question");
  assert.equal(data.draft?.lastArtifactId ?? null, null);
  assert.ok(String(data.draft?.prompt || "").toLowerCase().includes("example-hero"));
  assert.ok(
    !String(data.draft?.prompt || "").toLowerCase().includes("example-subject"),
    `delta word kept the prior subject: ${data.draft?.prompt}`,
  );
});

test("subject-less video ask after an image starts a fresh interview", async () => {
  const first = await chat(
    "example-subject running in a sunny race, motion blur, side view, track background",
    emptySession(),
  );
  const data = await chat("make a video", emptySession({ draft: first.draft }));
  assert.equal(data.flow, "interview");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(askedOrSuggested(data), "vague video ask should ask a question");
  assert.equal(data.draft?.lastArtifactId ?? null, null);
  assert.equal(data.draft?.modality, "video");
  assert.ok(
    !String(data.draft?.prompt || "").toLowerCase().includes("example-subject"),
    `vague video ask kept the prior subject: ${data.draft?.prompt}`,
  );
});

test("new scene after a video stays a picture", async () => {
  const video = await chat("make a short video of example-subject running", emptySession());
  assert.ok(
    actionTypes(video).includes("generate_video"),
    `setup should generate video, got ${actionTypes(video).join(",")}`,
  );
  const data = await chat(
    "example-red-fox resting in a quiet den beside a warm fire",
    emptySession({ draft: video.draft }),
  );
  assert.ok(
    actionTypes(data).includes("generate_image"),
    `new scene should be a picture, got ${actionTypes(data).join(",")}`,
  );
  assert.ok(!actionTypes(data).includes("generate_video"));
  assertSubjectPreserved(generatePrompt(data), "example-red-fox");
});

test("video iteration keeps the video modality", async () => {
  const video = await chat("make a short video of example-subject running", emptySession());
  const data = await chat("make it darker", emptySession({ draft: video.draft }));
  assert.ok(
    actionTypes(data).includes("generate_video"),
    `iteration should stay video, got ${actionTypes(data).join(",")}`,
  );
  assert.ok(!actionTypes(data).includes("generate_image"));
  assertSubjectPreserved(generatePrompt(data), "example-subject");
});

test("generate anyway keeps series on run_session", async () => {
  const first = await chat("Let's make a series of images of example-hero", emptySession());
  assert.equal(first.flow, "interview");
  assert.equal(first.draft?.modality, "series");
  const data = await chat("generate anyway", emptySession({ draft: first.draft }));
  assert.ok(
    actionTypes(data).includes("run_session"),
    `series waiver should run a session, got ${actionTypes(data).join(",")}`,
  );
  assert.ok(!actionTypes(data).includes("generate_image"));
  assert.equal(data.draft?.modality, "series");
  assertSubjectPreserved(generatePrompt(data), "example-hero");
});

test("generate anyway keeps an open video on generate_video", async () => {
  const first = await chat("Let's make a video of example-subject running", emptySession());
  assert.equal(first.flow, "interview");
  assert.equal(first.draft?.modality, "video");
  const data = await chat("generate anyway", emptySession({ draft: first.draft }));
  assert.ok(
    actionTypes(data).includes("generate_video"),
    `video waiver should generate video, got ${actionTypes(data).join(",")}`,
  );
  assert.ok(!actionTypes(data).includes("generate_image"));
  assert.equal(data.draft?.modality, "video");
  assertSubjectPreserved(generatePrompt(data), "example-subject");
});

test("variations keep the subject scene", async () => {
  const first = await chat(
    "example-subject running in a sunny race, motion blur, side view, track background",
    emptySession(),
  );
  const data = await chat("variations", emptySession({ draft: first.draft }));
  const sessionAction = (data.actions || []).find((action) => action.type === "run_session");
  assert.ok(sessionAction, `variations should run a session, got ${actionTypes(data).join(",")}`);
  const prompts = [
    sessionAction.args?.goal,
    ...(sessionAction.result?.batchPrompts || []),
    ...((data.artifacts || []).map((item) => item.meta?.prompt || item.enhancedPrompt || "")),
  ].join("\n");
  assertSubjectPreserved(prompts, "example-subject");
  assert.ok(
    (sessionAction.result?.batchPrompts || []).length >= 1,
    "variation batch should produce prompts",
  );
  for (const batchPrompt of sessionAction.result?.batchPrompts || []) {
    assertSubjectPreserved(batchPrompt, "example-subject");
  }
});

test("subject-less animation asks interview instead of generating", async () => {
  for (const message of ["make a short animation", "make a looping animation"]) {
    const data = await chat(message, emptySession());
    assert.equal(data.flow, "interview", message);
    assert.equal((data.artifacts || []).length, 0, message);
    assert.ok(askedOrSuggested(data), message);
    assert.ok(!actionTypes(data).includes("generate_video"), message);
  }
  const named = await chat("make a looping animation of example-fox", emptySession());
  assert.ok(
    actionTypes(named).includes("generate_video") || named.flow === "interview",
    actionTypes(named).join(","),
  );
  if (actionTypes(named).includes("generate_video")) {
    assertSubjectPreserved(generatePrompt(named), "example-fox");
  }
});

test("custom setting answer is accepted after workspace marks setting answered", async () => {
  const opened = await chat("Let's make a video of example-subject running", emptySession());
  assert.equal(opened.flow, "interview");
  const session = emptySession({
    draft: {
      ...(opened.draft || {}),
      status: "interviewing",
      interview: {
        answered: ["setting"],
        pending: ["mood"],
        notes: null,
      },
    },
    messages: [{ role: "user", content: "Let's make a video of example-subject running" }],
  });
  const data = await chat("misty meadow", session, { answeredTopic: "setting" });
  assert.ok(
    actionTypes(data).includes("generate_video"),
    `custom setting answer should finish the video, got ${actionTypes(data).join(",")} flow=${data.flow}`,
  );
  assert.equal((data.draft?.interview?.pending || []).length, 0);
  assertSubjectPreserved(generatePrompt(data), "example-subject");
  assert.ok(String(generatePrompt(data) || "").toLowerCase().includes("misty meadow"));
  const unbound = await chat("hold off for now", session);
  assert.ok(
    !actionTypes(unbound).includes("generate_video") && (unbound.artifacts || []).length === 0,
    `untagged follow-up generated: ${actionTypes(unbound).join(",")}`,
  );
});

test("custom mood answer is accepted when the word is already in the prompt", async () => {
  const session = emptySession({
    draft: {
      status: "interviewing",
      prompt: "Let's make a video of example-subject running at night",
      modality: "video",
      interview: { answered: ["setting"], pending: ["mood"], notes: null },
      lastArtifactId: null,
    },
  });
  const data = await chat("night", session, { answeredTopic: "mood" });
  assert.ok(
    !(data.draft?.interview?.pending || []).includes("mood"),
    `mood stayed pending: ${JSON.stringify(data.draft?.interview)}`,
  );
  assert.ok(
    actionTypes(data).includes("generate_video") || (data.artifacts || []).length >= 1,
    actionTypes(data).join(","),
  );
});

test("new still scene after a video stores picture modality", async () => {
  const video = await chat("make a short video of example-subject running", emptySession());
  const session = emptySession({
    draft: {
      ...(video.draft || {}),
      status: "idle",
      modality: "video",
      lastArtifactId: video.draft?.lastArtifactId || "example-video",
    },
  });
  const scene = "example-red-fox resting in a quiet den beside a warm fire";
  const still = await chat(scene, session);
  assert.equal(String(still.draft?.modality || "").toLowerCase(), "picture");
  const darker = await chat(
    "make it darker",
    emptySession({
      draft: still.draft,
      messages: [{ role: "user", content: scene }],
    }),
  );
  assert.ok(actionTypes(darker).includes("generate_image"), actionTypes(darker).join(","));
  assert.ok(!actionTypes(darker).includes("generate_video"));
});

test("a new series goal replaces the prior scene", async () => {
  const first = await chat(
    "example-subject running in a sunny race, motion blur, side view, track background",
    emptySession(),
  );
  const data = await chat(
    "a series of images of example-fox standing in a mossy forest clearing",
    emptySession({ draft: first.draft }),
  );
  const sessionAction = (data.actions || []).find((action) => action.type === "run_session");
  assert.ok(sessionAction, `new series should run a session, got ${actionTypes(data).join(",")}`);
  assertSubjectPreserved(sessionAction.args?.goal, "example-fox");
  assert.ok(
    !String(sessionAction.args?.goal || "").toLowerCase().includes("example-subject"),
    `new series goal kept the prior subject: ${sessionAction.args?.goal}`,
  );
});

test("run session after an image keeps the subject scene", async () => {
  const first = await chat(
    "example-subject running in a sunny race, motion blur, side view, track background",
    emptySession(),
  );
  const data = await chat("run a session", emptySession({ draft: first.draft }));
  const sessionAction = (data.actions || []).find((action) => action.type === "run_session");
  assert.ok(sessionAction, `run session should batch, got ${actionTypes(data).join(",")}`);
  for (const batchPrompt of sessionAction.result?.batchPrompts || []) {
    assertSubjectPreserved(batchPrompt, "example-subject");
  }
});

test("custom setting answer finishes a video interview", async () => {
  const first = await chat("Let's make a video of example-subject running", emptySession());
  assert.equal(first.flow, "interview");
  const marked = {
    ...first.draft,
    interview: {
      answered: ["setting"],
      pending: ["mood"],
      notes: first.draft?.interview?.notes || null,
    },
  };
  const data = await chat("misty meadow", emptySession({ draft: marked }), {
    answeredTopic: "setting",
  });
  assert.ok(
    actionTypes(data).includes("generate_video"),
    `custom answer should finish the video, got ${actionTypes(data).join(",")} flow=${data.flow}`,
  );
  assert.equal((data.draft?.interview?.pending || []).length, 0);
  assertSubjectPreserved(generatePrompt(data), "example-subject");
  assert.ok(String(generatePrompt(data) || "").toLowerCase().includes("misty meadow"));
});

test("open request after an image starts a fresh interview", async () => {
  const first = await chat(
    "example-subject running in a sunny race, motion blur, side view, track background",
    emptySession(),
  );
  const session = emptySession({
    draft: first.draft,
    messages: [
      {
        role: "user",
        content:
          "example-subject running in a sunny race, motion blur, side view, track background",
      },
      { role: "assistant", content: first.reply },
    ],
  });
  const data = await chat("Let's make some images of example-hero in a quiet room", session);
  assert.equal(data.flow, "interview");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(String(data.draft?.prompt || "").toLowerCase().includes("example-hero"));
  assert.ok(
    !String(data.draft?.prompt || "").toLowerCase().includes("example-subject"),
    `new open request kept the prior subject: ${data.draft?.prompt}`,
  );
});

test("help-me picture ask interviews for a subject", async () => {
  const data = await chat("help me make a picture", emptySession());
  assert.equal(data.flow, "interview");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(askedOrSuggested(data));
});

test("locked subject and setting generates without an interview", async () => {
  const message = "example-red-fox on a mossy log, soft morning light, photo";
  const data = await chat(message, emptySession());
  assert.equal(data.flow, "generate");
  assert.ok((data.artifacts || []).length >= 1);
  assertSubjectPreserved(generatePrompt(data), "example-red-fox");
});

test("just generate keeps the subject and skips questions", async () => {
  const data = await chat("just generate example-blue-teapot", emptySession());
  assert.ok((data.artifacts || []).length >= 1);
  assert.equal((data.questions || []).length, 0);
  assertSubjectPreserved(generatePrompt(data), "example-blue-teapot");
});

test("vague video ask interviews instead of inventing a scene", async () => {
  const data = await chat("video, cinematic", emptySession(), { automationMode: "plan" });
  assert.equal(data.flow, "interview");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(askedOrSuggested(data));
  assert.ok(!actionTypes(data).includes("generate_video"));
});

test("short subject plus style pin keeps the subject", async () => {
  const data = await chat(
    "example-blue-teapot",
    emptySession({
      pinnedLoras: [
        {
          name: "example-style-lora",
          triggerWord: "example_style",
        },
      ],
    }),
  );
  if ((data.artifacts || []).length || actionTypes(data).includes("generate_image")) {
    assertSubjectPreserved(generatePrompt(data), "example-blue-teapot");
  } else {
    assert.equal(data.flow, "interview");
    assert.ok(askedOrSuggested(data));
  }
});

test("non-image asset request stays off the generate path", async () => {
  const data = await chat(
    "pin the installed example-lora-character for this session",
    emptySession(),
  );
  assert.ok(!actionTypes(data).includes("generate_image"));
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(
    data.flow === "interview" ||
      actionTypes(data).includes("pin_lora") ||
      actionTypes(data).includes("search_civitai"),
    `asset turn should stay discovery/pin, got flow=${data.flow} actions=${actionTypes(data)}`,
  );
});
