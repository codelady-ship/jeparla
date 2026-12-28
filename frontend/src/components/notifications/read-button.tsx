"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { sendJson } from "@/lib/merchant/client";

/** Marks one notification read, then reloads the list and the unread count. */
export function ReadButton({ id, label, name }: { id: number; label: string; name: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={name}
      disabled={pending}
      className="h-11"
      onClick={async () => {
        setPending(true);
        await sendJson("POST", `/api/notifications/${id}/read`, {});
        setPending(false);
        router.refresh();
      }}
    >
      {label}
    </Button>
  );
}
