/** Text-only subtitle normalization shared by the worker and native/WebView paths. */
export const assHeader = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Inter,55,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,2,2,40,40,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
export function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}
function seconds(value: string): number {
  const match = /^(?:(\d+):)?(\d{2}):(\d{2})[,.](\d{1,3})$/.exec(value);
  if (!match || +match[2] > 59 || +match[3] > 59) return NaN;
  return +(match[1] || 0) * 3600 + +match[2] * 60 + +match[3] + +match[4].padEnd(3, '0') / 1000;
}
export function plainAssText(text: string): string {
  // Plain-text markup must not inject ASS positioning/drawing commands.
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/?(?:b|i|u)>/gi, tag => `{\\${tag.includes('/') ? tag[2].toLowerCase() + '0' : tag[1].toLowerCase() + '1'}}`)
    .replace(/<[^>]*>/g, '').split(/(\{\\[biu][01]\})/).map(part => /^\{\\[biu][01]\}$/.test(part) ? part : part.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}')).join('').replace(/\n/g, '\\N');
}
export function textToAss(content: string, vtt = false): string {
  const blocks = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n[\t ]*\n/);
  const events: string[] = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    if (vtt && /^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue;
    const index = lines.findIndex(line => line.includes('-->'));
    if (index < 0) continue;
    const match = /^(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines[index].trim());
    if (!match) continue;
    const start = seconds(match[1]), end = seconds(match[2]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    events.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${plainAssText(lines.slice(index + 1).join('\n'))}`);
  }
  if (!events.length && content.trim()) throw Error('No valid timed subtitle cues were found.');
  return assHeader + events.join('\n');
}
export const srtToAss = (content: string): string => textToAss(content);
