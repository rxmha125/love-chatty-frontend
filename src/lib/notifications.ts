import { usersApi } from "@/lib/api";
import { getSession } from "@/lib/session";

const DEFAULT_VAPID_PUBLIC_KEY =
  "BFGX32mpw7yQfvbaoMzBPzuSb58IFJ8gkM3tqobjXcJUFrkZgupnAAuyMpXSjf2Pm3mketc5rFRIv1Nek-8zxyU";
const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY;

let setupPromise: Promise<void> | null = null;
let setupUserUuid = "";

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }

  return outputArray;
};

const canSetupPush = () => {
  if (typeof window === "undefined") {
    return false;
  }
  if (!("serviceWorker" in navigator)) {
    return false;
  }
  if (!("PushManager" in window)) {
    return false;
  }
  if (!("Notification" in window)) {
    return false;
  }
  return Boolean(VAPID_PUBLIC_KEY);
};

export const ensureNotificationsReady = async () => {
  const session = getSession();
  const activeUserUuid = session?.user?.uuid || "";

  if (setupPromise && setupUserUuid === activeUserUuid) {
    return setupPromise;
  }

  setupUserUuid = activeUserUuid;
  setupPromise = (async () => {
    if (!canSetupPush()) {
      return;
    }

    const currentSession = getSession();
    if (!currentSession?.token || !currentSession.user?.uuid) {
      return;
    }

    const registration = await navigator.serviceWorker.register("/sw.js");

    let permission = Notification.permission;
    if (permission === "default") {
      permission = await Notification.requestPermission();
    }

    if (permission !== "granted") {
      return;
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }

    const subscriptionJson = subscription.toJSON();
    if (!subscriptionJson?.endpoint) {
      return;
    }

    await usersApi.savePushSubscription(subscriptionJson);
  })().catch(() => {
    // do not block app rendering if notification setup fails
  });

  return setupPromise;
};

export const showLocalNotification = (title: string, options: NotificationOptions = {}) => {
  if (typeof window === "undefined") {
    return;
  }
  if (!("Notification" in window) || Notification.permission !== "granted") {
    return;
  }
  try {
    new Notification(title, options);
  } catch {
    // ignore notification API failures
  }
};
