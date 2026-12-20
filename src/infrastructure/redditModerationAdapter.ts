import type { ModerationPort } from "../application/ports.js";

export interface DevvitRedditModerationClient {
  remove(id: string, isSpam: boolean): Promise<void>;
  submitComment(options: { id: string; text: string }): Promise<{
    id: string;
    distinguish(makeSticky?: boolean): Promise<void>;
  }>;
}

/**
 * Infrastructure adapter that removes posts and posts sticky distinguished
 * moderator comments via Devvit's RedditAPIClient.
 */
export class DevvitModerationAdapter implements ModerationPort {
  private readonly reddit: DevvitRedditModerationClient;

  constructor(reddit: DevvitRedditModerationClient) {
    this.reddit = reddit;
  }

  async removePost(postId: string): Promise<void> {
    await this.reddit.remove(postId, false);
  }

  async leaveModComment(postId: string, text: string): Promise<string> {
    const comment = await this.reddit.submitComment({ id: postId, text });
    await comment.distinguish(true);
    return comment.id;
  }
}
