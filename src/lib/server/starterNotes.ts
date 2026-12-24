import type { NoteSourceType } from '@/lib/types';

export interface StarterNoteTemplate {
  title: string;
  source_type: NoteSourceType;
  author_or_ref: string;
  summary_md: string;
  action_items: string[];
  tags: string[];
}

export const STARTER_NOTES: StarterNoteTemplate[] = [
  {
    title: 'Designing Data-Intensive Applications — Core Trade-offs',
    source_type: 'book',
    author_or_ref: 'Martin Kleppmann',
    summary_md: `## Key Takeaways

1. **Reliability, Scalability, Maintainability** — Optimize for operational clarity before chasing peak throughput numbers. Always quantify load with concrete metrics (RPS, tail latency p99, fan-out).
2. **Replication & Consistency** — Leader-follower replication gives predictable writes, but replication lag breaks naive read-your-writes flows. Choose read-after-write or quorum semantics explicitly per workflow.
3. **Transactions & Isolation** — Read Committed does *not* prevent write skew or phantom reads. Use \`SELECT ... FOR UPDATE\`, unique constraints, or optimistic locking for balance and ledger updates.
4. **Derived Data Pipelines** — Treat event logs as the source of truth and indexes/caches/search views as rebuildable projections.

> "The major difference between a thing that might go wrong and a thing that cannot possibly go wrong is that when a thing that cannot possibly go wrong goes wrong it usually turns out to be impossible to get at or repair."`,
    action_items: [
      'Audit one critical write endpoint for write-skew or missing idempotency',
      'Replace p50 latency checks with p95/p99 dashboards on payment flows',
      'Practice explaining Read Committed vs Repeatable Read in 60 seconds',
    ],
    tags: ['distributed-systems', 'databases', 'architecture'],
  },
  {
    title: 'Staff Engineer — Operating Beyond Ticket Execution',
    source_type: 'book',
    author_or_ref: 'Will Larson',
    summary_md: `## Key Takeaways

- **Write technical strategies, not just RFCs.** Connect engineering choices to business risk, compliance cost, and team velocity.
- **Create leverage through standards.** Golden paths, observability defaults, and clear incident runbooks multiply impact across squads.
- **Avoid "snackable work".** Reserve deep focus blocks for high-ambiguity architectural problems that no one else has scoped yet.
- **Sponsor quietly, escalate clearly.** Communicate trade-offs early with options: *Option A (fast/risky)*, *Option B (balanced)*, *Option C (long-term)*.`,
    action_items: [
      'Draft a 1-page technical decision note with 3 explicit options and trade-offs',
      'Turn one repeated production incident pattern into an automated alert or runbook',
      'Practice summarizing a complex blocker in 2 concise English sentences',
    ],
    tags: ['leadership', 'career', 'communication'],
  },
  {
    title: 'Idempotency Keys in High-Reliability Payment APIs',
    source_type: 'article',
    author_or_ref: 'Stripe Engineering / Payment Architecture Notes',
    summary_md: `## Why Retries Break Naive APIs

In distributed networks, a client timeout does **not** mean the server rolled back. Retrying a \`POST /charges\` call without an idempotency key risks double-charging customers.

## Battle-Tested Pattern

1. Client generates a unique \`Idempotency-Key\` (UUID v4) per logical intent.
2. Server persists \`(idempotency_key, request_hash, status, response_body)\` inside the **same database transaction** as the initial ledger row.
3. If the same key arrives with a **different request payload hash**, return \`422 Unprocessable Entity\`.
4. If the original attempt is still \`IN_PROGRESS\`, return \`409 Conflict\` (or await briefly) so workers do not race.
5. Replay the exact stored HTTP status and response body for completed keys.

## Retention

Store idempotency records for at least 24–72 hours (longer for settlement reconciliation flows).`,
    action_items: [
      'Verify request-payload fingerprinting is checked on key reuse',
      'Confirm retry policy uses exponential backoff with jitter',
    ],
    tags: ['payments', 'idempotency', 'backend'],
  },
  {
    title: 'Interview Feedback & Incident RCA Template',
    source_type: 'interview_feedback',
    author_or_ref: 'Personal Growth Log',
    summary_md: `## Quick Post-Practice Review

Use this template whenever you save feedback from **English Lab → Mock Interview** or a real architecture review.

- **Context:** What question or incident was discussed?
- **What went well:** Clear structure, crisp trade-offs, natural phrasing.
- **Blind spot:** Missing failure mode, unclear metric, or tense/article slips.
- **Upgraded phrasing:** Rewrite one awkward sentence into a natural Senior Engineer expression.

### Useful Framing Formula (STAR + Trade-offs)
1. **Situation** — brief scale and constraint (1 sentence)
2. **Action** — why you picked *X* over *Y* (2 sentences)
3. **Result** — measurable outcome + what you would improve next time (1 sentence)`,
    action_items: [
      'Run 2 turns of Mock Interview this week focusing on Incident RCA',
      'Save 3 upgraded phrases into English Lab flashcards',
    ],
    tags: ['interview', 'english', 'rca'],
  },
];
