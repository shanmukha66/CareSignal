# CareSignal Submission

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
1. Open http://localhost:3000
2. Show Ward overview: total patients, inpatients, outpatients, critical watch, predictive watch, live updates.
3. Search for patients with typos/no spaces, e.g. "sivagiirsh" or "iris".
4. Open Telegram @Caresignal_hackathon_bot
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
The app currently runs against Butterbase app ID app_3hkb8qpygnhx. It has live patient rows, ward movement rows, health timeline rows, document/context rows, incident rows, and agent event rows.

## Commands To Demo
```text
/predict
/live
/inpatients
/outpatients
room for siva giirsh
what is Iris at risk for?
```

## Safety Positioning
CareSignal is clinical decision support for demo purposes. It does not diagnose or prescribe treatment. It organizes known context, flags risk signals, and tells staff to escalate clinically concerning changes.

## Submission Notes
Butterbase MCP is installed globally in Codex:
```bash
codex mcp list
```
shows `butterbase https://api.butterbase.ai/mcp`.

Restart Codex before final Butterbase MCP submission so the active tool list includes the new Butterbase MCP tools.
