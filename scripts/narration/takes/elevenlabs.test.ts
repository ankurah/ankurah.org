import { afterEach, beforeEach, describe, expect, type Mock, spyOn, test } from 'bun:test';

import {
  HttpStatusError,
  InvalidResponseError,
  MissingTimingError,
  MissingVariableError,
  recordingFrom,
  recordWithElevenLabs,
  requestFor,
  serviceAccessFrom,
  TransportError,
  type VoiceTextWithContext,
} from './elevenlabs.ts';

const ACCESS = { apiKey: 'test/key', voiceId: 'test/voice', model: 'test-model' };
const SECRETS = [ACCESS.apiKey, ACCESS.voiceId].flatMap((secret) => [secret, encodeURIComponent(secret)]);
const ECHO = SECRETS.join(' ');

// How long a server on this machine may take to answer, when the machine has much else to do.
const SERVER_LIMIT_MS = 30_000;

const realFetch = globalThis.fetch;

const VOICE_TEXT: VoiceTextWithContext = { sectionName: 'why', text: 'Why now' };

/** The body of a response in which character n is spoken from n tenths of a second to 50 ms later. */
function bodyFor(characters: string[], alignmentChanges: object = {}) {
  const alignment = {
    characters,
    character_start_times_seconds: characters.map((_, index) => index / 10),
    character_end_times_seconds: characters.map((_, index) => index / 10 + 0.05),
    ...alignmentChanges,
  };

  return JSON.stringify({ audio_base64: 'c291bmQ=', alignment });
}

function recordingOf(characters: string[], text: string) {
  return recordingFrom(bodyFor(characters), { sectionName: 'opening', text });
}

function expectNoSecret(error: Error) {
  const shown = Bun.inspect(error) + JSON.stringify(error) + String(error.cause);

  for (const secret of SECRETS) expect(shown).not.toContain(secret);
}

describe('access', () => {
  test('is a key, a voice and a model from the environment', () => {
    const environment = { ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v', ELEVENLABS_MODEL: 'm' };

    expect(serviceAccessFrom(environment)).toEqual({ apiKey: 'k', voiceId: 'v', model: 'm' });
  });

  test.each([undefined, ''])('with a model that is %p uses eleven_v4', (model) => {
    expect(serviceAccessFrom({ ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v', ELEVENLABS_MODEL: model }).model).toBe('eleven_v4');
  });

  test.each(['ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID'])('without %s, or with a blank one, is refused by its name', (variable) => {
    const environment = { ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v' };

    for (const value of [undefined, ' ']) {
      expect(() => serviceAccessFrom({ ...environment, [variable]: value })).toThrow(MissingVariableError);
      expect(() => serviceAccessFrom({ ...environment, [variable]: value })).toThrow(variable);
    }
  });
});

describe('a request', () => {
  test('asks for a timed MP3 of the text in the voice, with the texts around it', async () => {
    const request = requestFor({ ...VOICE_TEXT, previousText: 'Before', nextText: 'After' }, ACCESS);

    expect(request.method).toBe('POST');
    expect(request.url).toBe('https://api.elevenlabs.io/v1/text-to-speech/test%2Fvoice/with-timestamps?output_format=mp3_44100_128');
    expect(request.headers.get('xi-api-key')).toBe('test/key');
    expect(request.headers.get('content-type')).toBe('application/json');
    expect(await request.json()).toEqual({ text: 'Why now', model_id: 'test-model', previous_text: 'Before', next_text: 'After' });
  });

  test('for a text with nothing around it names no context', async () => {
    expect(await requestFor(VOICE_TEXT, ACCESS).json()).toEqual({ text: 'Why now', model_id: 'test-model' });
  });
});

describe('a response', () => {
  test('gives the sound, and each token the time from its first character’s start to its last one’s end', () => {
    const text = 'In oh point ten.\n\nIn it';

    expect(recordingOf([...text], text)).toEqual({
      text,
      mp3Bytes: Buffer.from('sound'),
      tokenTimes: [[0, 150], [300, 450], [600, 1050], [1200, 1550], [1800, 1950], [2100, 2250]],
    });
  });

  test('has its times rounded to whole milliseconds', () => {
    const times = { character_start_times_seconds: [0.1006, 1, 1, 1, 1, 1, 1], character_end_times_seconds: [1, 1, 1.2344, 1, 1, 1, 1.5] };

    expect(recordingFrom(bodyFor([...'Why now'], times), VOICE_TEXT).tokenTimes).toEqual([[101, 1234], [1000, 1500]]);
  });

  test('may time characters that overlap', () => {
    const times = { character_end_times_seconds: [0.5, 0.5, 0.5, 0.5, 0.5, 0.6, 0.7] };

    expect(recordingFrom(bodyFor([...'Why now'], times), VOICE_TEXT).tokenTimes).toEqual([[0, 500], [400, 700]]);
  });

  test('may space the text otherwise: the text sent is kept, and the times follow the characters returned', () => {
    expect(recordingOf([...' a  b'], 'a\n\nb')).toMatchObject({ text: 'a\n\nb', tokenTimes: [[100, 150], [400, 450]] });
  });

  test.each([
    ['composed, where it was sent decomposed', ['\u00e9', ' ', 'a'], 'e\u0301 a', [[0, 50], [200, 250]]],
    ['decomposed, where it was sent composed', ['e', '\u0301', ' ', 'a'], '\u00e9 a', [[0, 150], [300, 350]]],
  ])('may give an accent %s', (_, characters, text, tokenTimes) => {
    expect(recordingOf(characters, text)).toMatchObject({ text, tokenTimes });
  });

  test('may list several characters, or a whole emoji, as one entry', () => {
    expect(recordingOf(['🎧', ' on', ' a', 'ir'], '🎧 on air').tokenTimes).toEqual([[0, 50], [100, 150], [200, 350]]);
  });

  test.each([['null', null], ['missing', undefined]])('whose alignment is %s is refused, saying that the model returned no timing', (_, alignment) => {
    const read = () => recordingFrom(JSON.stringify({ audio_base64: 'c291bmQ=', alignment }), VOICE_TEXT);

    expect(read).toThrow(MissingTimingError);
    expect(read).toThrow('section "why": ElevenLabs sent no alignment: this model returned no timing, which a take needs');
  });

  test.each([
    ['times another word', bodyFor([...'Why not']), 'timed other text than was sent, from token 1 on'],
    ['times only part of the text', bodyFor([...'Why']), 'timed other text than was sent, from token 1 on'],
    ['times more than the text', bodyFor([...'Why now then']), 'timed other text than was sent, from token 2 on'],
    ['runs two tokens together', bodyFor([...'Whynow']), 'timed other text than was sent, from token 0 on'],
    ['echoes its request in place of the text', bodyFor([...ECHO]), 'timed other text than was sent, from token 0 on'],
    ['lists a character that is no string', bodyFor([...'Why now'], { characters: ['W', 'h', 1, ' ', 'n', 'o', 'w'] }), 'character 2 is not a string'],
    ['has a start that is null', bodyFor([...'Why now'], { character_start_times_seconds: [0, 0, null, 0, 0, 0, 0] }), 'character 2 lacks a start or an end in seconds'],
    ['has a time that is text', bodyFor([...'Why now'], { character_start_times_seconds: [0, ECHO, 0, 0, 0, 0, 0] }), 'character 1 lacks a start or an end in seconds'],
    ['has a negative time', bodyFor([...'Why now'], { character_start_times_seconds: [-0.1, 0, 0, 0, 0, 0, 0] }), 'character 0 lacks a start or an end in seconds'],
    ['has a start before the one before it', bodyFor([...'Why now'], { character_start_times_seconds: [0, 0.03, 0.02, 0.1, 0.1, 0.1, 0.1] }), 'character 2 starts before the one before it'],
    ['has an end before its start', bodyFor([...'Why now'], { character_end_times_seconds: [1, 0.05, 1, 1, 1, 1, 1] }), 'character 1 ends before it starts'],
    ['has too few ends', bodyFor([...'Why now'], { character_end_times_seconds: [1, 1, 1, 1, 1, 1] }), 'it has 7 characters, 7 starts and 6 ends'],
    ['has too many starts', bodyFor([...'Why now'], { character_start_times_seconds: [0, 0, 0, 0, 0, 0, 0, 0] }), 'it has 7 characters, 8 starts and 7 ends'],
    ['lacks a list of times', bodyFor([...'Why now'], { character_end_times_seconds: ECHO }), 'it is not three lists'],
    ['has text for an alignment', JSON.stringify({ audio_base64: '', alignment: ECHO }), 'it is not three lists'],
    ['has no sound', JSON.stringify({ alignment: { note: ECHO } }), 'ElevenLabs sent no audio_base64'],
    ['is not JSON', ECHO, 'is not JSON'],
  ])('that %s is refused, naming the section, and shows nothing of what the service sent', (_, body, reason) => {
    let error: Error | undefined;

    try {
      recordingFrom(body, VOICE_TEXT);
    } catch (thrown) {
      error = thrown as Error;
    }

    expect(error).toBeInstanceOf(InvalidResponseError);
    expect(error!.message).toStartWith('section "why": ');
    expect(error!.message).toContain(reason);
    expectNoSecret(error!);
  });
});

describe('recording', () => {
  const DEADLINE_PASSED = 'section "why": ElevenLabs did not respond in full within 120 seconds';
  const FAILED = 'section "why": the request to ElevenLabs failed: check the connection and the ELEVENLABS_ variables';

  let fetchSpy: Mock<typeof fetch>;

  function respondWith(respond: () => Response | Promise<Response>) {
    fetchSpy.mockImplementation((async () => respond()) as unknown as typeof fetch);
  }

  async function failureOf(access = ACCESS): Promise<Error> {
    const error = await recordWithElevenLabs(VOICE_TEXT, access).then(() => new Error('it was recorded'), (error) => error);
    expectNoSecret(error);

    return error;
  }

  beforeEach(() => {
    fetchSpy = spyOn(globalThis, 'fetch');
    respondWith(() => Promise.reject(new Error('no network in tests')));
  });

  afterEach(() => fetchSpy.mockRestore());

  test('sends the voice text with its context, key and model, and reads the response', async () => {
    const body = bodyFor([...VOICE_TEXT.text]);
    const voiceText = { ...VOICE_TEXT, previousText: 'Before', nextText: 'After' };
    respondWith(() => new Response(body));

    expect(await recordWithElevenLabs(voiceText, ACCESS)).toEqual(recordingFrom(body, voiceText));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const request = fetchSpy.mock.calls[0][0] as Request;

    expect(request.method).toBe('POST');
    expect(request.url).toBe(requestFor(voiceText, ACCESS).url);
    expect(request.headers.get('xi-api-key')).toBe('test/key');
    expect(await request.json()).toEqual({ text: 'Why now', model_id: 'test-model', previous_text: 'Before', next_text: 'After' });
  });

  test.each([
    ['code', { code: 'quota_exceeded', status: ECHO, message: ECHO }],
    ['status', { code: ECHO, status: 'quota_exceeded', message: ECHO }],
  ])('answered with an error status names it and the service’s own code, given as the detail’s %s', async (_, detail) => {
    respondWith(() => Response.json({ detail }, { status: 401 }));
    const error = await failureOf();

    expect(error).toBeInstanceOf(HttpStatusError);
    expect(error.message).toBe('section "why": ElevenLabs answered with HTTP status 401 (quota_exceeded)');
  });

  test.each([
    ['is text of another form', JSON.stringify({ detail: { code: `no ${ECHO}`, status: 'Invalid-Key 1' } })],
    ['is missing', JSON.stringify({ detail: ECHO })],
    ['stands in no JSON', ECHO],
  ])('answered with an error status whose code %s names the status alone', async (_, body) => {
    respondWith(() => new Response(body, { status: 500 }));

    expect((await failureOf()).message).toBe('section "why": ElevenLabs answered with HTTP status 500');
  });

  test('that cannot connect fails with a fixed message', async () => {
    respondWith(() => Promise.reject(Object.assign(new Error(`cannot send ${ECHO}`), { path: ECHO })));
    const error = await failureOf();

    expect(error).toBeInstanceOf(TransportError);
    expect(error.message).toBe(FAILED);
  });

  test('that loses the connection in the middle of the response fails in the same way', async () => {
    const cutOff = () => new ReadableStream({ start: (controller) => controller.error(new Error(ECHO)) });
    respondWith(() => new Response(cutOff()));
    const error = await failureOf();

    expect(error).toBeInstanceOf(TransportError);
    expect(error.message).toBe(FAILED);
  });

  test('with a key that no header can hold fails in the same way', async () => {
    const error = await failureOf({ ...ACCESS, apiKey: 'test/key\nsecond line' });

    expect(error).toBeInstanceOf(TransportError);
    expect(error.message).toBe(FAILED);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('gives up after 120 seconds, also when the response has begun', async () => {
    const deadline = new AbortController();
    const timeoutSpy = spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);

    // Nothing is asked of a source without a buffer until the body is being read, and then the deadline passes.
    const passDeadlineOnceRead = (signal: AbortSignal) => new ReadableStream({
      start: (controller) => signal.addEventListener('abort', () => controller.error(signal.reason)),
      pull: () => deadline.abort(),
    }, { highWaterMark: 0 });

    fetchSpy.mockImplementation((async (_: Request, { signal }: { signal: AbortSignal }) => new Response(passDeadlineOnceRead(signal))) as unknown as typeof fetch);

    try {
      const error = await failureOf();

      expect(error).toBeInstanceOf(TransportError);
      expect(error.message).toBe(DEADLINE_PASSED);
      expect(timeoutSpy.mock.calls).toEqual([[120_000]]);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  test('does not follow a redirect, which would take the key along', async () => {
    const requestedPaths: string[] = [];

    const server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch(request) {
        const { pathname } = new URL(request.url);
        requestedPaths.push(pathname);

        return pathname === '/start' ? Response.redirect('/elsewhere', 307) : new Response(bodyFor([...VOICE_TEXT.text]));
      },
    });

    // The request meant for ElevenLabs goes to that server, with everything about it but its address and text.
    fetchSpy.mockImplementation((({ method, headers, redirect }: Request, init: RequestInit) =>
      realFetch(new URL('/start', server.url), { method, headers, redirect, ...init })) as typeof fetch);

    try {
      const error = await failureOf();

      expect(error).toBeInstanceOf(TransportError);
      expect(error.message).toBe(FAILED);
      expect(requestedPaths).toEqual(['/start']);
    } finally {
      server.stop(true);
    }
  }, SERVER_LIMIT_MS);
});
