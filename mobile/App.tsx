import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import {
  NavigationContainer,
  createNavigationContainerRef,
} from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import {
  registerForPush,
  targetOf,
  unregisterForPush,
  type PushTarget,
} from "./src/notifications/push";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { HeaderBackButton } from "@react-navigation/elements";
import { api, clearToken, getToken } from "./src/api/client";
import { User, CatalogSearchItem, Farm, Product, Batch } from "./src/types";
import FarmerOnboardingScreen from "./src/screens/onboarding/FarmerOnboardingScreen";
import FarmerProfileScreen from "./src/screens/farmer/FarmerProfileScreen";
import FarmerCropScreen from "./src/screens/farmer/FarmerCropScreen";
import AddProductScreen from "./src/screens/farmer/AddProductScreen";
import AddBatchScreen from "./src/screens/farmer/AddBatchScreen";
import SettingsScreen from "./src/screens/shared/SettingsScreen";
import BatchDetailScreen from "./src/screens/shared/BatchDetailScreen";
import ChooseHarvestScreen from "./src/screens/buyer/ChooseHarvestScreen";
import LoginScreen from "./src/screens/shared/LoginScreen";
import WelcomeTourScreen from "./src/screens/onboarding/WelcomeTourScreen";
import ProductDetailScreen from "./src/screens/buyer/ProductDetailScreen";
import { LanguageProvider, useLanguage } from "./src/i18n/LanguageContext";
import UnifiedTabs from "./src/navigation/UnifiedTabs";
import MyFarmersScreen from "./src/screens/buyer/MyFarmersScreen";
import CartScreen from "./src/screens/buyer/CartScreen";
import PersonalInfoScreen from "./src/screens/account/PersonalInfoScreen";
import ChangePasswordScreen from "./src/screens/account/ChangePasswordScreen";
import DeleteAccountScreen from "./src/screens/account/DeleteAccountScreen";
import ForgotPasswordScreen from "./src/screens/account/ForgotPasswordScreen";
import VerificationScreen from "./src/screens/account/VerificationScreen";
import ReviewsScreen from "./src/screens/shared/ReviewsScreen";
import { clearSearchHistory } from "./src/search/searchHistory";
import { CartProvider } from "./src/cart/CartContext";
import { ToastProvider } from "./src/components/Toast";
import { uiTheme } from "./src/theme/uiTheme";
import IntroSplash from "./src/components/IntroSplash";
import * as SplashScreen from "expo-splash-screen";

// Keep the native (green) splash up until the fruit intro has drawn its first
// frame, so the two blend into each other with no flash in between.
void SplashScreen.preventAutoHideAsync().catch(() => {});

type RootStackParamList = {
  Login: undefined;
  WelcomeTour: { user: User };
  FarmerOnboarding: { user: User };
  MainTabs: {
    user: User;
    initialFarmId?: number | null;
    initialTab?: "harvests" | "my-orders" | "farm" | "sales";
    initialTabRequestId?: number;
    /** Set right after farmer activation so the new tabs sparkle. */
    celebrateFarmerTabs?: number;
  };
  FarmerProfile: {
    farmerId: number;
    initialFarmId?: number | null;
    isOwner?: boolean;
  };
  FarmerCrop: {
    farmerId: number;
    initialFarmId?: number | null;
  };
  AddProduct: {
    farmerId: number;
    farms: Farm[];
    initialFarmId: number;
  };
  AddBatch: {
    farmId: number;
    product?: Product;
    batch?: Batch;
  };
  BatchDetail: { batchId: number };
  /** Harvest, quality and size of one product of one farmer, before the purchase. */
  ChooseHarvest: { batches: Batch[]; initialBatchId?: number };
  Cart: undefined;
  ProductDetail: { item: CatalogSearchItem };
  SettingsScreen: {
    user: User;
    initialFarmId?: number | null;
  };
  SavedFarmers: { user: User };
  PersonalInfo: undefined;
  ChangePassword: undefined;
  DeleteAccount: undefined;
  ForgotPassword: { email?: string };
  Verification: undefined;
  Reviews: { farmerId: number };
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** Header whose back arrow returns to the previous screen (e.g. Settings),
 * instead of the app-wide arrow that goes straight to the main tabs. */
function backToPrevious(navigation: { goBack: () => void }, title: string) {
  const button = (
    <HeaderBackButton
      tintColor={uiTheme.colors.primary}
      displayMode="minimal"
      onPress={() => navigation.goBack()}
    />
  );
  return {
    title,
    headerLeft: () => button,
    unstable_headerLeftItems: () => [
      { type: "custom" as const, element: button, hidesSharedBackground: true },
    ],
  };
}

function AppContent({ playIntro }: { playIntro: () => void }) {
  const { t } = useLanguage();

  const [booting, setBooting] = useState(true);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [initialRoute, setInitialRoute] =
    useState<keyof RootStackParamList>("Login");
  const [initialParams, setInitialParams] = useState<any>(undefined);

  useEffect(() => {
    const bootstrap = async () => {
      try {
        const token = await getToken();

        if (!token) {
          setCurrentUser(null);
          setInitialRoute("Login");
          return;
        }

        const me: User = await api.getMe();
        setCurrentUser(me);
        setInitialRoute("MainTabs");
        setInitialParams({ user: me });
      } catch {
        await clearToken();
        setCurrentUser(null);
        setInitialRoute("Login");
      } finally {
        setBooting(false);
      }
    };

    void bootstrap();
  }, []);

  // This phone gets the signed-in user's notifications (new orders).
  const userId = currentUser?.id;
  useEffect(() => {
    if (userId !== undefined) void registerForPush();
  }, [userId]);

  // A tapped notification opens its screen, once the user is signed in and
  // the navigator is up (also when the tap is what started the app).
  const [pushTarget, setPushTarget] = useState<PushTarget | null>(null);
  const [navReady, setNavReady] = useState(false);
  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => setPushTarget(targetOf(response))
    );
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      const target = targetOf(response);
      if (target) setPushTarget(target);
      void Notifications.clearLastNotificationResponseAsync();
    });
    return () => subscription.remove();
  }, []);

  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    const user = currentUserRef.current;
    if (!pushTarget || !navReady || !user || !navigationRef.isReady()) return;
    setPushTarget(null);
    if (pushTarget === "sales" && user.farmer_enabled) {
      navigationRef.navigate("MainTabs", {
        user,
        initialTab: "sales",
        initialTabRequestId: Date.now(),
      });
    }
  }, [pushTarget, navReady, currentUser]);

  const handleLogout = async (navigation: any) => {
    await unregisterForPush();
    await clearToken();
    setCurrentUser(null);
    setInitialParams(undefined);

    navigation.reset({
      index: 0,
      routes: [{ name: "Login" }],
    });
  };

  if (booting) {
    return (
      <View style={styles.bootContainer}>
        <ActivityIndicator size="large" color={uiTheme.colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <CartProvider userId={currentUser?.id ?? null}>
      <ToastProvider>
      <NavigationContainer ref={navigationRef} onReady={() => setNavReady(true)}>
        <Stack.Navigator
          initialRouteName={initialRoute}
          screenOptions={({ navigation }) => {
            const backButton = (
              <HeaderBackButton
                tintColor={uiTheme.colors.primary}
                displayMode="minimal"
                onPress={() => {
                  const user = currentUser ?? initialParams?.user;
                  navigation.popTo("MainTabs", { user });
                }}
              />
            );

            return {
            headerBackTitle: "",
            headerStyle: {
              backgroundColor: uiTheme.colors.background,
            },
            headerTintColor: uiTheme.colors.primary,
            headerTitleStyle: {
              color: uiTheme.colors.text,
              fontWeight: "700",
            },
            headerShadowVisible: false,
            headerLeft: () => backButton,
            // Same plain arrow everywhere: no iOS 26 glass circle behind it.
            unstable_headerLeftItems: () => [
              { type: "custom", element: backButton, hidesSharedBackground: true },
            ],
            };
          }}
        >
          <Stack.Screen name="Login" options={{ headerShown: false }}>
            {({ navigation }) => (
              <LoginScreen
                onSuccess={(user, isNewAccount) => {
                  playIntro();
                  setCurrentUser(user);
                  navigation.reset({
                    index: 0,
                    routes: isNewAccount
                      ? [{ name: "WelcomeTour", params: { user } }]
                      : [{ name: "MainTabs", params: { user } }],
                  });
                }}
                onForgotPassword={(email) =>
                  navigation.navigate("ForgotPassword", { email })
                }
              />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="WelcomeTour"
            options={{ headerShown: false, gestureEnabled: false }}
          >
            {({ navigation, route }) => {
              const { user } = route.params as RootStackParamList["WelcomeTour"];

              return (
                <WelcomeTourScreen
                  firstName={user.full_name.trim().split(/\s+/)[0] ?? ""}
                  onDone={() =>
                    navigation.reset({
                      index: 0,
                      routes: [{ name: "MainTabs", params: { user } }],
                    })
                  }
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="FarmerOnboarding"
            options={{ title: "" }}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["FarmerOnboarding"];

              return (
                <FarmerOnboardingScreen
                  user={params.user}
                  onCompleted={(updatedUser) => {
                    setCurrentUser(updatedUser);
                    navigation.reset({
                      index: 0,
                      routes: [
                        {
                          name: "MainTabs",
                          params: {
                            user: updatedUser,
                            celebrateFarmerTabs: Date.now(),
                          },
                        },
                      ],
                    });
                  }}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen name="MainTabs" options={{ headerShown: false }}>
            {({ navigation, route }) => {
              const params =
                (route.params as RootStackParamList["MainTabs"] | undefined) ??
                (initialParams as RootStackParamList["MainTabs"]);
              const activeUser = currentUser ?? params.user;

              return (
                <UnifiedTabs
                  user={activeUser}
                  initialTab={params.initialTab}
                  initialTabRequestId={params.initialTabRequestId}
                  initialFarmId={params.initialFarmId ?? null}
                  celebrateFarmerTabs={params.celebrateFarmerTabs}
                  onSelectProduct={(item) =>
                    navigation.navigate("ProductDetail", { item })
                  }
                  onSelectBatch={(batchId) =>
                    navigation.navigate("BatchDetail", { batchId })
                  }
                  onChooseHarvest={(batches, initialBatchId) =>
                    navigation.navigate("ChooseHarvest", { batches, initialBatchId })
                  }
                  onSelectFarmer={(farmerId, farmId) =>
                    navigation.navigate("FarmerProfile", {
                      farmerId,
                      initialFarmId: farmId ?? null,
                      isOwner: false,
                    })
                  }
                  onOpenProfile={() =>
                    navigation.navigate("SettingsScreen", { user: activeUser })
                  }
                  onLogout={() => handleLogout(navigation)}
                  onOpenCart={() => navigation.navigate("Cart")}
                  onOpenVerification={() => navigation.navigate("Verification")}
                  onOpenReviews={(farmerId) => navigation.navigate("Reviews", { farmerId })}
                  onNavigateAddProduct={({ farms, initialFarmId }) =>
                    navigation.navigate("AddProduct", {
                      farmerId: activeUser.id,
                      farms,
                      initialFarmId,
                    })
                  }
                  onNavigateAddBatch={({ farmId, product }) =>
                    navigation.navigate("AddBatch", { farmId, product })
                  }
                  onEditBatch={(batch) =>
                    navigation.navigate("AddBatch", {
                      farmId: batch.farm_id,
                      batch,
                    })
                  }
                  onActivateFarmer={() =>
                    navigation.navigate("FarmerOnboarding", {
                      user: activeUser,
                    })
                  }
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="FarmerProfile"
            // The cover photo reaches the top edge; the screen draws its own back button.
            options={{ title: t("screenFarmerProfileTitle"), headerShown: false }}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["FarmerProfile"];

              return (
                <FarmerProfileScreen
                  farmerId={params.farmerId}
                  // Always open at the top of the profile, not at a farm.
                  initialFarmId={null}
                  isOwner={params.isOwner}
                  onBack={() => navigation.goBack()}
                  onOpenReviews={(farmerId) => navigation.navigate("Reviews", { farmerId })}
                  onSelectBatch={
                    params.isOwner
                      ? undefined
                      : (batchId) => navigation.navigate("BatchDetail", { batchId })
                  }
                  onChooseHarvest={
                    params.isOwner
                      ? undefined
                      : (batches) => navigation.navigate("ChooseHarvest", { batches })
                  }
                  onNavigateAddProduct={({ farms, initialFarmId }) => {
                    navigation.navigate("AddProduct", {
                      farmerId: params.farmerId,
                      farms,
                      initialFarmId,
                    });
                  }}
                  onNavigateAddBatch={({ farmId, product }) => {
                    navigation.navigate("AddBatch", {
                      farmId,
                      product,
                    });
                  }}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="FarmerCrop"
            options={{ title: t("screenFarmerCropsTitle") }}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["FarmerCrop"];

              return (
                <FarmerCropScreen
                  farmerId={params.farmerId}
                  initialFarmId={params.initialFarmId}
                  onSelectBatch={(batchId) => {
                    navigation.navigate("BatchDetail", { batchId });
                  }}
                  onEditBatch={(batch) => {
                    navigation.navigate("AddBatch", {
                      farmId: batch.farm_id,
                      batch,
                    });
                  }}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="AddProduct"
            options={({ navigation, route }) => {
              const goBackToFarm = () => {
                navigation.navigate("MainTabs", {
                  user: currentUser ?? initialParams?.user,
                  initialFarmId: (route.params as RootStackParamList["AddProduct"])
                    ?.initialFarmId,
                  initialTab: "farm",
                  initialTabRequestId: Date.now(),
                });
              };
              const backButton = (
                <HeaderBackButton
                  tintColor={uiTheme.colors.primary}
                  displayMode="minimal"
                  onPress={goBackToFarm}
                />
              );

              return {
                title: t("addProductTitle"),
                headerLeft: () => backButton,
                unstable_headerLeftItems: () => [
                  { type: "custom", element: backButton, hidesSharedBackground: true },
                ],
              };
            }}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["AddProduct"];
              const targetUser = currentUser ?? initialParams?.user;

              return (
                <AddProductScreen
                  farms={params.farms}
                  initialFarmId={params.initialFarmId}
                  onBack={(farmId) => {
                    navigation.navigate("MainTabs", {
                      user: targetUser,
                      initialFarmId: farmId,
                      initialTab: "farm",
                      initialTabRequestId: Date.now(),
                    });
                  }}
                  onProductAdded={(farmId) => {
                    navigation.navigate("MainTabs", {
                      user: targetUser,
                      initialFarmId: farmId,
                      initialTab: "farm",
                      initialTabRequestId: Date.now(),
                    });
                  }}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="AddBatch"
            options={({ route }) => ({
              title: (route.params as RootStackParamList["AddBatch"])?.batch
                ? t("editHarvestTitle")
                : t("addHarvestTitle"),
            })}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["AddBatch"];
              const targetUser = currentUser ?? initialParams?.user;

              return (
                <AddBatchScreen
                  farmId={params.farmId}
                  product={params.product}
                  batch={params.batch}
                  onSuccess={(farmId) => {
                    navigation.navigate("MainTabs", {
                      user: targetUser,
                      initialFarmId: farmId,
                      initialTab: "harvests",
                      initialTabRequestId: Date.now(),
                    });
                  }}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="BatchDetail"
            // Back to where the buyer came from: the filtered harvests or the farmer's profile.
            options={({ navigation }) => backToPrevious(navigation, t("screenBatchDetailTitle"))}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["BatchDetail"];

              return (
                <BatchDetailScreen
                  batchId={params.batchId}
                  onAdded={() => navigation.goBack()}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="ChooseHarvest"
            options={({ navigation }) => backToPrevious(navigation, t("screenChooseHarvestTitle"))}
          >
            {({ navigation, route }) => {
              const params = route.params as RootStackParamList["ChooseHarvest"];
              return (
                <ChooseHarvestScreen
                  batches={params.batches}
                  initialBatchId={params.initialBatchId}
                  onContinue={(batchId) => navigation.navigate("BatchDetail", { batchId })}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen name="Cart" options={{ title: t("cart") }}>
            {({ navigation }) => (
              <CartScreen
                onPurchaseSuccess={() => {
                  navigation.navigate("MainTabs", {
                    user: currentUser ?? initialParams?.user,
                    initialTab: "my-orders",
                    initialTabRequestId: Date.now(),
                  });
                }}
                onBrowse={() => navigation.goBack()}
              />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="ProductDetail"
            options={{ title: t("screenProductDetailTitle") }}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["ProductDetail"];

              return (
                <ProductDetailScreen
                  item={params.item}
                  onViewFarmerProfile={(farmerId, farmId) => {
                    navigation.navigate("FarmerProfile", {
                      farmerId,
                      initialFarmId: farmId,
                      isOwner: false,
                    });
                  }}
                  onAdded={() => navigation.goBack()}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="SettingsScreen"
            options={{
              title: t("settings"),
              headerBackTitle: "",
              headerBackButtonDisplayMode: "minimal",
            }}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["SettingsScreen"];
              const activeUser = currentUser ?? params.user;

              return (
                <SettingsScreen
                  onOpenSavedFarmers={() =>
                    navigation.navigate("SavedFarmers", { user: activeUser })
                  }
                  user={activeUser}
                  onLogout={() => handleLogout(navigation)}
                  onOpenPersonalInfo={() => navigation.navigate("PersonalInfo")}
                  onChangePassword={() => navigation.navigate("ChangePassword")}
                  onDeleteAccount={() => navigation.navigate("DeleteAccount")}
                  onOpenVerification={() => navigation.navigate("Verification")}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="PersonalInfo"
            options={({ navigation }) => backToPrevious(navigation, t("accountPersonalInfo"))}
          >
            {() =>
              currentUser ? (
                <PersonalInfoScreen user={currentUser} onSaved={setCurrentUser} />
              ) : null
            }
          </Stack.Screen>

          <Stack.Screen
            name="Reviews"
            options={({ navigation }) => backToPrevious(navigation, t("reviewsTitle"))}
          >
            {({ route }) => (
              <ReviewsScreen
                farmerId={route.params.farmerId}
                currentUserId={currentUser?.id ?? null}
              />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="Verification"
            options={({ navigation }) => backToPrevious(navigation, t("verificationMenu"))}
          >
            {() => <VerificationScreen />}
          </Stack.Screen>

          <Stack.Screen
            name="ChangePassword"
            options={({ navigation }) => backToPrevious(navigation, t("changePassword"))}
          >
            {({ navigation }) => (
              <ChangePasswordScreen onDone={() => navigation.goBack()} />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="DeleteAccount"
            options={({ navigation }) => backToPrevious(navigation, t("deleteAccount"))}
          >
            {({ navigation }) => (
              <DeleteAccountScreen
                onDeleted={async () => {
                  if (currentUser) await clearSearchHistory(currentUser.id);
                  await handleLogout(navigation);
                }}
              />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="ForgotPassword"
            options={({ navigation }) => backToPrevious(navigation, t("resetTitle"))}
          >
            {({ navigation, route }) => (
              <ForgotPasswordScreen
                initialEmail={route.params?.email}
                onSignedIn={(user) => {
                  playIntro();
                  setCurrentUser(user);
                  navigation.reset({
                    index: 0,
                    routes: [{ name: "MainTabs", params: { user } }],
                  });
                }}
              />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="SavedFarmers"
            options={{ title: t("savedFarmers") }}
          >
            {({ navigation, route }) => {
              const activeUser = currentUser ?? route.params.user;

              return (
                <MyFarmersScreen
                  userId={activeUser.id}
                  onSelectFarmer={(farmerId, farmId) =>
                    navigation.navigate("FarmerProfile", {
                      farmerId,
                      initialFarmId: farmId ?? null,
                      isOwner: false,
                    })
                  }
                />
              );
            }}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
      </ToastProvider>
      </CartProvider>
    </SafeAreaProvider>
  );
}

export default function App() {
  const [introRun, setIntroRun] = useState(1);

  return (
    <LanguageProvider>
      <View style={styles.appRoot}>
        <AppContent playIntro={() => setIntroRun((n) => n + 1)} />
        {introRun > 0 ? (
          <IntroSplash key={introRun} onFinish={() => setIntroRun(0)} />
        ) : null}
      </View>
    </LanguageProvider>
  );
}

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
  },
  bootContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: uiTheme.colors.background,
  },
});