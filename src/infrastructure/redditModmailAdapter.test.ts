import { describe, expect, it, vi } from "vitest";
import { DevvitModmailAdapter, type DevvitModMailClient } from "./redditModmailAdapter.js";

describe("DevvitModmailAdapter", () => {
  it("delegates to createModNotification", async () => {
    const modMail: DevvitModMailClient = {
      createModNotification: vi.fn().mockResolvedValue("conv_77"),
    };
    const adapter = new DevvitModmailAdapter(modMail);
    const id = await adapter.sendNotification("t5_sub", {
      subject: "Content Sniper Alert",
      bodyMarkdown: "Matched rule",
    });

    expect(id).toBe("conv_77");
    expect(modMail.createModNotification).toHaveBeenCalledWith({
      subredditId: "t5_sub",
      subject: "Content Sniper Alert",
      bodyMarkdown: "Matched rule",
    });
  });
});
