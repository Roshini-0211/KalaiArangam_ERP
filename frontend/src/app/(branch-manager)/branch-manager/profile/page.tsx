"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useProfileModal } from "@/store/profile.store";

export default function ProfilePage() {
  const router = useRouter();
  useEffect(() => {
    useProfileModal.getState().setOpen(true);
    router.replace("/branch-manager/dashboard");
  }, [router]);
  return null;
}
