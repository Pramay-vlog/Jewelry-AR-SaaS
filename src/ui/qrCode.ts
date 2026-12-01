/**
 * Zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1–8)
 * for local-only desktop-to-mobile WebAR URL handoff without external QR image APIs.
 */

interface VersionSpec {
  version: number;
  size: number;
  dataCodewordsPerBlock: number;
  ecCodewordsPerBlock: number;
  blocks: number;
  maxBytes: number;
  alignmentCoords: readonly number[];
}

const VERSION_SPECS: readonly VersionSpec[] = [
  {
    version: 1,
    size: 21,
    dataCodewordsPerBlock: 19,
    ecCodewordsPerBlock: 7,
    blocks: 1,
    maxBytes: 17,
    alignmentCoords: [],
  },
  {
    version: 2,
    size: 25,
    dataCodewordsPerBlock: 34,
    ecCodewordsPerBlock: 10,
    blocks: 1,
    maxBytes: 32,
    alignmentCoords: [6, 18],
  },
  {
    version: 3,
    size: 29,
    dataCodewordsPerBlock: 55,
    ecCodewordsPerBlock: 15,
    blocks: 1,
    maxBytes: 53,
    alignmentCoords: [6, 22],
  },
  {
    version: 4,
    size: 33,
    dataCodewordsPerBlock: 80,
    ecCodewordsPerBlock: 20,
    blocks: 1,
    maxBytes: 78,
    alignmentCoords: [6, 26],
  },
  {
    version: 5,
    size: 37,
    dataCodewordsPerBlock: 108,
    ecCodewordsPerBlock: 26,
    blocks: 1,
    maxBytes: 106,
    alignmentCoords: [6, 30],
  },
  {
    version: 6,
    size: 41,
    dataCodewordsPerBlock: 68,
    ecCodewordsPerBlock: 18,
    blocks: 2,
    maxBytes: 134,
    alignmentCoords: [6, 34],
  },
  {
    version: 7,
    size: 45,
    dataCodewordsPerBlock: 78,
    ecCodewordsPerBlock: 20,
    blocks: 2,
    maxBytes: 154,
    alignmentCoords: [6, 22, 38],
  },
  {
    version: 8,
    size: 49,
    dataCodewordsPerBlock: 97,
    ecCodewordsPerBlock: 24,
    blocks: 2,
    maxBytes: 192,
    alignmentCoords: [6, 24, 42],
  },
];

// Standard 15-bit format bits for ECC Level L (01) with masks 0..7 after XOR 0x5412
const FORMAT_BITS_ECC_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976] as const;

const VERSION_BITS_V7_V8: Record<number, number> = {
  7: 0x07c94,
  8: 0x085bc,
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255] ?? 0;
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) {
    return 0;
  }
  const logSum = ((GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)) % 255;
  return GF_EXP[logSum] ?? 0;
}

function computeRsEcc(data: readonly number[], ecCount: number): number[] {
  let gen = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const factor = GF_EXP[i] ?? 1;
    const next = new Array<number>(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j += 1) {
      const coeff = gen[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ coeff;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(coeff, factor);
    }
    gen = next;
  }

  const remainder = new Array<number>(ecCount).fill(0);
  for (const byteVal of data) {
    const factor = byteVal ^ (remainder.shift() ?? 0);
    remainder.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecCount; i += 1) {
        remainder[i] = (remainder[i] ?? 0) ^ gfMul(gen[i + 1] ?? 0, factor);
      }
    }
  }
  return remainder;
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): number[] {
  const totalData = spec.dataCodewordsPerBlock * spec.blocks;
  const bits: number[] = [];
  const pushBits = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) {
      bits.push((value >> i) & 1);
    }
  };

  // Mode 0100 (Byte), 8-bit character count (all V1..V8 use 8-bit count in Byte mode)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const maxBits = totalData * 8;
  const terminatorLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < terminatorLen; i += 1) {
    bits.push(0);
  }
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const dataBytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j += 1) {
      val = (val << 1) | (bits[i + j] ?? 0);
    }
    dataBytes.push(val);
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < totalData) {
    dataBytes.push(padBytes[padIdx % 2] ?? 0xec);
    padIdx += 1;
  }

  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const start = b * spec.dataCodewordsPerBlock;
    const block = dataBytes.slice(start, start + spec.dataCodewordsPerBlock);
    dataBlocks.push(block);
    ecBlocks.push(computeRsEcc(block, spec.ecCodewordsPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < spec.dataCodewordsPerBlock; i += 1) {
    for (const block of dataBlocks) {
      const val = block[i];
      if (val !== undefined) {
        interleaved.push(val);
      }
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i += 1) {
    for (const block of ecBlocks) {
      const val = block[i];
      if (val !== undefined) {
        interleaved.push(val);
      }
    }
  }

  return interleaved;
}

function createEmptyGrid(size: number): { modules: boolean[][]; reserved: boolean[][] } {
  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  return { modules, reserved };
}

function setReserved(
  modules: boolean[][],
  reserved: boolean[][],
  r: number,
  c: number,
  dark: boolean,
): void {
  const modRow = modules[r];
  const resRow = reserved[r];
  if (modRow && resRow && c >= 0 && c < modRow.length) {
    modRow[c] = dark;
    resRow[c] = true;
  }
}

function placeFinder(
  modules: boolean[][],
  reserved: boolean[][],
  top: number,
  left: number,
  size: number,
): void {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = top + dr;
      const c = left + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) {
        continue;
      }
      const inOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      const inBounds = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      setReserved(modules, reserved, r, c, inBounds && (inOuter || inInner));
    }
  }
}

function placeAlignment(
  modules: boolean[][],
  reserved: boolean[][],
  centerR: number,
  centerC: number,
): void {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      setReserved(modules, reserved, centerR + dr, centerC + dc, dark);
    }
  }
}

function applyMaskPattern(r: number, c: number, mask: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    default:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
  }
}

function writeFormatInfo(
  modules: boolean[][],
  reserved: boolean[][],
  size: number,
  mask: number,
): void {
  const formatBits = FORMAT_BITS_ECC_L[mask] ?? FORMAT_BITS_ECC_L[0];
  for (let i = 0; i < 15; i += 1) {
    const dark = ((formatBits >> i) & 1) === 1;
    if (i < 6) {
      setReserved(modules, reserved, i, 8, dark);
    } else if (i < 8) {
      setReserved(modules, reserved, i + 1, 8, dark);
    } else {
      setReserved(modules, reserved, size - 15 + i, 8, dark);
    }

    if (i < 8) {
      setReserved(modules, reserved, 8, size - i - 1, dark);
    } else if (i < 9) {
      setReserved(modules, reserved, 8, 15 - i, dark);
    } else {
      setReserved(modules, reserved, 8, 15 - i - 1, dark);
    }
  }
}

export function encodeQrMatrix(text: string): boolean[][] {
  const rawBytes = new TextEncoder().encode(text);
  const maxAllowed = VERSION_SPECS[VERSION_SPECS.length - 1]?.maxBytes ?? 192;
  const bytes = rawBytes.length > maxAllowed ? rawBytes.slice(0, maxAllowed) : rawBytes;
  const spec =
    VERSION_SPECS.find((entry) => bytes.length <= entry.maxBytes) ??
    VERSION_SPECS[VERSION_SPECS.length - 1];
  if (!spec) {
    throw new Error('QR version table is empty.');
  }

  const size = spec.size;
  const { modules, reserved } = createEmptyGrid(size);

  placeFinder(modules, reserved, 0, 0, size);
  placeFinder(modules, reserved, 0, size - 7, size);
  placeFinder(modules, reserved, size - 7, 0, size);

  for (let i = 8; i < size - 8; i += 1) {
    setReserved(modules, reserved, 6, i, i % 2 === 0);
    setReserved(modules, reserved, i, 6, i % 2 === 0);
  }

  for (const r of spec.alignmentCoords) {
    for (const c of spec.alignmentCoords) {
      if (!reserved[r]?.[c]) {
        placeAlignment(modules, reserved, r, c);
      }
    }
  }

  setReserved(modules, reserved, 4 * spec.version + 9, 8, true);

  // Reserve format info cells before zigzag data placement
  writeFormatInfo(modules, reserved, size, 0);

  const versionBits = VERSION_BITS_V7_V8[spec.version];
  if (versionBits !== undefined) {
    for (let i = 0; i < 18; i += 1) {
      const dark = ((versionBits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      setReserved(modules, reserved, a, b, dark);
      setReserved(modules, reserved, b, a, dark);
    }
  }

  const codewords = buildCodewords(bytes, spec);
  const dataBits: number[] = [];
  for (const cw of codewords) {
    for (let bit = 7; bit >= 0; bit -= 1) {
      dataBits.push((cw >> bit) & 1);
    }
  }

  // Mask 0 gives clean balanced pattern for arbitrary short URLs
  const chosenMask = 0;
  let bitIdx = 0;
  let dirUp = true;

  for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
    if (rightCol === 6) {
      rightCol -= 1;
    }
    for (let step = 0; step < size; step += 1) {
      const r = dirUp ? size - 1 - step : step;
      for (const offset of [0, -1]) {
        const c = rightCol + offset;
        if (reserved[r]?.[c]) {
          continue;
        }
        const bit = bitIdx < dataBits.length ? (dataBits[bitIdx] ?? 0) === 1 : false;
        bitIdx += 1;
        const modRow = modules[r];
        if (modRow) {
          modRow[c] = applyMaskPattern(r, c, chosenMask) ? !bit : bit;
        }
      }
    }
    dirUp = !dirUp;
  }

  writeFormatInfo(modules, reserved, size, chosenMask);
  return modules;
}

export function renderQrSvgString(text: string, quietZone = 4): string {
  const matrix = encodeQrMatrix(text);
  const n = matrix.length;
  const viewSize = n + quietZone * 2;

  const rects: string[] = [];
  for (let r = 0; r < n; r += 1) {
    const row = matrix[r];
    if (!row) {
      continue;
    }
    for (let c = 0; c < n; c += 1) {
      if (row[c]) {
        rects.push(`M${String(c + quietZone)},${String(r + quietZone)}h1v1h-1z`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(viewSize)} ${String(viewSize)}" shape-rendering="crispEdges"><rect width="${String(viewSize)}" height="${String(viewSize)}" fill="#ffffff"/><path d="${rects.join('')}" fill="#0f172a"/></svg>`;
}
