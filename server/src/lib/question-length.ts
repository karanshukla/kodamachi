/** `message.maxLength` in the question lexicons, which count UTF-8 bytes. */
export const MAX_QUESTION_BYTES = 500;

const ELLIPSIS = "…";

export function fitsQuestionRecord(message: string): boolean {
  return Buffer.byteLength(message) <= MAX_QUESTION_BYTES;
}

/**
 * @see [question-length.test.ts](../tests/question-length.test.ts) — "never
 * splits a character".
 */
export function shortenToQuestionRecord(message: string): string {
  if (fitsQuestionRecord(message)) return message;
  const room = MAX_QUESTION_BYTES - Buffer.byteLength(ELLIPSIS);
  // `stream` holds back a character cut off at the end instead of replacing it.
  const kept = new TextDecoder().decode(Buffer.from(message).subarray(0, room), { stream: true });
  return kept + ELLIPSIS;
}
