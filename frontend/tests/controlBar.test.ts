import { describe, it, expect } from "vitest";
import { extractGdriveId, formatTime } from "../src/components/ControlBar.tsx";

describe("Google Drive ID Extractor & Time Formatter", () => {
  it("extracts ID from standard view URLs (drive.google.com/file/d/{ID}/view)", () => {
    const url = "https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view";
    expect(extractGdriveId(url)).toBe("1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs");
  });

  it("extracts ID from sharing URLs with query parameters", () => {
    const url = "https://drive.google.com/file/d/1A2b3C-4D_5E6F/view?usp=sharing&export=download";
    expect(extractGdriveId(url)).toBe("1A2b3C-4D_5E6F");
  });

  it("extracts ID from open query URL (drive.google.com/open?id={ID})", () => {
    const url = "https://drive.google.com/open?id=1xyz987_ABC-123";
    expect(extractGdriveId(url)).toBe("1xyz987_ABC-123");
  });

  it("extracts ID from direct download URL (drive.google.com/uc?id={ID})", () => {
    const url = "https://drive.google.com/uc?id=fileId456&export=download";
    expect(extractGdriveId(url)).toBe("fileId456");
  });

  it("returns raw ID trimmed when user pastes just the file ID", () => {
    const rawId = "  1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs  ";
    expect(extractGdriveId(rawId)).toBe("1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs");
  });

  it("formats seconds into mm:ss accurately", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(9)).toBe("00:09");
    expect(formatTime(65)).toBe("01:05");
    expect(formatTime(600)).toBe("10:00");
    expect(formatTime(1442)).toBe("24:02");
    expect(formatTime(-5)).toBe("00:00");
    expect(formatTime(NaN)).toBe("00:00");
  });
});
