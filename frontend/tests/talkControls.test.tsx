import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@solidjs/testing-library";

const talk = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn(), toggle: vi.fn() }));
vi.mock("../src/store/roomStore.ts", async (importOriginal) => ({
  ...await importOriginal<object>(),
  localNickname: () => "Awais", localPeerId: () => "local-private-id",
  peers: [{ peer_id: "remote-private-id", nickname: "Friend" }],
  isMicMuted: () => true, peerSpeakingMap: {}, peerRmsMap: {},
  startTalking: talk.start, stopTalking: talk.stop, toggleMicMute: talk.toggle,
}));
import { VoiceDock } from "../src/components/VoiceDock.tsx";
import { ControlBar } from "../src/components/ControlBar.tsx";
import { setCurrentFile } from "../src/store/roomStore.ts";
afterEach(() => { cleanup(); setCurrentFile(null); vi.useRealTimers(); vi.clearAllMocks(); });

describe("avatar identity and bottom Talk control", () => {
  it("shows friendly names on both avatars without an actionable avatar button", () => {
    const view = render(() => <VoiceDock visible />);
    expect(view.getByRole("img", { name: "Awais" }).title).toBe("Awais");
    expect(view.getByRole("img", { name: "Friend" }).title).toBe("Friend");
    expect(view.queryAllByRole("button")).toHaveLength(0);
    expect(view.container.querySelector('[title*="private-id"]')).toBeNull();
  });
  it("ignores avatar presses while the bottom Talk button retains press-and-hold", () => {
    vi.useFakeTimers();
    setCurrentFile({name:'test.mkv',size:100});
    const view = render(() => <ControlBar visible />);
    const avatar = view.getByRole("img", { name: "Awais" });
    fireEvent.pointerDown(avatar); vi.advanceTimersByTime(300);
    fireEvent.pointerUp(avatar); fireEvent.click(avatar);
    fireEvent.keyDown(avatar, { key: "Enter" }); fireEvent.keyUp(avatar, { key: "Enter" });
    expect(talk.start).not.toHaveBeenCalled(); expect(talk.stop).not.toHaveBeenCalled();
    expect(talk.toggle).not.toHaveBeenCalled();
    const button = view.getByTitle("Hold to Talk (pauses video, shortcut: hold 'T') or click to toggle");
    fireEvent.pointerDown(button); expect(talk.start).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(300); fireEvent.pointerUp(button);
    expect(talk.stop).toHaveBeenCalledOnce();
    fireEvent.click(button); expect(talk.toggle).not.toHaveBeenCalled();
  });
  it('cancels pointer Talk on cancellation and focus loss without toggling it back on',()=>{
    const view=render(()=><ControlBar visible/>);
    const button=view.getByTitle("Hold to Talk (pauses video, shortcut: hold 'T') or click to toggle");
    fireEvent.pointerDown(button);fireEvent.pointerCancel(button);fireEvent.click(button);
    expect(talk.stop).toHaveBeenCalled();expect(talk.toggle).not.toHaveBeenCalled();
    talk.stop.mockClear();fireEvent.pointerDown(button);window.dispatchEvent(new Event('blur'));fireEvent.pointerUp(button);fireEvent.click(button);
    expect(talk.stop).toHaveBeenCalled();expect(talk.toggle).not.toHaveBeenCalled();
  });
});
