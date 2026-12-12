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
