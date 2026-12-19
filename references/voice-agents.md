# Voice Agents

Architecture choices for agents that talk with users in real time: pipeline versus speech-to-speech, turn-taking and interruption, tool calls during a conversation and handoff to a human.

## Choose the Pipeline

| Architecture | Description | Strengths | Weaknesses |
|---|---|---|---|
| Chained pipeline | Speech-to-text, then an agent or workflow, then text-to-speech | Control over each speech and text stage: stored transcripts, policy checks before the agent responds, any model for the agent step | Several hops to tune; turn detection and interruption are yours to manage |
| Speech-to-speech session | One realtime model session takes audio in and returns audio | Fewer components; provider handles turn detection and streaming | Less visibility and fewer places to insert checks |
| Speech front end plus backend agent | A realtime voice layer handles the conversation and delegates reasoning or tools to a backend agent | Keeps the conversation responsive while the backend does slower work | Two systems to keep consistent |

OpenAI's voice-agent guide describes comparable options and recommends chained pipelines when you need control over each stage, such as storing transcripts or running policy checks before the agent responds. Pick the pipeline when you need auditable transcripts or must check what is said before it is spoken (regulated or high-risk domains); the output check before text-to-speech is a design rule of this project. Provider APIs and limits change often; check current documentation before committing.

## Latency

- Measure what the caller experiences: time from the end of the caller's speech to the first audible response, as median and p95. Track backend time (tool calls, retrieval) separately.
- Providers publish no universal latency targets; set your own from user testing and verify against them. This project does not state a figure.
- Mask slow tool calls with a short spoken acknowledgement, or use non-blocking function calls where the provider supports them so the agent can keep talking while a tool runs.
- Keep the voice path short: precompute what you can, and keep the agent step to the fewest model calls that meet quality.

## Turn-Taking and Interruption

- Voice activity detection decides when the caller has finished. Its settings (silence duration, sensitivity, or a semantic mode that waits for a complete thought) trade responsiveness against cutting people off; tune them on real calls with background noise.
- **Barge-in**: when the caller speaks over the agent, the response must be cancelled and local audio playback stopped. Providers flag the interruption, but the client must clear its playback buffer and, where the API requires it, tell the server how much audio was actually played so the conversation history matches what the caller heard.
- Pending tool calls may be discarded when an interruption cancels a response. Make tools idempotent and have the harness re-check state after an interruption, especially for writes.

## Sessions and Limits

- Realtime sessions have maximum durations and context limits that differ by provider and model. Design for reconnection: persist the conversation state outside the session and resume with a summary.
- Browser clients should connect with short-lived credentials issued by your server, never with your API key.
- Choose the transport for the setting: WebRTC for browsers, WebSocket for servers, SIP or a telephony gateway for phone calls.

## Safety and Handoff

- Callers can be impersonated or can try to inject instructions by voice. Authenticate the caller outside the conversation for anything sensitive, and apply the same least-privilege and approval rules as in [security.md](security.md).
- Do not rely on spoken confirmation alone for irreversible actions. Read back the exact action and require an explicit, logged confirmation, or send a confirmation through a separate channel.
- Define handoff triggers in code: caller request, repeated failure to understand, sensitive topics, low confidence or an approval the agent cannot give. Transfer with a summary and the transcript so the caller does not repeat themselves.
- Disclose that the caller is talking to an automated system where the law or your policy requires it, and follow recording-consent rules for the jurisdictions you serve.
- Log transcripts and tool calls with sensitive fields redacted, and set a retention period.

## Evaluation

- Task success on a set of recorded or simulated calls, including accents, noise, interruptions and corrections.
- Response latency percentiles, interruption-handling correctness and handoff rate.
- Word error rate of the transcription step on your own audio.
- Adversarial calls: injection attempts, requests to skip authentication, pressure to bypass approval.

## Sources

Last verified: December 2026.

- [OpenAI, Voice agents](https://developers.openai.com/api/docs/guides/voice-agents): the architecture options, when to prefer a chained pipeline and latency measurement advice.
- [OpenAI, Realtime voice activity detection](https://developers.openai.com/api/docs/guides/realtime-vad): turn-detection modes and settings.
- [OpenAI, Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations): interruption handling, truncation of played audio, transports and session limits.
- [Google, Gemini Live API capabilities](https://aistudio.google.com/docs/live-api/capabilities): voice activity detection, interruption behavior, session and context limits, ephemeral tokens and non-blocking function calls.
