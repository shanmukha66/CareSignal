import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pptxgen = require("pptxgenjs");

const outDir = path.resolve("outputs/submission");
fs.mkdirSync(outDir, { recursive: true });

const appUrl = "http://localhost:3000";
const bot = "@Caresignal_hackathon_bot";
const butterbaseApp = "app_3hkb8qpygnhx";

const submissionMd = `# CareSignal Submission

## Project
CareSignal

## One-line description
AI ward command center that predicts patient deterioration early, keeps nurse workflows clean, and generates emergency handoffs from live patient context.

## Track
Wildcard / Autonomous GTM & Operations crossover: agent-native healthcare operations for ward monitoring, nurse updates, and emergency handoff workflows.

## Problem
Nurses and caregivers are overloaded by fragmented patient notes, ward movement updates, vitals, and emergency context. By the time someone asks for a handoff, the important context is often scattered across notes, documents, and chat.

## Solution Built Today
CareSignal stores live patients, rooms, clinicians, health events, care documents, ward movements, incidents, and prediction runs in Butterbase. It uses searchable clinical context plus Evermind/EverOS memory paths, a Telegram nurse assistant, and an early-warning scoring layer to surface likely deterioration before a full emergency.

## Working Demo Flow
1. Open ${appUrl}
2. Show Ward overview: total patients, inpatients, outpatients, critical watch, predictive watch, live updates.
3. Search for patients with typos/no spaces, e.g. "sivagiirsh" or "iris".
4. Open Telegram ${bot}
5. Run /predict, /live, /inpatients, /outpatients.
6. Add or ask about a patient naturally.
7. Trigger emergency mode and show generated responder handoff.

## Backend / Vendor Usage
- Butterbase: primary backend for patients, rooms, clinicians, contacts, health events, documents, RAG/context chunks, patient movements, incidents, generated handoffs, and agent logs.
- Evermind/EverOS: memory/RAG-compatible path for longitudinal patient context.
- OpenRouter: free LLM gateway for Telegram intent understanding and natural-language routing.
- Telegram: nurse-friendly messaging interface.
- Nebius: optional deployment/compute story for production inference.

## Live Data Proof
The app currently runs against Butterbase app ID ${butterbaseApp}. It has live patient rows, ward movement rows, health timeline rows, document/context rows, incident rows, and agent event rows.

## Commands To Demo
\`\`\`text
/predict
/live
/inpatients
/outpatients
room for siva giirsh
what is Iris at risk for?
\`\`\`

## Safety Positioning
CareSignal is clinical decision support for demo purposes. It does not diagnose or prescribe treatment. It organizes known context, flags risk signals, and tells staff to escalate clinically concerning changes.

## Submission Notes
Butterbase MCP is installed globally in Codex:
\`\`\`bash
codex mcp list
\`\`\`
shows \`butterbase https://api.butterbase.ai/mcp\`.

Restart Codex before final Butterbase MCP submission so the active tool list includes the new Butterbase MCP tools.
`;

const demoScript = `# 2-Minute Demo Script

0:00 - Open CareSignal dashboard.
"This is CareSignal, an AI ward command center for nurses and caregivers."

0:15 - Show metrics and predictive watch.
"It scores active patients from live ward status, notes, vitals, diagnoses, medications, and care documents."

0:35 - Search typo/no-space patient.
"Search is nurse-friendly. It handles misspellings and no-space names like sivagiirsh."

0:50 - Show live updates.
"Routine updates are not pushed into Telegram. They live in /live and the dashboard feed."

1:05 - Open Telegram.
"Nurses can ask for /predict, /inpatients, /outpatients, /live, or ask natural questions."

1:25 - Run /predict.
"The prediction layer surfaces who might deteriorate before the emergency happens."

1:40 - Emergency handoff.
"When an emergency is triggered, CareSignal generates a responder-ready handoff with known conditions, meds, allergies, contacts, and missing info."

1:55 - Close.
"Everything is backed by Butterbase, with searchable clinical context and agent logs for auditability."
`;

fs.writeFileSync(path.join(outDir, "SUBMISSION.md"), submissionMd);
fs.writeFileSync(path.join(outDir, "DEMO_SCRIPT.md"), demoScript);

const pptx = new pptxgen();
pptx.layout = "LAYOUT_WIDE";
pptx.author = "CareSignal";
pptx.subject = "Hackathon submission";
pptx.title = "CareSignal";
pptx.company = "CareSignal";
pptx.lang = "en-US";
pptx.theme = {
  headFontFace: "Aptos Display",
  bodyFontFace: "Aptos",
  lang: "en-US"
};
pptx.defineLayout({ name: "CUSTOM_WIDE", width: 13.333, height: 7.5 });
pptx.layout = "CUSTOM_WIDE";

const colors = {
  bg: "F6F7F4",
  ink: "18201D",
  muted: "68726D",
  green: "246B4F",
  green2: "DCEEE5",
  red: "A83737",
  amber: "9B6425",
  blue: "315F88",
  white: "FFFFFF",
  line: "DDE5DF"
};

function addKicker(slide, text) {
  slide.addShape(pptx.ShapeType.rect, { x: 0.58, y: 0.42, w: 0.12, h: 0.12, fill: { color: colors.green }, line: { color: colors.green } });
  slide.addText(text.toUpperCase(), { x: 0.78, y: 0.34, w: 4.2, h: 0.28, fontFace: "Aptos", fontSize: 9, bold: true, color: colors.green, margin: 0 });
}

function addFooter(slide, n) {
  slide.addText(`CareSignal hackathon submission · ${n}/3`, { x: 0.58, y: 7.05, w: 4, h: 0.22, fontSize: 8, color: "8A948F", margin: 0 });
}

function addMetric(slide, x, label, value, tone = colors.green) {
  slide.addShape(pptx.ShapeType.roundRect, { x, y: 5.62, w: 2.35, h: 0.9, rectRadius: 0.04, fill: { color: colors.white }, line: { color: colors.line, transparency: 0 } });
  slide.addText(value, { x: x + 0.18, y: 5.78, w: 0.8, h: 0.38, fontSize: 24, bold: true, color: tone, margin: 0 });
  slide.addText(label, { x: x + 1.0, y: 5.82, w: 1.1, h: 0.3, fontSize: 9, bold: true, color: colors.muted, margin: 0 });
}

function slide1() {
  const s = pptx.addSlide();
  s.background = { color: colors.bg };
  addKicker(s, "Team Introduction");
  s.addText("CareSignal", { x: 0.58, y: 0.95, w: 5.8, h: 0.65, fontSize: 36, bold: true, color: colors.ink, margin: 0 });
  s.addText("Built for overloaded nurses who need the right context before a patient deteriorates.", { x: 0.6, y: 1.72, w: 6.1, h: 0.75, fontSize: 19, color: colors.muted, breakLine: false, fit: "shrink", margin: 0 });
  s.addText("Team", { x: 0.65, y: 3.05, w: 1.4, h: 0.25, fontSize: 12, bold: true, color: colors.green, margin: 0 });
  s.addText("Shanmukha / CareSignal\nAI product builder focused on practical healthcare operations workflows.", { x: 0.65, y: 3.38, w: 4.7, h: 0.8, fontSize: 15, color: colors.ink, fit: "shrink", margin: 0 });
  s.addText("Problem fit", { x: 6.95, y: 1.08, w: 2.2, h: 0.28, fontSize: 12, bold: true, color: colors.green, margin: 0 });
  [
    ["Fragmented context", "Vitals, notes, rooms, meds, documents, and messages are separated."],
    ["Noisy channels", "Routine updates make Telegram unusable if pushed one-by-one."],
    ["Late escalation", "Handoffs happen after symptoms worsen instead of before."]
  ].forEach(([title, body], i) => {
    const y = 1.55 + i * 1.18;
    s.addShape(pptx.ShapeType.rect, { x: 6.95, y, w: 5.4, h: 0.85, fill: { color: colors.white }, line: { color: colors.line } });
    s.addText(title, { x: 7.18, y: y + 0.13, w: 2.2, h: 0.22, fontSize: 13, bold: true, color: colors.ink, margin: 0 });
    s.addText(body, { x: 7.18, y: y + 0.4, w: 4.75, h: 0.26, fontSize: 10.5, color: colors.muted, fit: "shrink", margin: 0 });
  });
  addMetric(s, 0.65, "patients", "53");
  addMetric(s, 3.2, "active scored", "26", colors.blue);
  addMetric(s, 5.75, "critical watch", "10", colors.red);
  addFooter(s, 1);
}

function slide2() {
  const s = pptx.addSlide();
  s.background = { color: colors.bg };
  addKicker(s, "Product Overview");
  s.addText("Early-warning ward operations, not another static patient chart.", { x: 0.58, y: 0.88, w: 9.5, h: 0.55, fontSize: 30, bold: true, color: colors.ink, margin: 0, fit: "shrink" });
  s.addText("CareSignal turns live ward records into prediction, clean nurse commands, and emergency handoff packets.", { x: 0.6, y: 1.58, w: 8.2, h: 0.42, fontSize: 16, color: colors.muted, margin: 0 });
  const steps = [
    ["Butterbase backend", "Patients, rooms, clinicians, timeline, documents, incidents, agent logs"],
    ["Context layer", "Searchable care context plus Evermind/EverOS-compatible memory path"],
    ["Prediction layer", "Live scoring from vitals, acuity, diagnoses, meds, movements, and urgent notes"],
    ["Nurse interface", "Telegram commands: /predict, /live, /inpatients, /outpatients"],
    ["Emergency handoff", "Responder-ready packet with facts, contacts, gaps, and safety language"]
  ];
  steps.forEach(([title, body], i) => {
    const x = 0.8 + i * 2.45;
    s.addShape(pptx.ShapeType.roundRect, { x, y: 2.55, w: 2.0, h: 1.5, rectRadius: 0.03, fill: { color: i === 2 ? colors.green2 : colors.white }, line: { color: i === 2 ? "9BC9B2" : colors.line } });
    s.addText(String(i + 1).padStart(2, "0"), { x: x + 0.16, y: 2.75, w: 0.38, h: 0.22, fontSize: 10, bold: true, color: colors.green, margin: 0 });
    s.addText(title, { x: x + 0.16, y: 3.03, w: 1.65, h: 0.25, fontSize: 12, bold: true, color: colors.ink, margin: 0, fit: "shrink" });
    s.addText(body, { x: x + 0.16, y: 3.35, w: 1.65, h: 0.46, fontSize: 8.7, color: colors.muted, fit: "shrink", margin: 0 });
    if (i < steps.length - 1) {
      s.addShape(pptx.ShapeType.line, { x: x + 2.03, y: 3.28, w: 0.35, h: 0, line: { color: colors.green, width: 1.2, beginArrowType: "none", endArrowType: "triangle" } });
    }
  });
  s.addShape(pptx.ShapeType.rect, { x: 0.75, y: 4.8, w: 11.8, h: 1.0, fill: { color: colors.ink }, line: { color: colors.ink } });
  s.addText("Built today", { x: 1.0, y: 5.02, w: 1.2, h: 0.24, fontSize: 11, bold: true, color: colors.green2, margin: 0 });
  s.addText("50+ live patient records · automatic ward movements · early-warning predictions · clean Telegram menus · no routine notification spam", { x: 2.15, y: 4.95, w: 9.7, h: 0.36, fontSize: 15, color: colors.white, fit: "shrink", margin: 0 });
  s.addText("Safety: decision support only; flags risk and organizes context, never diagnoses or prescribes.", { x: 2.15, y: 5.38, w: 8.9, h: 0.24, fontSize: 9.5, color: "C8D4CE", margin: 0 });
  addFooter(s, 2);
}

function slide3() {
  const s = pptx.addSlide();
  s.background = { color: colors.bg };
  addKicker(s, "Demo");
  s.addText("Working product demo: web command center plus Telegram nurse assistant.", { x: 0.58, y: 0.88, w: 9.5, h: 0.55, fontSize: 29, bold: true, color: colors.ink, margin: 0, fit: "shrink" });
  s.addShape(pptx.ShapeType.rect, { x: 0.75, y: 1.72, w: 7.0, h: 4.4, fill: { color: colors.white }, line: { color: colors.line } });
  s.addText("Embed demo video here", { x: 1.05, y: 2.0, w: 3.4, h: 0.34, fontSize: 22, bold: true, color: colors.ink, margin: 0 });
  s.addText("Max 2 minutes. Suggested flow:", { x: 1.05, y: 2.48, w: 2.7, h: 0.22, fontSize: 12, bold: true, color: colors.green, margin: 0 });
  [
    "Show /api-backed dashboard at localhost:3000",
    "Search typo/no-space patient: sivagiirsh",
    "Run Telegram /predict and /live",
    "Generate emergency handoff"
  ].forEach((line, i) => {
    s.addText(`• ${line}`, { x: 1.08, y: 2.85 + i * 0.43, w: 5.9, h: 0.28, fontSize: 14, color: colors.ink, margin: 0 });
  });
  s.addShape(pptx.ShapeType.rect, { x: 8.15, y: 1.72, w: 4.35, h: 4.4, fill: { color: "10231C" }, line: { color: "10231C" } });
  s.addText("Live commands", { x: 8.48, y: 2.05, w: 1.8, h: 0.25, fontSize: 14, bold: true, color: colors.green2, margin: 0 });
  ["/predict", "/live", "/inpatients", "/outpatients", "room for siva giirsh"].forEach((cmd, i) => {
    s.addText(cmd, { x: 8.55, y: 2.58 + i * 0.45, w: 2.5, h: 0.25, fontSize: 15, color: colors.white, margin: 0 });
  });
  s.addText("Submission stack", { x: 8.48, y: 5.0, w: 1.8, h: 0.25, fontSize: 11, bold: true, color: colors.green2, margin: 0 });
  s.addText("Butterbase backend\nEvermind context path\nOpenRouter LLM gateway\nTelegram bot", { x: 8.55, y: 5.3, w: 2.7, h: 0.55, fontSize: 9.5, color: "D7E5DE", fit: "shrink", margin: 0 });
  addFooter(s, 3);
}

slide1();
slide2();
slide3();

await pptx.writeFile({ fileName: path.join(outDir, "CareSignal-Hackathon-Deck.pptx") });
console.log(`Wrote ${outDir}`);
