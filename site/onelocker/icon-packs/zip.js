// The small part of the ZIP format an icon pack needs, on the browser's own compression streams.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Lookup table for CRC-32, the checksum ZIP stores for every file.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;

  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }

  return c >>> 0;
});

/** Computes the CRC-32 of a file's uncompressed bytes. */
function crc32(data) {
  let c = 0xffffffff;

  for (const byte of data) {
    c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  }

  return (c ^ 0xffffffff) >>> 0;
}

/** Reads a whole stream, failing once it grows past the limit, so a compression bomb is never expanded in full. */
async function collect(stream, limit) {
  const reader = stream.getReader();
  const chunks = [];
  let length = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    length += value.length;

    if (length > limit) {
      await reader.cancel();

      throw new RangeError("Too large.");
    }

    chunks.push(value);
  }

  // Join the chunks into one array.
  const result = new Uint8Array(length);
  let offset = 0;

  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }

  return result;
}

/** Runs bytes through a compression or decompression stream. */
function transform(data, stream, limit = Infinity) {
  return collect(new Blob([data]).stream().pipeThrough(stream), limit);
}

/**
 * Builds an archive from [{ name, data }], in order.
 * A ZIP file is each file's local header and data, then a central directory listing them all, then an end record.
 */
export async function writeZip(files) {
  // ZIP stores timestamps in the old MS-DOS packed format.
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const directory = [];
  let offset = 0;

  for (const { name, data } of files) {
    const nameBytes = encoder.encode(name);
    const compressed = await transform(data, new CompressionStream("deflate-raw"));
    const crc = crc32(data);

    // Local header: signature, version, UTF-8 name flag, deflate method, timestamp, checksum and sizes.
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 8, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, compressed.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);

    // Central directory entry: the same details, plus where the local header starts.
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(10, 8, true);
    central.setUint16(12, time, true);
    central.setUint16(14, date, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, compressed.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint32(42, offset, true);

    parts.push(local, nameBytes, compressed);
    directory.push(central, nameBytes);
    offset += 30 + nameBytes.length + compressed.length;
  }

  // End record: how many entries there are, and where the central directory is.
  const directorySize = directory.reduce((size, part) => size + part.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);

  return new Uint8Array(await new Blob([...parts, ...directory, end]).arrayBuffer());
}

/**
 * Lists an archive's entries by name, without decompressing anything.
 * Each entry's read(limit) returns its content, refusing anything longer than the limit.
 */
export function readZip(bytes, maxEntries) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;

  // The end record is last, but may be followed by a comment of up to 64 KB, so search backwards for it.
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }

  if (end < 0) {
    throw new Error("Not a ZIP archive.");
  }

  const count = view.getUint16(end + 10, true);

  if (count > maxEntries) {
    throw new RangeError("Too many entries.");
  }

  let position = view.getUint32(end + 16, true);
  const entries = new Map();

  for (let i = 0; i < count; i++) {
    if (view.getUint32(position, true) !== 0x02014b50) {
      throw new Error("Damaged ZIP directory.");
    }

    const flags = view.getUint16(position + 8, true);
    const method = view.getUint16(position + 10, true);
    const size = view.getUint32(position + 20, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    const local = view.getUint32(position + 42, true);
    const name = decoder.decode(bytes.subarray(position + 46, position + 46 + nameLength));

    // Move on to the next directory entry.
    position += 46 + nameLength + extraLength + commentLength;

    if (!entries.has(name)) {
      entries.set(name, {
        async read(limit) {
          // Only plain stored or deflated files are supported, not encrypted ones.
          if (flags & 1 || (method !== 0 && method !== 8)) {
            throw new Error("Unsupported compression.");
          }

          // The data follows the local header, whose name and extra field can differ in length from the directory's.
          const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
          const data = bytes.subarray(start, start + size);

          if (method === 8) {
            return transform(data, new DecompressionStream("deflate-raw"), limit);
          }

          if (data.length > limit) {
            throw new RangeError("Too large.");
          }

          return data.slice();
        }
      });
    }
  }

  return entries;
}
