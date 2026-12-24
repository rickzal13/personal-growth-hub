import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvLocal();

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('Error: DATABASE_URL is not set. Add it to .env.local or export it in your shell.');
  process.exit(1);
}

const isLocalHost =
  databaseUrl.includes('localhost') ||
  databaseUrl.includes('127.0.0.1') ||
  databaseUrl.includes('@db:');

const sql = postgres(databaseUrl, {
  prepare: false,
  max: 2,
  ssl: isLocalHost ? false : 'require',
});

const SEED_ITEMS = [
  // --- 10 English Vocab & Interview Flashcards ---
  {
    category: 'english_interview',
    difficulty: 'medium',
    title: 'Diplomatic Pushback on Tight Deadlines',
    prompt: 'How do you push back on an unrealistic delivery deadline during sprint planning without sounding defensive?',
    options: null,
    correct_option_index: null,
    answer:
      '"We can hit that date if we narrow the scope to the core payment flow and defer reporting to phase two. Which trade-off would you prefer?"\n\nPattern: Validate the goal -> present concrete options -> let stakeholders choose the trade-off.',
    tags: ['communication', 'stakeholders', 'pushback'],
  },
  {
    category: 'english_interview',
    difficulty: 'medium',
    title: 'Framing an Incident Root Cause (RCA)',
    prompt: 'Rephrase clearly for an executive update: "Database got slow because someone forgot index and checkout broke."',
    options: null,
    correct_option_index: null,
    answer:
      '"Checkout latency spiked due to a full table scan on the orders table after a new filter rolled out without a supporting index. We added the index concurrently, restored normal latency, and added a query-plan check to CI."',
    tags: ['rca', 'incident', 'executive-summary'],
  },
  {
    category: 'english_interview',
    difficulty: 'easy',
    title: 'Clarifying Ambiguous System Design Prompts',
    prompt: 'What 3 concise clarifying questions should you ask in the first minute of a System Design interview?',
    options: null,
    correct_option_index: null,
    answer:
      '1. "What read/write ratio and peak RPS should we design for?"\n2. "Which failure modes are unacceptable — double processing, downtime, or stale reads?"\n3. "Are we optimizing for time-to-market or multi-region high availability?"',
    tags: ['system-design', 'interview', 'clarifying'],
  },
  {
    category: 'english_interview',
    difficulty: 'medium',
    title: 'Owning a Past Mistake Gracefully',
    prompt: 'How do you sound accountable (not blame-shifting) when asked: "Tell me about a production bug you caused"?',
    options: null,
    correct_option_index: null,
    answer:
      '"I rolled out a connection-pool change without testing burst traffic under degraded downstream latency. Once alerts fired, I reverted within six minutes, added backpressure timeouts, and introduced load tests before similar releases."',
    tags: ['behavioral', 'ownership', 'postmortem'],
  },
  {
    category: 'english_interview',
    difficulty: 'hard',
    title: 'Explaining Trade-offs Between Consistency and Latency',
    prompt: 'Give a crisp English phrasing explaining why you chose eventual consistency for notifications but strong consistency for ledger debits.',
    options: null,
    correct_option_index: null,
    answer:
      '"We applied strong consistency to the debit path where correctness is non-negotiable, while decoupling notifications via an event log so transient downstream spikes never stall checkout."',
    tags: ['trade-offs', 'architecture', 'consistency'],
  },
  {
    category: 'english_vocab',
    difficulty: 'easy',
    title: 'Blast Radius',
    prompt: 'What does "blast radius" mean in backend reliability discussions? Give one natural sentence.',
    options: null,
    correct_option_index: null,
    answer:
      'The scope of users, services, or revenue impacted when a failure occurs.\n\nExample: "We shard merchant queues to limit the blast radius of a single noisy tenant."',
    tags: ['reliability', 'vocab'],
  },
  {
    category: 'english_vocab',
    difficulty: 'medium',
    title: 'Backpressure',
    prompt: 'Define "backpressure" concisely and use it in a realistic incident review sentence.',
    options: null,
    correct_option_index: null,
    answer:
      'A mechanism that signals upstream producers to slow down when downstream consumers are saturated.\n\nExample: "Without bounded queues and backpressure, a slow partner gateway quickly exhausts our worker threads."',
    tags: ['distributed-systems', 'vocab'],
  },
  {
    category: 'english_vocab',
    difficulty: 'medium',
    title: 'Toil',
    prompt: 'What is "toil" in SRE terminology? Give a workplace example.',
    options: null,
    correct_option_index: null,
    answer:
      'Repetitive, manual, automatable operational work with no enduring engineering value.\n\nExample: "Replaying failed settlement files manually every Friday is pure toil — let us automate reconciliation retries."',
    tags: ['sre', 'vocab'],
  },
  {
    category: 'english_vocab',
    difficulty: 'easy',
    title: 'Table Stakes',
    prompt: 'What does "table stakes" mean in product or engineering roadmap discussions?',
    options: null,
    correct_option_index: null,
    answer:
      'The minimum baseline requirement just to be credible or competitive.\n\nExample: "Idempotency keys and audit trails are table stakes for any enterprise payment API."',
    tags: ['business', 'vocab'],
  },
  {
    category: 'english_vocab',
    difficulty: 'hard',
    title: 'Footgun',
    prompt: 'Explain the engineering slang "footgun" and give an example in API or SQL design.',
    options: null,
    correct_option_index: null,
    answer:
      'An API or configuration design that makes it dangerously easy for engineers to make a costly mistake.\n\nExample: "Defaulting HTTP clients to infinite timeout is a classic footgun in microservice architectures."',
    tags: ['engineering', 'vocab'],
  },

  // --- 9 Engineering Quiz Items (DSA & Code Review, Java/Go) ---
  {
    category: 'code_review',
    difficulty: 'medium',
    title: 'Go Goroutine Leak on Early Return',
    prompt:
      'Spot the bug in this Go helper:\n\n```go\nfunc fetchFirst(ctx context.Context, urls []string) (string, error) {\n  ch := make(chan string)\n  for _, u := range urls {\n    go func(url string) {\n      res := call(ctx, url)\n      ch <- res\n    }(u)\n  }\n  return <-ch, nil\n}\n```',
    options: [
      'Loop variable shadowing corrupts url values across goroutines',
      'Unbuffered channel blocks all losing goroutines forever, causing a goroutine leak',
      'Returning from fetchFirst automatically cancels the caller context',
      'Go forbids sending strings over channels inside anonymous functions',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. Only the first result is read from the unbuffered channel `ch`. All remaining goroutines block forever on `ch <- res`. Fix by using a buffered channel (`make(chan string, len(urls))`) or selecting on `ctx.Done()` with a derived cancellable context.',
    tags: ['go', 'concurrency', 'goroutine-leak'],
  },
  {
    category: 'code_review',
    difficulty: 'medium',
    title: 'Java BigDecimal Equality Trap',
    prompt:
      'What happens when validating a settlement amount in Java?\n\n```java\nBigDecimal expected = new BigDecimal("100.00");\nBigDecimal actual = new BigDecimal("100.0");\nif (!expected.equals(actual)) {\n    throw new IllegalStateException("Mismatch!");\n}\n```',
    options: [
      'No exception is thrown because BigDecimal ignores trailing zeros in equals()',
      'IllegalStateException is thrown because equals() compares both value and scale',
      'NullPointerException is thrown when parsing "100.0"',
      'A compile-time error occurs because scale differs',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. `BigDecimal.equals()` checks scale as well as numeric value (`100.00` != `100.0`). Always use `expected.compareTo(actual) != 0` for numeric/monetary comparisons.',
    tags: ['java', 'payments', 'precision'],
  },
  {
    category: 'code_review',
    difficulty: 'hard',
    title: 'Go Slice Append Backing-Array Aliasing',
    prompt:
      'What risk exists in this Go snippet?\n\n```go\nbase := make([]int, 2, 4)\nbase[0], base[1] = 1, 2\na := append(base, 3)\nb := append(base, 4)\n```',
    options: [
      'append panics because capacity 4 is not full',
      'Both a and b mutate the same backing array slot index 2, so a[2] becomes 4',
      'b is nil because base was consumed by the first append',
      'Slices are immutable in Go and always copy on append',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. Because `base` has spare capacity (`cap=4 > len=2`), both `append` calls write into index `2` of the shared backing array, silently overwriting `a[2]` from `3` to `4`. Use full-slice expression `base[:len(base):len(base)]` or explicit copy when branching slices.',
    tags: ['go', 'memory', 'slices'],
  },
  {
    category: 'code_review',
    difficulty: 'medium',
    title: 'Java Check-Then-Act Race on ConcurrentHashMap',
    prompt:
      'Review this idempotency cache check:\n\n```java\nif (!seen.containsKey(key)) {\n    seen.put(key, true);\n    processPayment(key);\n}\n```',
    options: [
      'Safe because ConcurrentHashMap makes compound check-then-act atomic',
      'Race condition: two threads can pass containsKey() simultaneously and double-process',
      'Deadlock occurs because put() locks the entire JVM heap',
      'Fails to compile unless synchronized on the key string',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. Individual `containsKey` and `put` calls are thread-safe, but their combination is NOT atomic. Use `seen.putIfAbsent(key, true) == null` — and for durable payments, enforce uniqueness in the database with a unique constraint.',
    tags: ['java', 'concurrency', 'idempotency'],
  },
  {
    category: 'code_review',
    difficulty: 'easy',
    title: 'PostgreSQL Index Ignored by Leading Wildcard',
    prompt:
      'Why does this query stay slow even with a B-tree index on `reference_no`?\n\n```sql\nSELECT id FROM transactions\nWHERE reference_no LIKE \'%9842\';\n```',
    options: [
      'PostgreSQL disables B-tree indexes for SELECT queries with only one column',
      'A leading wildcard prevents B-tree range seeks, causing a sequential or full index scan',
      'LIKE never uses indexes even for prefix matches like \'9842%\'',
      'UUID primary keys prevent secondary indexes on varchar columns',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. Standard B-tree indexes sort left-to-right, so `%9842` cannot jump to a range prefix. Options: store a reversed column with a B-tree prefix index, use `pg_trgm` GIN index, or redesign lookups to prefix/exact match.',
    tags: ['sql', 'postgres', 'indexing'],
  },
  {
    category: 'dsa',
    difficulty: 'easy',
    title: 'Sliding Window Maximum Sum Time Complexity',
    prompt: 'What is the time and space complexity of computing the maximum sum of any contiguous subarray of length `k` over an array of length `n` using a sliding window?',
    options: [
      'O(n * k) time, O(1) space',
      'O(n) time, O(1) space',
      'O(n log n) time, O(n) space',
      'O(log n) time, O(1) space',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. Expand the window once by adding the incoming element and subtracting the outgoing element: single pass `O(n)` time and constant `O(1)` extra memory.',
    tags: ['dsa', 'sliding-window', 'big-o'],
  },
  {
    category: 'dsa',
    difficulty: 'medium',
    title: 'Detecting Duplicates Within Distance k',
    prompt: 'Which data structure checks in `O(n)` expected time whether any duplicate transaction ID appears within a rolling window of the last `k` events?',
    options: [
      'Binary heap of size n',
      'HashSet storing at most the last k elements (evicting oldest index i - k)',
      'Sorted LinkedList searched by binary search',
      'Stack storing all historical events',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. Maintain a HashSet (or ring buffer + HashSet) holding at most `k` recent IDs. Checking containment and evicting `events[i - k]` takes `O(1)` expected time per event -> `O(n)` time, `O(min(n, k))` space.',
    tags: ['dsa', 'hashing', 'streaming'],
  },
  {
    category: 'dsa',
    difficulty: 'medium',
    title: 'Merging Overlapping Maintenance Windows',
    prompt: 'What is the key first step to merge overlapping `[start, end]` intervals in `O(n log n)` time?',
    options: [
      'Group intervals by duration length',
      'Sort intervals by start time ascending, then merge sequentially against the last output interval',
      'Insert all timestamps into a max-heap',
      'Compare every pair with nested loops',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. Once sorted by `start`, any interval overlapping the current merged range satisfies `next.start <= current.end`, allowing a clean linear merge pass. Total complexity: `O(n log n)` sort + `O(n)` scan.',
    tags: ['dsa', 'intervals', 'sorting'],
  },
  {
    category: 'dsa',
    difficulty: 'hard',
    title: 'Consistent Hashing Benefit During Cache Scaling',
    prompt: 'Compared to `hash(key) % N`, why do distributed caches prefer consistent hashing when adding or removing one node among `N` nodes?',
    options: [
      'It eliminates network hops completely',
      'Only ~1/N keys need to be remapped instead of nearly all keys',
      'It guarantees zero hot keys even under Zipfian traffic',
      'It removes the need for replication across nodes',
    ],
    correct_option_index: 1,
    answer:
      'Correct: B. Standard modulo remaps almost every key when `N` changes, triggering a cache stampede. Consistent hashing (with virtual nodes for balance) moves only ~`K/N` keys between adjacent ring segments.',
    tags: ['dsa', 'distributed-systems', 'caching'],
  },

  // --- 5 System Design Case Studies ---
  {
    category: 'system_design',
    difficulty: 'hard',
    title: 'Idempotent Payment Gateway API',
    prompt:
      'Design a payment API handling 2,000 TPS where mobile clients frequently retry timed-out requests.\n\nOutline your approach for: (1) preventing double charges, (2) handling concurrent duplicate requests, and (3) reconciling ambiguous downstream bank timeouts.',
    options: null,
    correct_option_index: null,
    answer:
      '### Ideal Architecture & Trade-offs\n- **Idempotency table + DB transaction:** Keyed by `(merchant_id, idempotency_key)` storing `request_hash`, `state` (`PROCESSING`, `SUCCEEDED`, `FAILED`), and serialized response.\n- **Concurrent duplicates:** Insert the key row with a unique constraint inside the initial transaction. Second caller catches unique conflict, checks `state`, and returns `409 Conflict` if still `PROCESSING` or replays the stored response if terminal.\n- **Downstream ambiguity:** Never mark a bank timeout as `FAILED` immediately. Persist `PENDING_INQUIRY` and drive asynchronous status inquiry via a worker queue with exponential backoff + daily settlement file reconciliation.\n- **Double-entry ledger:** Immutable debit/credit entries guarantee auditability.',
    tags: ['payments', 'idempotency', 'reliability'],
  },
  {
    category: 'system_design',
    difficulty: 'hard',
    title: 'High-Throughput ISO 8583 Switching Gateway',
    prompt:
      'Design a persistent TCP ISO 8583 switch connecting internal microservices to an acquirer bank socket.\n\nCover: (1) message correlation over multiplexed TCP, (2) timeout handling & late responses, and (3) automated reversal (0400/0420) strategy.',
    options: null,
    correct_option_index: null,
    answer:
      '### Ideal Architecture & Trade-offs\n- **Correlation:** Map outbound frames by `(STAN, RRN, terminal_id)` in an in-memory pending-response map backed by a short-lived Redis/DB state record (in case a gateway pod crashes).\n- **Persistent socket health:** Implement heartbeat/echo messages (`0800`/`0810`), bounded frame buffers, and graceful failover across standby sockets.\n- **Late responses & reversals:** Enforce strict outbound read timeouts (e.g., 5–10s). If no `0210` arrives, emit an idempotent `0400`/`0420` reversal request with the original data elements (DE90) and drop late `0210` frames safely while flagging reconciliation.\n- **Backpressure:** Reject new requests fast (`96` / circuit open) when pending in-flight count exceeds bank SLA capacity.',
    tags: ['iso-8583', 'payments', 'tcp', 'high-throughput'],
  },
  {
    category: 'system_design',
    difficulty: 'medium',
    title: 'Distributed Lock for Scheduled Settlement Jobs',
    prompt:
      'You run 4 Kubernetes replicas of a settlement worker that runs every 5 minutes. How do you ensure only one instance processes a batch safely — including if the lock holder pauses due to GC?',
    options: null,
    correct_option_index: null,
    answer:
      '### Ideal Architecture & Trade-offs\n- **Never rely on TTL locks alone:** A GC pause longer than TTL lets a second worker acquire the lock while the first resumes writing.\n- **Use fencing tokens:** Pair a lease lock (Postgres advisory lock / lease row or Redis `SET NX PX`) with a monotonically increasing version/epoch token rejected by storage if stale.\n- **Simpler Postgres alternative:** Keep batch ownership directly in Postgres (`SELECT ... FOR UPDATE SKIP LOCKED` or conditional `UPDATE batch SET state = \'RUNNING\', owner = $1 WHERE state = \'PENDING\'`). Fewer moving parts than Redis Redlock.',
    tags: ['distributed-locking', 'postgres', 'reliability'],
  },
  {
    category: 'system_design',
    difficulty: 'medium',
    title: 'Multi-Tenant API Rate Limiter',
    prompt:
      'Design a rate limiter supporting 50 req/sec per merchant API key across 10 stateless gateway instances.\n\nDiscuss algorithm choice, Redis outage behavior, and hot-key mitigation.',
    options: null,
    correct_option_index: null,
    answer:
      '### Ideal Architecture & Trade-offs\n- **Algorithm:** Token bucket or sliding-window counter (via atomic Redis Lua script) avoids fixed-window boundary bursts.\n- **Redis failure mode:** Decide explicitly per endpoint — **fail-open** with tight local in-memory fallback caps for critical payment paths, or **fail-closed** for sensitive admin/OTP endpoints.\n- **Hot-key mitigation:** Batch local token refills (e.g., request 10 tokens at once from Redis for very high-TPS merchants) to cut Redis round trips by 10x with minimal precision trade-off.',
    tags: ['rate-limiter', 'redis', 'scalability'],
  },
  {
    category: 'system_design',
    difficulty: 'medium',
    title: 'Transactional Outbox Pattern for Event Publishing',
    prompt:
      'After updating an order row in PostgreSQL, you must publish an `OrderPaid` event to Kafka. Why is writing to DB and calling Kafka directly inside one function unsafe, and how do you fix it?',
    options: null,
    correct_option_index: null,
    answer:
      '### Ideal Architecture & Trade-offs\n- **Dual-write bug:** DB commit can succeed while Kafka publish fails (lost event), or Kafka publish can succeed before DB rolls back (phantom event).\n- **Transactional Outbox:** Insert the event payload into an `outbox_events` table in the **exact same DB transaction** as the order update.\n- **Relay:** A polling worker (`SKIP LOCKED`) or Debezium CDC reads uncommitted/new rows and publishes to Kafka with **at-least-once** delivery.\n- **Consumer idempotency:** Consumers deduplicate using `event_id` so retries stay completely safe.',
    tags: ['outbox', 'kafka', 'postgres', 'consistency'],
  },
];

async function main() {
  let inserted = 0;
  let skipped = 0;

  for (const item of SEED_ITEMS) {
    const existing = await sql`
      select id from public.learning_items
      where user_id is null
        and category = ${item.category}
        and title = ${item.title}
      limit 1
    `;

    if (existing.length > 0) {
      skipped += 1;
      continue;
    }

    await sql`
      insert into public.learning_items (
        user_id,
        category,
        difficulty,
        title,
        prompt,
        options,
        correct_option_index,
        answer,
        tags
      )
      values (
        null,
        ${item.category},
        ${item.difficulty},
        ${item.title},
        ${item.prompt},
        ${item.options ? sql.json(item.options) : null},
        ${item.correct_option_index},
        ${item.answer},
        ${item.tags}
      )
    `;
    inserted += 1;
  }

  console.log(`Seed complete: ${inserted} inserted, ${skipped} already existed (${SEED_ITEMS.length} total).`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await sql.end({ timeout: 5 });
  });
