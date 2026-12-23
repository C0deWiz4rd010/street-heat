export const meta = {
  name: 'street-heat-8b',
  description: 'Implement one sub-phase of Phase 8b (Blender models) of Street Heat: implement parts sequentially, two independent reviews, then fix',
  phases: [
    { title: 'Implement', detail: 'one agent per part, sequential (same working tree)' },
    { title: 'Review', detail: 'plan-compliance, correctness and optional browser layout reviewers in parallel' },
    { title: 'Fix', detail: 'apply verified review issues, re-run tests and build' },
  ],
}

// How to start it (Workflow tool, scriptPath = this file). One run per sub-phase; parts run one after the other.
// args: {
//   root: 'D:/Meine Projekte/street-heat',   // absolute path of the checkout
//   phase: '8b-3', title: 'Personen auf den Gehwegen', model: 'sonnet', effort: 'medium',
//   parts: [{ label: 'paths', brief: 'what to build, limits, tests, what to look at' }, ...],
//   browserReview: 'what the browser reviewer opens and judges',
//   priorNote: 'optional: state and weaknesses of the phase before',
//   knownIssues: [], issuesNote: 'optional: extra input for the fix agent',
// }

const ROOT = args.root
const CTX = `Repo: ${ROOT} (Street Heat: Three.js r170 top-down police-chase game, Vanilla JS ES modules, Vite 5, static hosting). Branch develop.
Binding plan: docs/2026-12-22-phase-8b-blender.md (German; read ALL of it, then the sub-phase you work on in section 10). It was written against commit 5fa103e, Phase 8 (39d1d4d) came after it: verify lines and facts against the current code. Overall plan and budgets: docs/2026-12-04-neon-nights-v3.md. Do not edit either plan; report deviations. Architecture: docs/architecture.md. Earlier phases are already committed: run \`git log --oneline -12\` and read relevant diffs to understand current state.
Rules: Vanilla JS only, no TypeScript, no new runtime dependencies, no new npm packages at all. Code comments in English (existing style), player-facing texts in German. Keep existing pure-module seams. Never commit, never push. Work packages: docs/restplan/1-phase-8b-rest.md. Shell: PowerShell and Bash work. Verify with \`npm test\` and \`npm run build\` until both pass; they are independent, so start both at the same time in one tool call. npm test (scripts/test.mjs) already runs the suites in parallel processes (about 80 s); put suites with wall-clock thresholds into TIMING_SUITES in scripts/logic-smoke.mjs. While iterating, run only the affected tests with \`node --expose-gc --test-name-pattern=... scripts/logic-smoke.mjs\`, then always the full suite at the end. Any measuring script you write should finish in about a minute unless a reliable result needs longer. Keep the game working in the browser (main.js wiring, window.__street dev hook in DEV). Prefer small, readable functions; reuse existing helpers. If a plan step turns out to be wrong for the actual code, do the closest sensible thing and REPORT it; do not silently skip.
TEST SAFETY: in the last phase an agent deleted 43 unrelated tests by accident and nobody noticed because the run stayed green. Edit scripts/logic-smoke.mjs only with small targeted edits, never rewrite or move large blocks. Before you finish, run \`node docs/restplan/werkzeuge/testnamen.mjs HEAD\` (compares test names with HEAD) and list every REMOVED test and every loosened limit in notDone with the reason; restore any you did not mean to remove. Existing limits (draw calls, allocations, timings) may not be raised.
BROWSER TESTS: call window.__street.runtime.disableSaving() and window.__street.audio.setMuted(true) right after loading. Game settings are stored per browser: if you change any (camera, HUD size, quality, reduced motion), put the old values back afterwards; in the last phase a leftover camera setting produced a wrong measurement that nobody questioned. If a measured value moves and you cannot explain it, say so and look for the cause (compare with the live build of the last commit at https://c0dewiz4rd010.github.io/street-heat/, same seed, same window size); never write down a guessed cause as fact.
BLENDER: 4.5.10 LTS at "C:/Program Files/Blender Foundation/Blender 4.5/blender.exe". Run it headless: --background --factory-startup --python-exit-code 1 --python x.py -- args. Never more than one Blender process at a time and never while npm test runs; keep a run under about a minute (few samples, few shots; the first EEVEE render needs about 30 s for shaders, engine id BLENDER_EEVEE_NEXT). Recipes to reuse (read them first when you model anything): tools/blender/lib/ and tools/blender/cars/kit.py for meshes, AO and the deterministic GLB writer; docs/restplan/werkzeuge/prototyp-personen-altstadt.py for people with a walk cycle and an Old Town house. Blender front is -Y, which becomes +Z in glTF and the game: (x, y, z) becomes (x, z, -y). Builds must be byte-identical on two runs: no Blender glTF exporter, no unseeded random, no dependence on set or dict order from Blender, no timestamps.
LOOKING IS PART OF THE JOB: a valid file can still be an ugly or broken car. Render a contact sheet of every model you make or change (near from front left and rear right, plus from the game camera: 24 m up, 62 degrees), open the PNG with the Read tool, and fix what looks wrong (holes, dents, floating or sunken parts, flat boring boxes, unreadable class, black or blown-out shading) before you finish. Style: stylised 80s/90s night city, clear silhouettes, bevelled edges that catch light, no real brands. Name in notDone what you still find weak. Sheets go to tools/blender/out/ (git-ignored).
SIMULATION: GOLDEN_HASHES in the tests must not change, with and without models. three.js draws uuids from Math.random, which is the game stream in tests and with ?seed: follow section 4 "Zufallsfolge" exactly.
DRAW CALLS are the scarce budget, triangles are not. The game must also run with the model files missing.
Leave the .claude folder and other projects' processes alone. The tree must stay uncommitted; do not use git stash, checkout or reset.`

const DONE = {
  type: 'object',
  properties: {
    done: { type: 'array', items: { type: 'string' }, description: 'plan steps implemented (with finding IDs)' },
    notDone: { type: 'array', items: { type: 'string' }, description: 'plan steps skipped or deviated, with reason' },
    filesChanged: { type: 'array', items: { type: 'string' } },
    testsAdded: { type: 'array', items: { type: 'string' } },
    testStatus: { type: 'string', description: 'final npm test + npm run build result' },
    browserChecks: { type: 'array', items: { type: 'string' }, description: 'what the lead should check in the browser pane (URLs, dev-hook calls, expected result)' },
  },
  required: ['done', 'notDone', 'filesChanged', 'testsAdded', 'testStatus', 'browserChecks'],
}
const ISSUES = {
  type: 'object',
  properties: {
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          file: { type: 'string' }, line: { type: 'number' },
          problem: { type: 'string' }, fix: { type: 'string' },
        },
        required: ['severity', 'file', 'problem', 'fix'],
      },
    },
  },
  required: ['issues'],
}

const P = args
// Subagents run on the model and effort the user asked for.
const RUN = { model: P.model || 'sonnet', effort: P.effort || 'medium' }
const impl = []
if (P.priorNote) impl.push({ part: 'earlier run', note: P.priorNote })
phase('Implement')
for (const part of P.parts || []) {
  const prior = impl.length ? `\nEarlier parts of this phase already done in the working tree (uncommitted):\n${JSON.stringify(impl)}` : ''
  const r = await agent(`${CTX}\n\nCURRENT PHASE: ${P.phase} (${P.title}).\nYOUR PART: ${part.label}\n${part.brief}${prior}\n\nImplement your part completely, add the tests the plan lists for it to scripts/logic-smoke.mjs (or the test libs), run npm test and npm run build until green. Return the structured summary.`, { label: `impl:${part.label}`, phase: 'Implement', schema: DONE, ...RUN })
  impl.push({ part: part.label, ...(r || { failed: true }) })
}

phase('Review')
const reviews = await parallel([
  () => P.skipPlanReview ? Promise.resolve(null) : agent(`${CTX}\n\nYou review the UNCOMMITTED changes (\`git diff\`, \`git status\`, new files) for phase ${P.phase} (${P.title}) against the plan. Check COMPLETENESS and PLAN COMPLIANCE: every step, test and acceptance criterion of this phase in docs/2026-12-22-phase-8b-blender.md that belongs to this sub-phase (work of later sub-phases is not an issue). Report missing or wrongly implemented steps as issues with a concrete fix. Implementers reported:\n${JSON.stringify(impl)}\nDo not edit files.`, { label: 'review:plan', phase: 'Review', schema: ISSUES, ...RUN }),
  () => agent(`${CTX}\n\nYou review the UNCOMMITTED changes (\`git diff\`, new files) for phase ${P.phase} (${P.title}) for CORRECTNESS: real bugs, regressions in existing gameplay, runtime errors in the browser path (main.js wiring, DOM ids, imports), NaN paths, state not reset, per-frame allocations in hot loops, tests that pass vacuously. Run npm test yourself. Only report issues you verified in the code, each with a concrete fix. Do not edit files.`, { label: 'review:correctness', phase: 'Review', schema: ISSUES, ...RUN }),
  () => P.browserReview ? agent(`${CTX}\n\nYou review the UNCOMMITTED changes for phase ${P.phase} (${P.title}) in the REAL BROWSER PANE. ${P.browserReview}\nDo not edit files.`, { label: 'review:browser', phase: 'Review', schema: ISSUES, ...RUN }) : Promise.resolve(null),
])
const issues = [...(P.knownIssues || []), ...reviews.filter(Boolean).flatMap(r => r.issues)]
log(`${issues.length} review issues`)

phase('Fix')
let fix = null
if (issues.length || P.issuesNote) {
  fix = await agent(`${CTX}\n\nPhase ${P.phase} (${P.title}) is implemented in the working tree (uncommitted). Reviewers reported the issues below. For each: verify it against the code; fix it if real (blocker and major always, minor when cheap); skip false positives with a reason. Then run npm test and npm run build until green. Return the structured summary (done = fixed issues, notDone = skipped issues with reason).\n\n${P.issuesNote || ''}\nISSUES:\n${JSON.stringify(issues)}`, { label: 'fix', phase: 'Fix', schema: DONE, ...RUN })
}
return { impl, issues, fix }
