import { describe, expect, it, vi } from "vitest";
import {
  DevvitModerationAdapter,
  type DevvitRedditModerationClient,
} from "./redditModerationAdapter.js";

describe("DevvitModerationAdapter", () => {
  it("removes posts with isSpam=false and posts sticky distinguished mod comments", async () => {
    const distinguish = vi.fn().mockResolvedValue(undefined);
    const reddit: DevvitRedditModerationClient = {
      remove: vi.fn().mockResolvedValue(undefined),
      submitComment: vi.fn().mockResolvedValue({ id: "t1_mod", distinguish }),
    };

    const adapter = new DevvitModerationAdapter(reddit);
    await adapter.removePost("t3_post1");
    const commentId = await adapter.leaveModComment("t3_post1", "Notice");

    expect(reddit.remove).toHaveBeenCalledWith("t3_post1", false);
    expect(reddit.submitComment).toHaveBeenCalledWith({ id: "t3_post1", text: "Notice" });
    expect(distinguish).toHaveBeenCalledWith(true);
    expect(commentId).toBe("t1_mod");
  });
});
