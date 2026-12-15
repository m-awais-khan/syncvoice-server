import { describe, it, expect } from "vitest";
import { srtToAss, parseMkvSubtitleTracks, loadExternalSubtitleFile } from "../src/core/mkvDemuxer.ts";

describe("MKV Subtitle Engine & SRT Converter", () => {
  it("converts standard SRT format to styled ASS format for JASSUB", () => {
    const srt = `1
00:01:23,450 --> 00:01:25,780
Hello world!
This is a second line.

2
00:02:10,000 --> 00:02:12,500
Second subtitle cue.
`;

    const ass = srtToAss(srt);

    expect(ass).toContain("[Script Info]");
    expect(ass).toContain("[V4+ Styles]");
    expect(ass).toContain("[Events]");
    expect(ass).toContain("Style: Default,Inter,55");
    expect(ass).toContain("Dialogue: 0,0:01:23.45,0:01:25.78,Default,,0,0,0,,Hello world!\\NThis is a second line.");
    expect(ass).toContain("Dialogue: 0,0:02:10.00,0:02:12.50,Default,,0,0,0,,Second subtitle cue.");
  });

  it("handles empty or non-MKV blob gracefully without crashing", async () => {
    const dummyBlob = new Blob([new Uint8Array(100)]);
    const tracks = await parseMkvSubtitleTracks(dummyBlob);
    expect(Array.isArray(tracks)).toBe(true);
    expect(tracks.length).toBe(0);
  });

  it("loads external .srt file and converts it into a SubtitleTrack", async () => {
    const srtContent = `1\n00:00:01,000 --> 00:00:03,000\nExternal SRT line`;
    const file = new File([srtContent], "anime_sub.srt", { type: "text/plain" });

    const track = await loadExternalSubtitleFile(file);

    expect(track.name).toBe("External: anime_sub.srt");
    expect(track.codec).toBe("srt");
    expect(track.isExternal).toBe(true);
    expect(track.content).toContain("Dialogue:");
  });

  it("loads external .ass file directly into a SubtitleTrack", async () => {
    const assContent = `[Script Info]\nTitle: Test\n[Events]\nDialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,Anime styled text`;
    const file = new File([assContent], "styled.ass", { type: "text/plain" });

    const track = await loadExternalSubtitleFile(file);

    expect(track.name).toBe("External: styled.ass");
    expect(track.codec).toBe("ass");
    expect(track.isExternal).toBe(true);
    expect(track.content).toBe(assContent);
  });
  it('normalizes BOM/CRLF WebVTT cue IDs/settings and formatting while rejecting unsupported/untimed files', async () => {
    const track = await loadExternalSubtitleFile(new File(['\uFEFFWEBVTT\r\n\r\ncue-a\r\n00:01.200 --> 00:03.400 align:start\r\n<i>Hello</i>'], 'line.vtt'));
    expect(track.content).toContain('0:00:01.20,0:00:03.40'); expect(track.content).toContain('{\\i1}Hello{\\i0}');
    await expect(loadExternalSubtitleFile(new File(['unknown'], 'line.txt'))).rejects.toThrow('Choose');
    await expect(loadExternalSubtitleFile(new File(['WEBVTT\n\nno times'], 'line.vtt'))).rejects.toThrow('No valid');
  });
});
