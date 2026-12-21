import test from 'node:test';
import assert from 'node:assert/strict';
import { AiBrainRouter, BuiltInBrain, PERSONAS } from '../public/js/ai-brain.js';

test('BuiltInBrain generates DSA challenge and contextual hint', () => {
  const brain = new BuiltInBrain();
  const q = brain.generateReply({
    userText: 'Give me a DSA coding problem',
    personaId: 'interviewer',
    history: [{ role: 'assistant', content: PERSONAS.interviewer.greeting }],
  });
  assert.match(q, /Sliding Window|Rate Limiter|LRU|Graph/i);

  const hint = brain.generateReply({
    userText: 'I am stuck, give me a hint',
    personaId: 'interviewer',
    history: [],
  });
  assert.match(hint, /nudge:/i);
});

test('BuiltInBrain supports behavioral and assistant personas', () => {
  const brain = new BuiltInBrain();
  const behavioralReply = brain.generateReply({
    userText: 'We reduced latency by 40 percent after caching hot queries',
    personaId: 'behavioral',
    history: [{ role: 'assistant', content: 'Tell me more' }],
  });
  assert.match(behavioralReply, /quantified|impact|differently/i);

  const assistantReply = brain.generateReply({
    userText: 'How does your mic sensitivity work?',
    personaId: 'assistant',
    history: [],
  });
  assert.match(assistantReply, /bandpass|noise floor|interrupt/i);
});

test('AiBrainRouter falls back cleanly to built-in engine without external keys', async () => {
  const router = new AiBrainRouter();
  const res = await router.respond({
    userText: 'Let us try a system design question',
    provider: 'gemini',
    apiKey: '',
    personaId: 'interviewer',
  });
  assert.equal(res.providerUsed, 'built-in');
  assert.ok(res.reply.length > 20);
});
