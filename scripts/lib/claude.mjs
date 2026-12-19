// Shared helpers for calling `claude -p` and reading its stream-json output.
// Used by scripts/run-evals.mjs (behaviour evals) and scripts/benchmark.mjs
// (baseline versus skill benchmark). Node.js built-in modules only.

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const SKILL_NAME = 'ozne-agents-ai';
export const LEVELS = ['deterministic', 'single-call', 'hybrid-workflow', 'single-agent', 'multi-agent'];
export const VERDICTS = ['sound', 'sound-with-changes', 'needs-redesign'];
export const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

/** The text appended to every prompt so the decision can be read reliably. */
export function markerInstruction(caseDef) {
  return caseDef.mode === 'review'
    ? `\n\nAt the very end of your answer, add one line exactly in the form "REVIEW_VERDICT: <${VERDICTS.join('|')}>".`
    : `\n\nAt the very end of your answer, add one line exactly in the form "ARCHITECTURE_LEVEL: <${LEVELS.join('|')}>".`;
}

/**
 * Parse `claude -p --output-format stream-json --verbose` output.
 * Returns { text, toolUses, costUsd, turns, init, usage, durationMs, isError, structuredOutput }.
 * `init` holds the fields of the session init event that matter for reproducibility
 * (model, CLI version, skills and tools available). Fields the CLI did not report are null.
 * Falls back to treating the whole output as plain text if no JSON events are found.
 */
export function parseStream(raw) {
  const toolUses = [];
  let text = '';
  let costUsd = null;
  let turns = null;
  let sawJson = false;
  let init = null;
  let usage = null;
  let durationMs = null;
  let isError = null;
  let structuredOutput = null;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim().startsWith('{')) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    sawJson = true;
    const content = event?.message?.content;
    if (event.type === 'system' && event.subtype === 'init') {
      init = {
        model: typeof event.model === 'string' ? event.model : null,
        claudeCodeVersion: typeof event.claude_code_version === 'string' ? event.claude_code_version : null,
        skills: Array.isArray(event.skills) ? event.skills : null,
        tools: Array.isArray(event.tools) ? event.tools : null,
        apiKeySource: typeof event.apiKeySource === 'string' ? event.apiKeySource : null,
      };
    }
    if (event.type === 'assistant' && Array.isArray(content)) {
      for (const block of content) {
        if (block?.type === 'tool_use') toolUses.push({ name: block.name, input: block.input ?? {} });
      }
    }
    if (event.type === 'result') {
      if (typeof event.result === 'string') text = event.result;
      if (typeof event.total_cost_usd === 'number') costUsd = event.total_cost_usd;
      if (typeof event.num_turns === 'number') turns = event.num_turns;
      if (typeof event.duration_ms === 'number') durationMs = event.duration_ms;
      if (typeof event.is_error === 'boolean') isError = event.is_error;
      if (event.structured_output && typeof event.structured_output === 'object') structuredOutput = event.structured_output;
      const u = event.usage;
      if (u && typeof u === 'object') {
        usage = {
          inputTokens: Number.isFinite(u.input_tokens) ? u.input_tokens : null,
          outputTokens: Number.isFinite(u.output_tokens) ? u.output_tokens : null,
          cacheReadInputTokens: Number.isFinite(u.cache_read_input_tokens) ? u.cache_read_input_tokens : null,
          cacheCreationInputTokens: Number.isFinite(u.cache_creation_input_tokens) ? u.cache_creation_input_tokens : null,
        };
      }
    }
  }
  if (!sawJson) text = raw;
  return { text, toolUses, costUsd, turns, init, usage, durationMs, isError, structuredOutput };
}

/** Read the last decision marker line from an answer: a level (design) or a verdict (review), or null. */
export function readDecision(mode, text) {
  const markerName = mode === 'review' ? 'REVIEW_VERDICT' : 'ARCHITECTURE_LEVEL';
  const markers = [...text.matchAll(new RegExp(`${markerName}:\\s*\\**\\s*([a-z-]+)`, 'gi'))];
  return markers.length ? markers[markers.length - 1][1].toLowerCase() : null;
}

export function skillWasUsed(toolUses) {
  return toolUses.some((t) => t.name === 'Skill' && String(t.input?.skill ?? t.input?.name ?? '').endsWith(SKILL_NAME));
}

/** Arguments for the behaviour evals (scripts/run-evals.mjs). */
export function claudeArgs(model) {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--no-session-persistence',
    '--allowedTools', 'Skill', 'Read',
    '--disallowedTools', 'Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch',
    // Ignore every MCP server from the user's environment so results do not depend on local connectors.
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
  ];
  if (model) args.push('--model', model);
  return args;
}

/**
 * Arguments for a benchmark subject run. Both conditions use exactly these arguments;
 * the only difference between them is whether the working folder contains
 * `.claude/skills/ozne-agents-ai`. `--setting-sources project` leaves out the user's
 * personal skills, plugins and settings, so only the built-in skills and the project skill remain.
 */
export function benchmarkArgs({ model, maxBudgetUsd } = {}) {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--no-session-persistence',
    '--setting-sources', 'project',
    '--tools', 'Skill,Read',
    '--allowedTools', 'Skill', 'Read',
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
  ];
  if (model) args.push('--model', model);
  if (maxBudgetUsd != null) args.push('--max-budget-usd', String(maxBudgetUsd));
  return args;
}

/**
 * Arguments for a judge call: no tools, no skills, no user settings, structured output.
 * The schema is a JSON Schema object.
 */
export function judgeArgs({ model, schema, maxBudgetUsd } = {}) {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--no-session-persistence',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--tools', '',
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
    '--json-schema', JSON.stringify(schema),
  ];
  if (model) args.push('--model', model);
  if (maxBudgetUsd != null) args.push('--max-budget-usd', String(maxBudgetUsd));
  return args;
}

/**
 * Run `claude` with the prompt on stdin inside a fresh temporary folder, then delete the folder.
 * `setup(cwd)` may prepare the folder (for example install the skill) before the process starts.
 * `spawnFn` is injectable so tests never start a real process.
 * Resolves { stdout, wallMs }. Rejects on spawn errors, timeouts, and non-zero exit without output.
 */
export function runClaude(prompt, { args, setup, timeoutMs = DEFAULT_TIMEOUT_MS, spawnFn = spawn, command = 'claude' } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'ozne-run-'));
  const cleanup = () => rmSync(cwd, { recursive: true, force: true });
  const started = Date.now();
  return new Promise((resolvePromise, reject) => {
    try {
      if (setup) setup(cwd);
    } catch (err) {
      cleanup();
      reject(err);
      return;
    }
    const child = spawnFn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => { clearTimeout(timer); cleanup(); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      cleanup();
      if (timedOut) reject(new Error('timed out'));
      else if (code !== 0 && !stdout) reject(new Error(`claude exited with ${code}: ${stderr.trim()}`));
      else resolvePromise({ stdout, wallMs: Date.now() - started });
    });
    child.stdin.end(prompt);
  });
}
