import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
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
import LoginScreen from "./src/screens/shared/LoginScreen";
import WelcomeTourScreen from "./src/screens/onboarding/WelcomeTourScreen";
import ProductDetailScreen from "./src/screens/buyer/ProductDetailScreen";
import { LanguageProvider, useLanguage } from "./src/i18n/LanguageContext";
import UnifiedTabs from "./src/navigation/UnifiedTabs";
import MyFarmersScreen from "./src/screens/buyer/MyFarmersScreen";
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
    initialTab?: "harvests" | "my-orders" | "farm";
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
  ProductDetail: { item: CatalogSearchItem };
  SettingsScreen: {
    user: User;
    initialFarmId?: number | null;
  };
  SavedFarmers: { user: User };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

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

  const handleLogout = async (navigation: any) => {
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
      <NavigationContainer>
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
            options={{ title: t("screenFarmerProfileTitle") }}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["FarmerProfile"];

              return (
                <FarmerProfileScreen
                  farmerId={params.farmerId}
                  initialFarmId={params.initialFarmId}
                  isOwner={params.isOwner}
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
            options={{ title: t("screenBatchDetailTitle") }}
          >
            {({ navigation, route }) => {
              const params =
                route.params as RootStackParamList["BatchDetail"];

              return (
                <BatchDetailScreen
                  batchId={params.batchId}
                  onPurchaseSuccess={() => {
                    navigation.navigate("MainTabs", {
                      user: currentUser ?? initialParams?.user,
                      initialTab: "my-orders",
                      initialTabRequestId: Date.now(),
                    });
                  }}
                />
              );
            }}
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
                  onPurchaseSuccess={() => {
                    navigation.navigate("MainTabs", {
                      user: currentUser ?? initialParams?.user,
                      initialTab: "my-orders",
                      initialTabRequestId: Date.now(),
                    });
                  }}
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
                  onUserUpdated={setCurrentUser}
                />
              );
            }}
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