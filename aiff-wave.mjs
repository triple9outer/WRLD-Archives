// The transport only inspects chunk headers; it never allocates using an advertised audio length.
export const AIFF_HEADER_LIMIT = 65536;
const WAVE_HEADER_SIZE = 44;

export function parseAIFF(header, fileSize) {
  if (!(header instanceof Uint8Array) || !Number.isSafeInteger(fileSize) || fileSize < 12 || header.length < 12) return null;
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const code = offset => String.fromCharCode(...header.subarray(offset, offset + 4));
  const form = code(8);
  if (code(0) !== 'FORM' || !['AIFF', 'AIFC'].includes(form)) return null;
  let pcm, sound;
  for (let offset = 12; offset + 8 <= Math.min(header.length, fileSize);) {
    const type = code(offset), length = view.getUint32(offset + 4), start = offset + 8;
    if (type === 'COMM') {
      const required = form === 'AIFC' ? 22 : 18;
      if (length < required || start + required > header.length) return null;
      const channels = view.getUint16(start), frames = view.getUint32(start + 2), bits = view.getUint16(start + 6);
      const exponent = view.getUint16(start + 8);
      const mantissa = view.getUint32(start + 10) * 2 ** 32 + view.getUint32(start + 14);
      const sampleRate = mantissa * 2 ** (exponent - 16383 - 63);
      const encoding = form === 'AIFC' ? code(start + 18) : 'NONE';
      const sampleBytes = bits / 8, frameBytes = channels * sampleBytes;
      if (!['NONE','twos','sowt'].includes(encoding) || ![8,16,24,32].includes(bits) || !channels ||
          !Number.isInteger(sampleRate) || sampleRate <= 0 || frameBytes > 65535 || sampleRate * frameBytes > 0xffffffff) return null;
      pcm = {channels, frames, bits, sampleRate, sampleBytes, frameBytes, littleEndian: encoding === 'sowt'};
    } else if (type === 'SSND') {
      if (length < 8 || start + 8 > header.length) return null;
      const padding = view.getUint32(start), dataOffset = start + 8 + padding;
      if (padding > length - 8 || dataOffset > fileSize) return null;
      sound = {dataOffset, available: Math.min(fileSize - dataOffset, length - 8 - padding)};
    }
    if (pcm && sound) break;
    offset = start + length + (length % 2);
  }
  if (!pcm || !sound) return null;
  // Some original session bounces contain placeholder sizes in COMM and SSND.
  const frames = Math.min(pcm.frames, Math.floor(sound.available / pcm.frameBytes));
  const dataBytes = frames * pcm.frameBytes, waveSize = WAVE_HEADER_SIZE + dataBytes + (dataBytes % 2);
  if (!frames || waveSize - 8 > 0xffffffff) return null;
  return {...pcm, frames, dataOffset: sound.dataOffset, dataBytes, waveSize};
}

export function waveHeader(format) {
  const header = new Uint8Array(WAVE_HEADER_SIZE), view = new DataView(header.buffer);
  const write = (offset, text) => header.set(Array.from(text, char => char.charCodeAt(0)), offset);
  write(0, 'RIFF'); view.setUint32(4, format.waveSize - 8, true); write(8, 'WAVE'); write(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, format.channels, true);
  view.setUint32(24, format.sampleRate, true); view.setUint32(28, format.sampleRate * format.frameBytes, true);
  view.setUint16(32, format.frameBytes, true); view.setUint16(34, format.bits, true); write(36, 'data');
  view.setUint32(40, format.dataBytes, true);
  return header;
}

export function swapPCM(bytes, format) {
  const width = format.sampleBytes;
  if (bytes.length % width) throw Error('Incomplete PCM sample');
  if (width === 1) {
    for (let i = 0; i < bytes.length; i++) bytes[i] ^= 128;
  } else if (!format.littleEndian) {
    for (let i = 0; i < bytes.length; i += width) {
      const last = i + width - 1;
      const first = bytes[i]; bytes[i] = bytes[last]; bytes[last] = first;
      if (width === 4) {
        const second = bytes[i + 1]; bytes[i + 1] = bytes[i + 2]; bytes[i + 2] = second;
      }
    }
  }
  return bytes;
}

// Maps an arbitrary WAV byte range to the smallest set of whole source samples required.
export function waveRange(format, start = 0, length = format.waveSize) {
  const end = start + length, width = format.sampleBytes;
  const from = Math.min(format.dataBytes, Math.max(0, start - WAVE_HEADER_SIZE));
  const to = Math.min(format.dataBytes, Math.max(0, end - WAVE_HEADER_SIZE));
  const aligned = from - (from % width);
  return {start, end, offset: format.dataOffset + aligned, length: to > from ? Math.ceil(to / width) * width - aligned : 0,
    trimStart: from - aligned, pcmLength: to - from};
}

// source contains only the aligned slice from waveRange(). Preserve backpressure and cancellation.
export function waveStream(format, range, source) {
  const reader = source?.getReader();
  let first = true, carry = new Uint8Array(), remaining = range.pcmLength, trim = range.trimStart;
  return new ReadableStream({
    async pull(controller) {
      try {
        if (first) {
          first = false;
          if (range.start < WAVE_HEADER_SIZE) {
            controller.enqueue(waveHeader(format).subarray(range.start, Math.min(range.end, WAVE_HEADER_SIZE)));
            return;
          }
        }
        while (remaining) {
          const {done, value} = await reader.read();
          if (done) throw Error('Truncated source PCM');
          let bytes = value;
          if (carry.length) {
            bytes = new Uint8Array(carry.length + value.length);
            bytes.set(carry); bytes.set(value, carry.length);
          }
          const n = bytes.length - (bytes.length % format.sampleBytes);
          carry = bytes.slice(n);
          if (!n) continue;
          const pcm = swapPCM(bytes.subarray(0, n), format);
          const output = pcm.subarray(trim, Math.min(n, trim + remaining));
          trim = Math.max(0, trim - n);
          if (!output.length) continue;
          remaining -= output.length; controller.enqueue(output); return;
        }
        if (format.dataBytes % 2 && range.end === format.waveSize) controller.enqueue(new Uint8Array(1));
        if (reader) await reader.cancel();
        controller.close();
      } catch (error) {
        if (reader) await reader.cancel(error).catch(() => {});
        controller.error(error);
      }
    },
    cancel(reason) { return reader?.cancel(reason); }
  });
}

export async function waveBlob(blob) {
  const header = new Uint8Array(await blob.slice(0, AIFF_HEADER_LIMIT).arrayBuffer());
  const format = parseAIFF(header, blob.size);
  if (!format) return null;
  const range = waveRange(format);
  return new Response(waveStream(format, range, blob.slice(range.offset, range.offset + range.length).stream()),
    {headers:{'Content-Type':'audio/wav'}}).blob();
}
