export const STT_TRANSCRIPT_MATCH_THRESHOLD = 0.6; // 60% expected word overlap required

const NUMBER_TO_WORD: Record<string, string> = {
  "0": "zero",
  "1": "one",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  "10": "ten",
  "11": "eleven",
  "12": "twelve",
  "13": "thirteen",
  "14": "fourteen",
  "15": "fifteen",
  "16": "sixteen",
  "17": "seventeen",
  "18": "eighteen",
  "19": "nineteen",
  "20": "twenty",
};

export interface TranscriptComparisonResult {
  passed: boolean;
  overlapRatio: number;
  matchedWords: number;
  expectedWords: number;
  threshold: number;
}

export function normalizeTranscriptTokens(text: string): string[] {
  const cleaned = text.trim().toLowerCase();
  if (!cleaned) return [];

  const matches = cleaned.match(/[\p{L}\p{N}]+/gu) ?? [];
  return matches.map((token) => NUMBER_TO_WORD[token] ?? token);
}

/**
 * Computes word overlap (recall of expected spoken tokens, allowing common
 * number formatting differences like "10" vs "ten") against expectedText.
 */
export function compareTranscript(
  expectedText: string | null | undefined,
  receivedTranscript: string | null | undefined,
  threshold = STT_TRANSCRIPT_MATCH_THRESHOLD,
): TranscriptComparisonResult {
  const receivedTokens = normalizeTranscriptTokens(receivedTranscript ?? "");
  const expectedTokens = normalizeTranscriptTokens(expectedText ?? "");

  if (receivedTokens.length === 0) {
    return {
      passed: false,
      overlapRatio: 0,
      matchedWords: 0,
      expectedWords: expectedTokens.length,
      threshold,
    };
  }

  if (expectedTokens.length === 0) {
    return {
      passed: true,
      overlapRatio: 1,
      matchedWords: receivedTokens.length,
      expectedWords: 0,
      threshold,
    };
  }

  const receivedCounts = new Map<string, number>();
  for (const token of receivedTokens) {
    receivedCounts.set(token, (receivedCounts.get(token) ?? 0) + 1);
  }

  let matchedWords = 0;
  for (const token of expectedTokens) {
    const remaining = receivedCounts.get(token) ?? 0;
    if (remaining > 0) {
      matchedWords += 1;
      receivedCounts.set(token, remaining - 1);
    }
  }

  const overlapRatio = Number(
    (matchedWords / expectedTokens.length).toFixed(4),
  );
  const precisionRatio = matchedWords / receivedTokens.length;

  // Guard against wildly verbose garbage stuffing every short stopword
  const excessivelyNoisy =
    receivedTokens.length > Math.max(40, expectedTokens.length * 4) &&
    precisionRatio < 0.15;

  return {
    passed: !excessivelyNoisy && overlapRatio >= threshold,
    overlapRatio,
    matchedWords,
    expectedWords: expectedTokens.length,
    threshold,
  };
}
