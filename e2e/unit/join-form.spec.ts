import { test, expect } from '@playwright/test';
import { parseRoomCode } from '../../lib/join-form';

test('parseRoomCode accepts codes and invite links', () => {
  for (const input of ['ABC234', 'abc234', ' ABC 234 ', 'ABC-234', 'https://example.com/room/abc234', 'example.com/room/ABC234?x=1', 'Join us: https://example.com/room/ABC234']) {
    expect(parseRoomCode(input), input).toBe('ABC234');
  }
  expect(parseRoomCode('ab')).toBe('AB');
  expect(parseRoomCode('ABC2345')).toBe('ABC234');
  expect(parseRoomCode('https://example.com/')).toBe('');
});
