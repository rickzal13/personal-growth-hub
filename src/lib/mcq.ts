/**
 * Strips leading "Correct: B. " / "Correct answer: C - " prefixes from MCQ explanations
 * so explanations stay accurate regardless of option order.
 */
export function stripOptionLetterPrefix(answer: string): string {
  return answer
    .trim()
    .replace(/^correct(?:\s+(?:answer|option))?\s*[:\-–]\s*[A-D]\s*[.):\-–]?\s*/i, '')
    .trim();
}

/**
 * Randomly shuffles 4 MCQ options (Fisher-Yates) while keeping
 * correctOptionIndex pointing at the exact same winning option text.
 */
export function shuffleMcqOptions(
  options: string[],
  correctOptionIndex: number,
  rng: () => number = Math.random
): { options: string[]; correctOptionIndex: number } {
  if (
    options.length <= 1 ||
    correctOptionIndex < 0 ||
    correctOptionIndex >= options.length
  ) {
    return { options: [...options], correctOptionIndex };
  }

  const tagged = options.map((text, idx) => ({
    text,
    isCorrect: idx === correctOptionIndex,
  }));

  for (let i = tagged.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }

  return {
    options: tagged.map((entry) => entry.text),
    correctOptionIndex: tagged.findIndex((entry) => entry.isCorrect),
  };
}
