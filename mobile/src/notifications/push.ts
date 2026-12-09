import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { api } from "../api/client";

const STORED_TOKEN = "pushToken";
export const ORDERS_CHANNEL = "orders";

/** What a tapped notification asks the app to open. */
export type PushTarget = "sales";

// A notification that arrives while the app is open is still shown.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Asks for permission and tells the server this phone's push token, so the
 * user hears about new orders. Quietly does nothing where push cannot work:
 * Expo Go, a simulator, no EAS project yet, or permission refused.
 */
export async function registerForPush(): Promise<void> {
  try {
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
    const id = projectId();
    if (!id) {
      console.info("Push: no EAS projectId in app.json yet (run `npx eas-cli init`).");
      return;
    }

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(ORDERS_CHANNEL, {
        name: "Παραγγελίες",
        importance: AndroidImportance.MAX,
        sound: "default",
      });
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== "granted") return;

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    await api.registerPushToken(token);
    await AsyncStorage.setItem(STORED_TOKEN, token);
  } catch (error) {
    console.warn("Push registration failed", error);
  }
}

/** On sign-out: this phone stops getting the user's notifications. */
export async function unregisterForPush(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(STORED_TOKEN);
    if (!token) return;
    await AsyncStorage.removeItem(STORED_TOKEN);
    await api.removePushToken(token);
  } catch (error) {
    console.warn("Push removal failed", error);
  }
}

/** Where a tapped notification should take the user, if anywhere. */
export function targetOf(response: Notifications.NotificationResponse | null | undefined): PushTarget | null {
  if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
  const data = response.notification.request.content.data as { type?: string } | undefined;
  return data?.type === "new_order" ? "sales" : null;
}
