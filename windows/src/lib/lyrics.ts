import { LyricLine, LyricWord, ParsedLyrics } from '../types/music';

/**
 * Port of `Sources/Kumone/Core/Models/LyricsParser.swift`:
 * parses LRC + verbatim YRC word-by-word lyrics, spreads LRC timing for karaoke wipe,
 * and mutually pairs translations / romaji within a 1.5s window.
 */
export function parseLRC(lrc: string): Array<{ time: number; text: string }> {
  const result: Array<{ time: number; text: string }> = [];
  const timeTag = /\[(\d+):(\d+)(?:[.:](\d+))?\]/g;

  for (const rawLine of lrc.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const matches = [...line.matchAll(timeTag)];
    if (matches.length === 0) continue;
    const last = matches[matches.length - 1];
    const content = line.slice((last.index ?? 0) + last[0].length).trim();
    for (const m of matches) {
      const min = Number(m[1]) || 0;
      const sec = Number(m[2]) || 0;
      const fracStr = m[3] ?? '';
      const frac = fracStr ? Number(fracStr) / Math.pow(10, fracStr.length) : 0;
      result.push({ time: min * 60 + sec + frac, text: content });
    }
  }
  result.sort((a, b) => a.time - b.time);
  return result;
}

export function parseYRC(yrc: string): LyricLine[] {
  const lineTag = /^\[(\d+),(\d+)\]/;
  const wordTag = /\((\d+),(\d+),\d+\)([^(]*)/g;
  const lines: LyricLine[] = [];

  for (const raw of yrc.split(/\r?\n/)) {
    const line = raw.trim();
    const head = line.match(lineTag);
    if (!head) continue;
    const lineStart = (Number(head[1]) || 0) / 1000;
    const lineDuration = (Number(head[2]) || 0) / 1000;
    const words: LyricWord[] = [];

    for (const w of line.matchAll(wordTag)) {
      const piece = w[3] ?? '';
      if (!piece.trim()) {
        if (words.length > 0) {
          words[words.length - 1] = {
            ...words[words.length - 1],
            text: words[words.length - 1].text + piece,
          };
        }
        continue;
      }
      const start = (Number(w[1]) || 0) / 1000;
      const duration = (Number(w[2]) || 0) / 1000;
      words.push({ text: piece, start, duration, end: start + duration });
    }

    if (words.length > 0) {
      words[0] = { ...words[0], text: words[0].text.replace(/^\s+/, '') };
      const lastIdx = words.length - 1;
      words[lastIdx] = { ...words[lastIdx], text: words[lastIdx].text.replace(/\s+$/, '') };
    }
    const cleanWords = words.filter((w) => w.text.length > 0);
    const text = cleanWords.map((w) => w.text).join('');
    if (!text) continue;
    const end =
      lineDuration > 0
        ? lineStart + lineDuration
        : cleanWords[cleanWords.length - 1]?.end ?? lineStart;
    lines.push({
      id: lines.length,
      time: lineStart,
      end,
      text,
      words: cleanWords,
    });
  }
  return lines;
}

function isCJK(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3040 && code <= 0x30ff) ||
    (code >= 0xac00 && code <= 0xd7af)
  );
}

export function spreadWords(text: string, start: number, end: number): LyricWord[] | undefined {
  const total = (end - start) * 0.85;
  if (total <= 0.05 || !text.trim()) return undefined;

  const units: string[] = [];
  let current = '';
  for (const ch of text) {
    if (isCJK(ch)) {
      if (current) {
        units.push(current);
        current = '';
      }
      units.push(ch);
    } else if (/\s/.test(ch)) {
      if (current) {
        units.push(current + ch);
        current = '';
      } else if (units.length > 0) {
        units[units.length - 1] += ch;
      }
    } else {
      current += ch;
    }
  }
  if (current) units.push(current);
  if (units.length === 0) return undefined;

  const totalWeight = units.reduce((acc, u) => acc + Math.max(1, u.trim().length), 0);
  let cursor = start;
  return units.map((u) => {
    const share = (Math.max(1, u.trim().length) / totalWeight) * total;
    const w: LyricWord = { text: u, start: cursor, duration: share, end: cursor + share };
    cursor += share;
    return w;
  });
}

function mergeSecondary(
  lines: LyricLine[],
  body: string | undefined,
  field: 'translation' | 'romaji'
) {
  if (!body) return;
  const secondary = parseLRC(body).filter((s) => s.text.length > 0);
  if (secondary.length === 0) return;

  const nearest = (time: number, times: number[]) => {
    let best = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < times.length; i++) {
      const diff = Math.abs(times[i] - time);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = i;
      }
    }
    return best;
  };

  const lineTimes = lines.map((l) => l.time);
  const secTimes = secondary.map((s) => s.time);
  const lineForSec = secTimes.map((t) => nearest(t, lineTimes));

  for (let i = 0; i < lineTimes.length; i++) {
    const match = nearest(lineTimes[i], secTimes);
    if (lineForSec[match] === i && Math.abs(secTimes[match] - lineTimes[i]) < 1.5) {
      lines[i][field] = secondary[match].text;
    }
  }
}

export function parseLyricsResponse(resp: any): ParsedLyrics {
  const out: ParsedLyrics = {
    lines: [],
    isInstrumental: false,
    isSynced: true,
    contributor: resp?.lyricUser?.nickname,
    translationContributor: resp?.transUser?.nickname,
  };

  const lrcBody: string = resp?.lrc?.lyric ?? '';
  let main = parseLRC(lrcBody);

  const marker = '纯音乐，请欣赏';
  if (main.length > 0 && main.length <= 10 && main.some((l) => l.text.includes(marker))) {
    out.isInstrumental = true;
    main = main.filter(
      (l) => !l.text.includes(marker) && !/^作(词|曲)\s*[:：]/.test(l.text)
    );
    if (main.length === 0) return out;
  }
  main = main.filter((l) => !/^作(词|曲)\s*[:：]\s*无$/.test(l.text));

  let lines = parseYRC(resp?.yrc?.lyric ?? '');
  if (lines.length === 0) {
    lines = main.map((item, idx) => {
      const next = idx + 1 < main.length ? main[idx + 1].time : Infinity;
      const end = Math.min(Math.max(next, item.time), item.time + 6);
      return {
        id: idx,
        time: item.time,
        end,
        text: item.text,
        words: spreadWords(item.text, item.time, end),
      };
    });
  }

  if (lines.length === 0) {
    if (lrcBody.trim()) {
      out.isSynced = false;
      out.lines = lrcBody
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((text, id) => ({ id, time: 0, end: 0, text }));
    }
    return out;
  }

  mergeSecondary(lines, resp?.ytlrc?.lyric ?? resp?.tlyric?.lyric, 'translation');
  mergeSecondary(lines, resp?.yromalrc?.lyric ?? resp?.romalrc?.lyric, 'romaji');

  out.lines = lines;
  return out;
}

export function activeLyricIndex(lyrics: ParsedLyrics, time: number): number {
  if (!lyrics.isSynced || lyrics.lines.length === 0) return -1;
  let low = 0;
  let high = lyrics.lines.length - 1;
  let result = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lyrics.lines[mid].time <= time) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return result;
}

export function lineKaraokeProgress(line: LyricLine, time: number): number {
  if (time <= line.time) return 0;
  if (time >= line.end) return 1;
  if (line.words && line.words.length > 0) {
    const totalChars = line.text.length || 1;
    let passedChars = 0;
    for (const w of line.words) {
      if (time >= w.end) {
        passedChars += w.text.length;
      } else if (time > w.start) {
        const frac = w.duration > 0 ? (time - w.start) / w.duration : 1;
        passedChars += w.text.length * frac;
        break;
      } else {
        break;
      }
    }
    return Math.max(0, Math.min(1, passedChars / totalChars));
  }
  const dur = Math.max(0.1, line.end - line.time);
  return Math.max(0, Math.min(1, (time - line.time) / dur));
}
