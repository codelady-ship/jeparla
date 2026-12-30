import { Skeleton } from "@/components/ui/skeleton";

export function TeamChatSkeleton() {
  return (
    <div
      data-chat-page=""
      aria-busy="true"
      className="fixed inset-0 z-50 flex flex-col bg-background"
    >
      <div className="h-14 border-b bg-card" />
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-end gap-3 px-3 py-4">
        <Skeleton className="h-20 w-3/4 rounded-2xl" />
      </div>
      <div className="h-15 border-t bg-card" />
    </div>
  );
}
