import { describe, expect, it } from 'vitest';
import { subject } from '../src/korean';

describe('subject', () => {
  it('받침에 맞춰 이/가를 붙인다', () => {
    expect(subject('유나은')).toBe('유나은이');
    expect(subject('도하나')).toBe('도하나가');
  });

  it('한글로 끝나지 않으면 둘 다 적는다', () => {
    expect(subject('Luna')).toBe('Luna이(가)');
  });
});
