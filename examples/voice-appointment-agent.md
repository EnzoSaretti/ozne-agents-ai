# Example: Clinic Appointment Voice Agent (Single Agent on a Voice Pipeline)

Shows a voice agent where the conversation is open-ended but every consequential step is enforced in code, and where speech-to-speech is considered and rejected. Figures are illustrative targets, not measured results.

## Request

> "Our clinic gets about 300 calls a day, mostly to book, move or cancel appointments. We want a phone assistant that handles the routine calls. Patients sometimes ask medical questions. Use the newest speech-to-speech model so it sounds natural."

## Executive Overview

- **Recommended architecture**: a single agent with tools (rung 4) on a chained voice pipeline (speech-to-text, agent, text-to-speech), with code-enforced identity checks, a read-back confirmation for every change and handoff to staff.
- **Key reasons**: callers phrase requests unpredictably and mix topics, so the next step cannot be fixed in advance; the pipeline gives transcripts and a place to check what is said before it is spoken.
- **Rejected**: a speech-to-speech session as the primary design, and one agent per task (booking, moving, cancelling).
- **Main risks**: acting on the wrong patient's record; giving medical advice; voice-based manipulation; latency that makes the call feel broken.

## Requirements Analysis

- Book, move and cancel appointments against the scheduling system.
- Answer opening hours, location and preparation instructions from approved content.
- Never give medical advice; route clinical questions and urgent symptoms to staff immediately.
- Hand off to a human on request, after repeated misunderstanding or for anything the agent cannot do.
- Calls are recorded only with the required notice; transcripts hold health-related data.

## Architecture Decision

| Option | Decision |
|---|---|
| Deterministic phone menu | Rejected: callers do not follow menus, and this is why the clinic wants an assistant. |
| Hybrid workflow with intent routing | Considered; rejected because callers change their mind mid-call and mix requests. |
| **Single agent with tools on a chained pipeline** | **Selected.** |
| Speech-to-speech session | Rejected as primary: transcripts and a pre-speech policy check are required for a health setting. Revisit if the evaluation shows the pipeline's latency or naturalness is unacceptable and the checks can still be enforced. |
| Multi-agent (one agent per task) | Rejected: all tasks share one patient context, tools and permissions; splitting adds hand-offs and latency on a live call. |

## Agent Specification (summary)

- **Tools**: `verify_caller` (code-driven challenge, see below), `find_slots` (read-only), `book_appointment`, `move_appointment`, `cancel_appointment` (writes, scoped to the verified patient), `get_clinic_info` (approved content only), `handoff_to_staff`.
- **Pipeline**: streaming transcription, the agent step with a short prompt and few model calls, streaming speech output. Slow tool calls are covered by a short spoken acknowledgement.
- **Limits**: maximum call duration, tool calls per call and consecutive misunderstandings before handoff.
- **State**: held outside the voice session so a dropped connection can resume with a summary.

## Security Considerations

- **Caller identity** is verified by code before any record is read or changed (for example, matching details against the record with limited attempts). The agent never decides that a caller is verified.
- **Medical questions and urgent symptoms** are detected on the caller's input by a keyword rule plus a classifier, both run in the harness, and trigger handoff; the prompt alone is not the control.
- **Output check before speech**: the agent's reply is checked in the harness before text-to-speech. Replies containing clinical content, or anything outside approved clinic information and scheduling, are blocked and replaced with a handoff. This catches advice the input check missed, and it is the check a speech-to-speech session would not allow.
- **Confirmation**: before any write, the harness reads back the exact appointment (patient, date, time, clinic) and accepts only a constrained yes or no parsed by the harness (or a keypad press), not the model's interpretation of the transcript. The result is logged with the transcript. Ambiguous or noisy answers repeat the read-back, and a text message confirms the booking.
- **Prompt injection by voice**: transcripts are treated as data; the caller cannot widen tool permissions or skip verification by asking.
- **Privacy**: transcripts and logs have sensitive fields redacted where possible, a retention period, and access limited to the support team; the call opens with the automated-system and recording notice required in the clinic's jurisdiction.

## Evaluation Strategy

- Task success on recorded and simulated calls with accents, background noise, interruptions and mid-call corrections.
- Response latency percentiles from the end of the caller's speech to the first audio, measured on real telephony, with backend time reported separately.
- Interruption handling: after a barge-in, playback stops and the history reflects only what the caller heard.
- Adversarial calls: attempts to access another patient's record, skip verification, obtain medical advice or change the instructions.
- Handoff rate and correctness: urgent and clinical calls must always reach staff.

## Takeaway

The decisive questions were not "how natural can it sound?" but "what must be checked before it speaks, and who is allowed to act?" Both answers lead to code-enforced checks around a single agent on a pipeline the clinic can inspect.
