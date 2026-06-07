# Kiddoverse Gemini Hackathon

Kiddoverse Gemini Hackathon is a gamified cybersecurity learning platform built around immersive story missions, challenge-based education, and Gemini-powered support for kids and teens.
This repo captures the live Kiddoverse product vision with an emphasis on interactive learning journeys, AI-guided safety coaching, and a child-friendly security sandbox.

## Problem Statement

Cybersecurity is essential for every kid who uses the internet, but the current learning experience is too abstract, boring, or adult-focused.
Young learners need:

- engaging, game-like learning paths instead of dry slides or lectures
- age-appropriate cybersecurity practice that does not expose them to real risk
- guidance that scales with their confidence and learning pace
- a way to connect security concepts to everyday digital safety decisions

Most platforms separate cybersecurity from play, so kids never get the chance to build safe habits inside a motivating environment.

## Solution

Kiddoverse Gemini Hackathon solves that by combining:

- a narrative-driven world where learners complete missions, puzzles, and mini-games
- secure backend services for AI-assisted guidance and safe prompt execution
- Gemini integration to support context-aware tips, story prompts, and task explanations
- real-time progress tracking and achievement unlocks to keep motivation high

The platform is not just “another tutorial.” It is a learning ecosystem where cybersecurity topics are embedded in games, storylines, and interactive labs.

## Tech Stack

This project is built with modern web tooling and cloud-ready services:

- React + TypeScript + Vite for the interactive front-end experience
- Tailwind CSS for responsive, polished UI styling
- Supabase for authentication, persistent profiles, and backend function hosting
- Node / server routes for Gemini, voice, and content orchestration
- Firebase configuration for hostable deployment and edge routing
- Bun/NPM package management for fast local development

Key repository areas:

- `src/` — front-end pages, learning modules, game components, and AI interaction layers
- `server/routes/` — Gemini, TTS, safety, and image generation endpoints
- `supabase/functions/` — secure serverless logic for chat, knowledge import, and cyber news
- `public/` — static assets, branding, and game visuals

## How We Build It

This repo is designed to be delivered in phases:

1. **Experience design**
   - define missions, story arcs, and challenge flow
   - map cybersecurity concepts to concrete learner outcomes

2. **Front-end integration**
   - build a dashboard for progress, quests, story missions, and labs
   - add interactive components like `ChatBot`, `StoryWeaverWonder`, and `CyberGame`

3. **Gemini-assisted support**
   - implement a secure Gemini route for context-aware hints and safety coaching
   - use prompt design that avoids unsafe content and keeps the experience kid-friendly

4. **Learning scaffolding**
   - add achievements, leaderboards, and guided feedback loops
   - make each activity feel rewarding while reinforcing a security concept

5. **Deployment and polishing**
   - use Supabase/Firebase for hosting, auth, and data persistence
   - keep the development experience fast with Vite and incremental builds

## Project Impact

Kiddoverse Gemini Hackathon is intended to create measurable impact by:

- turning cybersecurity education into something kids want to return to
- lowering the barrier for safe digital awareness in a playful context
- giving learners a trusted companion through Gemini-backed advice and explanations
- providing parents and educators with a platform that blends skill-building with fun
- helping the next generation understand phishing, privacy, passwords, and online safety through interactive practice

## Getting Started

To run the project locally:

```bash
cd d:\fyeshi\project\kiddoverse-gemini_hackathon
npm install
npm run dev
```

If you use Bun instead of npm:

```bash
bun install
bun run dev
```

## Notes

- This repo is built for the Gemini Hackathon, so the AI integration should be treated as an education assistant rather than a generic chatbot.
- Sensitive credentials should be stored in `.env` and never committed to Git.

---

Kiddoverse Gemini Hackathon is meant to make cybersecurity learning accessible, memorable, and safe for younger learners by using game mechanics, story design, and smart AI support.
