// ElevenLabs, the service that reads a voice text aloud: what is asked of it, and what its response means.
//
// Errors carry no text of the service or of the connection: either can hold the key or the voice.

import { NarrationError } from '../narration-error.ts';
import { type TokenTime, tokensOf } from '../voice-text.ts';
import type { Recording } from './take.ts';

const API = 'https://api.elevenlabs.io/v1';
const OUTPUT_FORMAT = 'mp3_44100_128';
const DEFAULT_MODEL = 'eleven_v4';

/** How long a response may take, up to the end of its body. */
const DEADLINE_MS = 120_000;

/** What it takes to have ElevenLabs read in one voice. */
export type ServiceAccess = { apiKey: string; voiceId: string; model: string };

/** A section's voice text, with those of its neighbors, which guide how it is read but are not spoken. */
export type VoiceTextWithContext = { sectionName: string; text: string; previousText?: string; nextText?: string };

/** The body of a successful response, before anything in it is checked. */
type ServiceResponse = { audio_base64?: unknown; alignment?: unknown };

/** An entry of the alignment: usually one character, and when it is spoken, in seconds. */
type TimedCharacter = { text: string; start: number; end: number };

type TimedToken = { text: string; time: TokenTime };

export class MissingVariableError extends NarrationError {
  override name = 'MissingVariableError';

  constructor(readonly variable: string) {
    super(`set ${variable} in the environment to record with ElevenLabs`);
  }
}

/** A section could not be recorded. */
class SectionRecordingError extends NarrationError {
  constructor(readonly sectionName: string, reason: string) {
    super(`section "${sectionName}": ${reason}`);
  }
}

/** No whole response came. */
export class TransportError extends SectionRecordingError {
  override name = 'TransportError';
}

export class HttpStatusError extends SectionRecordingError {
  override name = 'HttpStatusError';

  constructor(sectionName: string, readonly status: number, readonly code?: string) {
    super(sectionName, `ElevenLabs answered with HTTP status ${status}${code ? ` (${code})` : ''}`);
  }
}

export class MissingTimingError extends SectionRecordingError {
  override name = 'MissingTimingError';

  constructor(sectionName: string) {
    super(sectionName, 'ElevenLabs sent no alignment: this model returned no timing, which a take needs');
  }
}

export class InvalidResponseError extends SectionRecordingError {
  override name = 'InvalidResponseError';
}

export function serviceAccessFrom(environment: Record<string, string | undefined>): ServiceAccess {
  const required = (variable: string) => {
    const value = environment[variable]?.trim();

    if (!value) throw new MissingVariableError(variable);

    return value;
  };

  return {
    apiKey: required('ELEVENLABS_API_KEY'),
    voiceId: required('ELEVENLABS_VOICE_ID'),
    model: environment.ELEVENLABS_MODEL?.trim() || DEFAULT_MODEL,
  };
}

export async function recordWithElevenLabs(voiceText: VoiceTextWithContext, access: ServiceAccess): Promise<Recording> {
  return recordingFrom(await send(voiceText, access), voiceText);
}

export function requestFor({ text, previousText, nextText }: VoiceTextWithContext, { apiKey, voiceId, model }: ServiceAccess): Request {
  const url = `${API}/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=${OUTPUT_FORMAT}`;

  return new Request(url, {
    method: 'POST',
    // A redirect would take the key along to another host.
    redirect: 'error',
    headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: model, previous_text: previousText, next_text: nextText }),
  });
}

/** Reads the body of a successful response to a voice text. */
export function recordingFrom(body: string, { sectionName, text }: VoiceTextWithContext): Recording {
  const { audio_base64: sound, alignment }: ServiceResponse = parseJson(body, sectionName) ?? {};

  if (!alignment) throw new MissingTimingError(sectionName);
  if (typeof sound !== 'string') throw new InvalidResponseError(sectionName, 'ElevenLabs sent no audio_base64');

  const timedTokens = timedTokensOf(timedCharactersOf(alignment, sectionName));
  refuseOtherTokens(timedTokens, text, sectionName);

  return { text, tokenTimes: timedTokens.map(({ time }) => time), mp3Bytes: Buffer.from(sound, 'base64') };
}

/** Sends a voice text; the body of the response when its status is a success. */
async function send(voiceText: VoiceTextWithContext, access: ServiceAccess): Promise<string> {
  const { sectionName } = voiceText;
  const { status, body } = await fetchWhole(sectionName, () => requestFor(voiceText, access));

  if (status !== 200) throw new HttpStatusError(sectionName, status, machineCodeOf(body));

  return body;
}

/** Makes and sends a request, and reads its response to the end. */
async function fetchWhole(sectionName: string, makeRequest: () => Request): Promise<{ status: number; body: string }> {
  const deadline = AbortSignal.timeout(DEADLINE_MS);

  try {
    const response = await fetch(makeRequest(), { signal: deadline });

    return { status: response.status, body: await response.text() };
  } catch {
    // Not even as a cause is the caught error kept: it can quote the key, and holds the address, which names the voice.
    throw new TransportError(
      sectionName,
      deadline.aborted
        ? `ElevenLabs did not respond in full within ${DEADLINE_MS / 1000} seconds`
        : 'the request to ElevenLabs failed: check the connection and the ELEVENLABS_ variables',
    );
  }
}

/** The service's own name for what went wrong, when it is a plain word that can hold no secret. */
function machineCodeOf(body: string): string | undefined {
  try {
    const { detail } = JSON.parse(body);

    return [detail.code, detail.status].find((code) => typeof code === 'string' && /^[a-z_]+$/.test(code));
  } catch {
    return undefined;
  }
}

function parseJson(body: string, sectionName: string) {
  try {
    return JSON.parse(body);
  } catch {
    throw new InvalidResponseError(sectionName, 'the response of ElevenLabs is not JSON');
  }
}

/** The entries of an alignment, once its lists are known to belong together and its times to run forward. */
function timedCharactersOf(alignment: object, sectionName: string): TimedCharacter[] {
  const refuse = (problem: string) => new InvalidResponseError(sectionName, `the alignment of ElevenLabs is unusable: ${problem}`);

  const {
    characters,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  } = alignment as Record<string, unknown>;

  if (!Array.isArray(characters) || !Array.isArray(starts) || !Array.isArray(ends)) {
    throw refuse('it is not three lists of characters, starts and ends');
  }

  if (starts.length !== characters.length || ends.length !== characters.length) {
    throw refuse(`it has ${characters.length} characters, ${starts.length} starts and ${ends.length} ends`);
  }

  return characters.map((text, index) => {
    const [start, end] = [starts[index], ends[index]];

    if (typeof text !== 'string') throw refuse(`character ${index} is not a string`);
    if (![start, end].every((time) => Number.isFinite(time) && time >= 0)) throw refuse(`character ${index} lacks a start or an end in seconds`);
    if (index > 0 && start < starts[index - 1]) throw refuse(`character ${index} starts before the one before it`);
    if (end < start) throw refuse(`character ${index} ends before it starts`);

    return { text, start, end };
  });
}

/** Joins characters into tokens, each timed from its first character's start to its last one's end. */
function timedTokensOf(characters: TimedCharacter[]): TimedToken[] {
  const tokens: TimedToken[] = [];
  let token: TimedToken | null = null;

  for (const { text, start, end } of characters) {
    for (const character of text) {
      if (/\s/.test(character)) {
        token = null;
        continue;
      }

      if (token === null) {
        token = { text: '', time: [milliseconds(start), 0] };
        tokens.push(token);
      }

      token.text += character;
      token.time[1] = milliseconds(end);
    }
  }

  return tokens;
}

/** The service may space a text otherwise, or compose its accents, but must have timed the same tokens. */
function refuseOtherTokens(timedTokens: TimedToken[], text: string, sectionName: string) {
  const timed = timedTokens.map((token) => token.text.normalize('NFC'));
  const sent = tokensOf(text).map((token) => token.normalize('NFC'));
  const length = Math.max(timed.length, sent.length);

  for (let index = 0; index < length; index++) {
    if (timed[index] !== sent[index]) {
      throw new InvalidResponseError(sectionName, `ElevenLabs timed other text than was sent, from token ${index} on`);
    }
  }
}

function milliseconds(seconds: number): number {
  return Math.round(seconds * 1000);
}
