"use client";

import { useState } from "react";
import { PostComposer } from "@/components/merchant/post-composer";
import { PostList } from "@/components/merchant/post-list";
import type { StorePost } from "@/types/api";

/** The cabinet's posts screen (#349): the new post form above the seller's own posts. */
export function PostsManager({ initial }: { initial: StorePost[] }) {
  const [posts, setPosts] = useState(initial);
  return (
    <div className="flex flex-col gap-10">
      <PostComposer onPublished={(post) => setPosts((list) => [post, ...list])} />
      <PostList posts={posts} onChange={setPosts} />
    </div>
  );
}
