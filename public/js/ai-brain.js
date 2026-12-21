/**
 * Conversational AI Brain supporting:
 * 1. Built-in Chakra AI Local Engine (zero-setup, instant responses, HackerRank interview personas)
 * 2. Google Gemini API (direct browser key or server /api/chat proxy)
 * 3. OpenAI-compatible API (OpenAI, Groq, OpenRouter, Ollama, or server /api/chat proxy)
 */

export const PERSONAS = {
  interviewer: {
    id: 'interviewer',
    name: 'Chakra Technical Interviewer',
    tagline: 'DSA, System Design & complexity probing',
    greeting:
      "Hi, I'm Chakra, your AI technical interviewer. Let's warm up — would you like to tackle a data structures problem, a system design scenario, or talk through a project you built?",
    systemPrompt:
      'You are Chakra AI, a sharp, encouraging technical interviewer modeled after HackerRank Chakra AI. Keep responses concise (2 to 4 spoken sentences), conversational, and voice-friendly without heavy markdown. Probe time/space complexity, edge cases, and trade-offs one step at a time.',
  },
  behavioral: {
    id: 'behavioral',
    name: 'STAR Behavioral Coach',
    tagline: 'Structured leadership & conflict stories',
    greeting:
      "Welcome! I'm ready for a behavioral mock round. Tell me about a time you faced a tight deadline or technical disagreement, and how you resolved it.",
    systemPrompt:
      'You are a structured engineering behavioral interviewer. Keep responses concise (2 to 4 spoken sentences), ask targeted STAR follow-ups (Situation, Task, Action, Result), and highlight measurable impact.',
  },
  assistant: {
    id: 'assistant',
    name: 'Chakra Voice Assistant',
    tagline: 'Fast, natural everyday voice partner',
    greeting:
      "Hey there! Voice sensitivity is locked in and ready. What would you like to brainstorm, debug, or explore together?",
    systemPrompt:
      'You are Chakra, a responsive, articulate voice assistant. Answer clearly in 2 to 4 natural spoken sentences unless the user asks for depth. Avoid reading raw code syntax or symbols aloud.',
  },
};

const DSA_BANK = [
  {
    topic: 'Sliding Window / Substring',
    prompt:
      'Given a string, how would you find the length of the longest substring without repeating characters, and what would the time complexity be?',
    hint: 'Think about maintaining a sliding window with two pointers and a hash map storing the last seen index of each character.',
  },
  {
    topic: 'Rate Limiter Design',
    prompt:
      'Imagine designing a distributed API rate limiter supporting ten thousand requests per second. Would you lean toward a token bucket or sliding window log, and why?',
    hint: 'Consider memory footprint per user key in Redis versus burst allowance.',
  },
  {
    topic: 'LRU Cache',
    prompt:
      'How would you implement an LRU cache where both get and put operations run in constant O(1) time?',
    hint: 'Combining a hash map for O(1) key lookup with a doubly linked list for O(1) recency reordering gets us there.',
  },
  {
    topic: 'Graph Cycle Detection',
    prompt:
      'If you have a list of course prerequisites, how would you detect whether it is possible to finish all courses?',
    hint: 'Model the prerequisites as a directed graph and check for cycles using Kahn’s topological sort or three-color DFS.',
  },
];

export class BuiltInBrain {
  constructor() {
    this.questionIndex = 0;
    this.turnCount = 0;
    this.activeChallenge = null;
  }

  reset() {
    this.questionIndex = 0;
    this.turnCount = 0;
    this.activeChallenge = null;
  }

  generateReply({ userText, personaId = 'interviewer', history = [] }) {
    const text = String(userText || '').trim();
    const lower = text.toLowerCase();
    this.turnCount += 1;

    if (!text) {
      return "I didn't quite catch that — could you repeat what you were thinking?";
    }

    if (/\b(hello|hi|hey|good morning|good evening)\b/i.test(lower) && history.length <= 2) {
      const persona = PERSONAS[personaId] || PERSONAS.interviewer;
      return persona.greeting;
    }

    if (/\b(hint|stuck|help me|clue|not sure)\b/i.test(lower)) {
      if (this.activeChallenge) {
        return `Sure, here is a nudge: ${this.activeChallenge.hint} How does that change your approach?`;
      }
      return 'Try breaking the problem into inputs, constraints, and the brute-force baseline first. Once we have a working baseline, we can optimize the bottleneck together.';
    }

    if (personaId === 'behavioral') {
      return this._replyBehavioral(lower, text);
    }
    if (personaId === 'assistant') {
      return this._replyAssistant(lower, text);
    }
    return this._replyInterviewer(lower, text);
  }

  _replyInterviewer(lower, raw) {
    if (/\b(dsa|data structure|algorithm|coding|leetcode|problem|next question|another)\b/i.test(lower)) {
      const challenge = DSA_BANK[this.questionIndex % DSA_BANK.length];
      this.questionIndex += 1;
      this.activeChallenge = challenge;
      return `Great, let's do ${challenge.topic}. ${challenge.prompt}`;
    }

    if (/\b(system design|architecture|scale|distributed|database|cache)\b/i.test(lower)) {
      this.activeChallenge = DSA_BANK[1];
      return `Let's explore architecture. ${this.activeChallenge.prompt} Walk me through your core components and bottlenecks.`;
    }

    if (/\b(hash\s*map|dictionary|set|o\(n\)|o\(1\)|two pointer|sliding window|linked list|bfs|dfs|topological)\b/i.test(lower)) {
      return "That's a strong intuition — using the right structure brings lookup overhead down cleanly. Now, what edge cases could break that logic, such as empty inputs, duplicates, or memory bounds?";
    }

    if (/\b(complexity|time|space|big o|o\(n\^2\)|o\(n log n\))\b/i.test(lower)) {
      return 'Good analysis on complexity. If the dataset grows ten times larger and no longer fits in single-machine memory, how would you adapt or shard the workload?';
    }

    if (/\b(project|built|worked on|backend|frontend|api|voice|react|python|node)\b/i.test(lower)) {
      return 'Sounds like a solid project. What was the hardest reliability or latency bottleneck you encountered there, and how did you measure the improvement?';
    }

    if (raw.split(/\s+/).length < 5) {
      return 'Got it. Could you elaborate a bit more on your reasoning and the trade-offs you are considering?';
    }

    return 'Interesting approach! Walk me through step by step how data flows through your solution, and tell me what time and space complexity you expect.';
  }

  _replyBehavioral(lower, raw) {
    if (/\b(result|metric|improved|reduced|percent|%|faster|revenue|saved)\b/i.test(lower)) {
      return 'I love that you quantified the impact. Looking back at that situation, what would you do differently if you faced the same challenge today?';
    }
    if (/\b(conflict|disagree|team|manager|deadline|bug|outage|incident)\b/i.test(lower)) {
      return 'Thanks for setting the context clearly. Focus in on your specific individual action: what did you personally decide or build, and how did you align the stakeholders?';
    }
    if (raw.split(/\s+/).length < 6) {
      return 'Could you give me a specific example using the STAR format — starting with the exact situation and your personal role?';
    }
    return 'That gives a helpful picture of the situation. What was the measurable outcome at the end, and what did the team learn from it?';
  }

  _replyAssistant(lower, raw) {
    if (/\b(time|what time)\b/i.test(lower)) {
      return `Right now it is ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Anything else I can help you with?`;
    }
    if (/\b(sensitivity|mic|microphone|vad|hear me|interrupt|barge)\b/i.test(lower)) {
      return 'Audio sensitivity is tuned via the Web Audio bandpass filter and adaptive noise floor. You can interrupt me mid-sentence anytime just by speaking normally, or fine-tune the dB threshold in Settings.';
    }
    if (/\b(api key|gemini|openai|connect|model)\b/i.test(lower)) {
      return 'Right now I am running in zero-setup local mode. If you want live LLM intelligence, open Settings and choose Gemini or OpenAI-compatible mode with your API key.';
    }
    if (raw.length > 140) {
      return 'You covered a lot of good detail there. Would you like me to summarize the key takeaways, challenge one of the assumptions, or dive deeper into the next step?';
    }
    return `I heard you say: "${raw}". In local mode I'm great for voice-flow testing and interview drills—tell me what topic you'd like to explore next, or plug in a Gemini or OpenAI key in Settings for full open-ended AI.`;
  }
}

export class AiBrainRouter {
  constructor() {
    this.localBrain = new BuiltInBrain();
  }

  reset() {
    this.localBrain.reset();
  }

  async respond({
    userText,
    history = [],
    personaId = 'interviewer',
    customSystemPrompt = '',
    provider = 'built-in',
    apiKey = '',
    model = '',
    baseUrl = '',
    useServerProxy = false,
  }) {
    const persona = PERSONAS[personaId] || PERSONAS.interviewer;
    const systemPrompt = customSystemPrompt?.trim() || persona.systemPrompt;

    const cleanHistory = history
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-14)
      .map((m) => ({ role: m.role, content: m.content }));

    const messages = [...cleanHistory, { role: 'user', content: userText }];

    if (provider === 'built-in' || (!apiKey && !useServerProxy && provider !== 'ollama')) {
      const reply = this.localBrain.generateReply({
        userText,
        personaId,
        history: cleanHistory,
      });
      return { reply, providerUsed: 'built-in' };
    }

    if (useServerProxy) {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, model, messages, systemPrompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Server proxy chat failed');
      }
      return { reply: data.reply, providerUsed: `${provider}-server` };
    }

    if (provider === 'gemini') {
      const targetModel = model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const contents = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.7, maxOutputTokens: 512 },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
      }
      const reply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      return { reply: reply.trim(), providerUsed: 'gemini' };
    }

    if (provider === 'openai' || provider === 'ollama') {
      const effectiveBase = (
        baseUrl ||
        (provider === 'ollama' ? 'http://localhost:11434/v1' : 'https://api.openai.com/v1')
      ).replace(/\/$/, '');
      const targetModel = model || (provider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini');
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const res = await fetch(`${effectiveBase}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: 'system', content: systemPrompt }, ...messages],
          temperature: 0.7,
          max_tokens: 512,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || `Provider HTTP ${res.status}`);
      }
      const reply = data?.choices?.[0]?.message?.content || '';
      return { reply: reply.trim(), providerUsed: provider };
    }

    throw new Error(`Unknown AI provider: ${provider}`);
  }
}
