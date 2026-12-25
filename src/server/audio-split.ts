import { ALL_FORMATS, BufferSource, BufferTarget, EncodedAudioPacketSource, EncodedPacketSink, Input, Mp4OutputFormat, Output, WebMOutputFormat } from 'mediabunny';

export interface AudioPart { data: Buffer; type: string }

const PART_SEC = 5 * 60;
/** Части слегка перекрываются, чтобы слово или число на стыке не разрезалось пополам. */
const OVERLAP_SEC = 2;

/**
 * Делит длинную запись на части по 5 минут без перекодирования: на файлах в полчаса OpenAI часто отвечает
 * ошибкой, а файлы больше 25 МБ не принимает. Короткие и нераспознанные форматы возвращаются целиком.
 */
export async function splitAudio(data: Buffer, type: string): Promise<AudioPart[]> {
  const whole = [{ data, type }];
  try {
    const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(new Uint8Array(data)) });
    const track = await input.getPrimaryAudioTrack();
    const codec = track?.codec;
    if (!track || !codec) return whole;
    const duration = await track.computeDuration();
    if (duration < PART_SEC * 1.5) return whole;
    const decoderConfig = (await track.getDecoderConfig()) ?? undefined;
    const webm = codec === 'opus' || codec === 'vorbis';
    const sink = new EncodedPacketSink(track);
    const parts: AudioPart[] = [];
    for (let from = 0; from < duration - 1; from += PART_SEC) {
      const start = Math.max(0, from - OVERLAP_SEC);
      const end = from + PART_SEC;
      const target = new BufferTarget();
      const output = new Output({ format: webm ? new WebMOutputFormat() : new Mp4OutputFormat(), target });
      const source = new EncodedAudioPacketSource(codec);
      output.addAudioTrack(source);
      await output.start();
      const first = (await sink.getPacket(start)) ?? (await sink.getFirstPacket());
      let count = 0;
      for (let p = first; p && p.timestamp < end; p = await sink.getNextPacket(p)) {
        await source.add(p.clone({ timestamp: Math.max(0, p.timestamp - (first?.timestamp ?? 0)) }), count++ ? undefined : { decoderConfig });
      }
      if (!count) {
        await output.cancel();
        continue;
      }
      await output.finalize();
      if (target.buffer) parts.push({ data: Buffer.from(target.buffer), type: webm ? 'audio/webm' : 'audio/m4a' });
    }
    return parts.length ? parts : whole;
  } catch (e) {
    console.error('[audio] split failed', (e as Error).message);
    return whole;
  }
}
