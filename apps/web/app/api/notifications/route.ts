import { notificationRoute } from "@/lib/notifications/api";

export const runtime = "nodejs";

export const { GET, POST } = notificationRoute(false);
