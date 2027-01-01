import { describe, expect, it } from 'vitest';
import { assertBuyerCopy } from './jargon';

describe('assertBuyerCopy', () => {
  it('rejects banned buyer jargon', () => {
    expect(() => assertBuyerCopy(['Pay the webhook'])).toThrow(/webhook/);
    expect(() => assertBuyerCopy(['First payment due now'])).not.toThrow();
  });

  it('rejects LLM, D1, schema, token, and prompt in buyer labels', () => {
    expect(() => assertBuyerCopy(['Ask the LLM'])).toThrow(/LLM/i);
    expect(() => assertBuyerCopy(['Stored in D1'])).toThrow(/D1/);
    expect(() => assertBuyerCopy(['Database schema'])).toThrow(/schema/i);
    expect(() => assertBuyerCopy(['Token usage'])).toThrow(/token/i);
    expect(() => assertBuyerCopy(['Write a prompt'])).toThrow(/prompt/i);
  });
});
