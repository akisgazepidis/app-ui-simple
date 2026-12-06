import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { Farm, FarmerProfile, Product } from "../../types";
import { getProductEmoji } from "../../data/earthProductIcons";
import { isFarmerSaved, toggleSavedFarmer } from "../buyer/MyFarmersScreen";
import * as ImagePicker from "expo-image-picker";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { getGreekRegionalUnit } from "../../data/greeceRegions";
import type { GreekRegionalUnit } from "../../data/greeceRegions";
import { uiTheme } from "../../theme/uiTheme";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";

const SHEET_OVERLAP = 28;

interface FarmerProfileScreenProps {
  farmerId: number;
  initialFarmId?: number | null;
  currentUserId?: number | null;
  isOwner?: boolean;
  onNavigateAddProduct?: (params: {
    farms: Farm[];
    initialFarmId: number;
  }) => void;
  onNavigateAddBatch?: (params: {
    farmId: number;
    product: Product;
  }) => void;
  onOpenSettings?: () => void;
}

export default function FarmerProfileScreen({
  farmerId,
  initialFarmId = null,
  currentUserId = null,
  isOwner = false,
  onNavigateAddProduct,
  onNavigateAddBatch,
  onOpenSettings,
}: FarmerProfileScreenProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  const { height: windowHeight } = useWindowDimensions();
  const heroHeight = Math.min(400, Math.max(300, windowHeight * 0.42));

  const [showHeroInteractions, setShowHeroInteractions] = useState(true);
  
  const [profile, setProfile] = useState<FarmerProfile | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [selectedFarmId, setSelectedFarmId] = useState<number | null>(
    initialFarmId
  );
  const [loading, setLoading] = useState(true);
  const [deletingProductId, setDeletingProductId] = useState<number | null>(
    null
  );
  const [editProductsMode, setEditProductsMode] = useState(false);

  const [showAddFarm, setShowAddFarm] = useState(false);
  const [farmName, setFarmName] = useState("");
  const [farmRegion, setFarmRegion] = useState<GreekRegionalUnit | "">("");
  const [farmAltitude, setFarmAltitude] = useState("");
  const [addingFarm, setAddingFarm] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const [showEditFarm, setShowEditFarm] = useState(false);
  const [savingFarm, setSavingFarm] = useState(false);
  const [editFarmName, setEditFarmName] = useState("");
  const [editFarmRegion, setEditFarmRegion] = useState<GreekRegionalUnit | "">(
    ""
  );
  const [editFarmMunicipality, setEditFarmMunicipality] = useState("");
  const [editFarmAltitude, setEditFarmAltitude] = useState("");
  const [editFarmCertifications, setEditFarmCertifications] = useState("");
  const [editFarmHubName, setEditFarmHubName] = useState("");

  useEffect(() => {
    if (!currentUserId || isOwner) return;
    isFarmerSaved(currentUserId, farmerId).then(setIsSaved);
  }, [currentUserId, farmerId, isOwner]);

  const activeFarm: Farm | undefined = profile?.farms.find(
    (farm) => farm.id === selectedFarmId
  );

  const handleToggleSaveFarmer = async () => {
    if (!currentUserId || !profile) return;

    const savedNow = await toggleSavedFarmer(currentUserId, {
      farmerId: profile.id ?? farmerId,
      fullName: profile.full_name,
      region: activeFarm?.region ?? profile.farms[0]?.region ?? null,
      farmId: activeFarm?.id ?? profile.farms[0]?.id ?? null,
    });

    setIsSaved(savedNow);
  };

  const loadProfile = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);

      try {
        const data: FarmerProfile = await api.getFarmerProfile(farmerId);
        setProfile(data);

        setSelectedFarmId((previousSelectedId) => {
          if (data.farms.length === 0) return null;

          if (
            previousSelectedId &&
            data.farms.some((farm) => farm.id === previousSelectedId)
          ) {
            return previousSelectedId;
          }

          if (
            initialFarmId &&
            data.farms.some((farm) => farm.id === initialFarmId)
          ) {
            return initialFarmId;
          }

          return data.farms[0].id;
        });
      } catch (err: any) {
        Alert.alert(
          t("error"),
          err?.message || t("farmerProfileLoadFailed")
        );
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [farmerId, initialFarmId, t]
  );

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const [uploadingCover, setUploadingCover] = useState(false);

  const handleChangeAvatar = async () => {
    if (!isOwner || uploadingAvatar) return;

    setUploadingAvatar(true);

    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(t("error"), t("photoLibraryPermissionRequired"));
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      const uploadedProfile = await api.uploadAvatar({
        uri: asset.uri,
        name: asset.fileName ?? `avatar-${Date.now()}.jpg`,
        type: asset.mimeType ?? "image/jpeg",
      });

      setProfile((current) =>
        current
          ? { ...current, avatar_url: uploadedProfile.avatar_url }
          : current
      );
    } catch (error) {
      Alert.alert(
        t("error"),
        error instanceof Error
          ? error.message
          : t("farmerAvatarUploadFailed")
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangeCover = async () => {
    if (!isOwner || uploadingCover) return;

    setUploadingCover(true);

    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(t("error"), t("photoLibraryPermissionRequired"));
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [6, 5],
        quality: 0.85,
      });

      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      const uploadedCover = await api.uploadCover({
        uri: asset.uri,
        name: asset.fileName ?? `cover-${Date.now()}.jpg`,
        type: asset.mimeType ?? "image/jpeg",
      });

      setProfile((current) =>
        current
          ? { ...current, cover_url: uploadedCover.cover_url }
          : current
      );
    } catch (error) {
      Alert.alert(
        t("error"),
        error instanceof Error
          ? error.message
          : t("farmerCoverUploadFailed")
      );
    } finally {
      setUploadingCover(false);
    }
  };

  const handleOpenEditFarm = () => {
    if (!activeFarm) return;

    setEditFarmName(activeFarm.name);
    setEditFarmRegion(getGreekRegionalUnit(activeFarm.region));
    setEditFarmMunicipality(activeFarm.municipality ?? "");
    setEditFarmAltitude(
      activeFarm.altitude_m != null ? String(activeFarm.altitude_m) : ""
    );
    setEditFarmCertifications(activeFarm.certifications ?? "");
    setEditFarmHubName(activeFarm.hub_name ?? "");
    setShowAddFarm(false);
    setShowEditFarm(true);
  };

  const handleSaveFarm = async () => {
    if (!activeFarm) return;

    const name = editFarmName.trim();
    const region = editFarmRegion.trim();

    if (!name || !region) {
      Alert.alert(t("error"), t("farmNameRegionRequired"));
      return;
    }

    const altitudeText = editFarmAltitude.trim();
    const altitude = altitudeText ? Number(altitudeText) : null;

    if (altitudeText && !Number.isInteger(altitude)) {
      Alert.alert(t("error"), t("altitudeIntegerRequired"));
      return;
    }

    setSavingFarm(true);

    try {
      await api.updateFarm(activeFarm.id, {
        name,
        region,
        municipality: editFarmMunicipality.trim() || null,
        altitude_m: altitude,
        certifications: editFarmCertifications.trim() || null,
        hub_name: editFarmHubName.trim() || null,
      });

      setShowEditFarm(false);
      await loadProfile(false);
      Alert.alert(t("success"), t("farmUpdatedMessage"));
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("farmUpdateFailed"));
    } finally {
      setSavingFarm(false);
    }
  };

  const handleOpenAddProduct = () => {
    const targetFarmId = activeFarm?.id ?? profile?.farms[0]?.id ?? 0;

    if (onNavigateAddProduct) {
      onNavigateAddProduct({
        farms: profile?.farms ?? [],
        initialFarmId: targetFarmId,
      });
    } else {
      Alert.alert(
        t("addProductTitle"),
        t("addProductNavigatorMessage")
      );
    }
  };

  const handleOpenAddBatch = (product: Product) => {
    if (!activeFarm) return;

    if (onNavigateAddBatch) {
      onNavigateAddBatch({
        farmId: activeFarm.id,
        product,
      });
    } else {
      Alert.alert(
        t("addHarvestTitle"),
        t("addBatchNavigatorMessage")
      );
    }
  };

  const handleDeleteProduct = (
    farmId: number,
    productId: number,
    productName: string
  ) => {
    Alert.alert(
      t("deleteProductTitle"),
      `${t("deleteProductPrompt")} "${productName}"?`,
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("deleteAction"),
          style: "destructive",
          onPress: async () => {
            setDeletingProductId(productId);

            try {
              await api.deleteFarmProduct(farmId, productId);
              await loadProfile();
            } catch (err: any) {
              Alert.alert(
                t("error"),
                err?.message || t("deleteProductFailed")
              );
            } finally {
              setDeletingProductId(null);
            }
          },
        },
      ]
    );
  };

  const handleCreateFarm = async () => {
    const cleanName = farmName.trim();
    const cleanRegion = farmRegion.trim();

    if (!cleanName || !cleanRegion) {
      Alert.alert(t("error"), t("farmNameRegionRequired"));
      return;
    }

    const altitudeText = farmAltitude.trim();
    const parsedAltitude = altitudeText ? Number(altitudeText) : null;

    if (
      altitudeText &&
      (parsedAltitude === null || Number.isNaN(parsedAltitude))
    ) {
      Alert.alert(t("error"), t("altitudeMustBeNumber"));
      return;
    }

    setAddingFarm(true);

    try {
      const created = await api.createFarm({
        name: cleanName,
        region: cleanRegion,
        altitude_m: parsedAltitude,
      });

      setFarmName("");
      setFarmRegion("");
      setFarmAltitude("");
      setShowAddFarm(false);
      setSelectedFarmId(created.id);
      await loadProfile();
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("farmSaveFailed"));
    } finally {
      setAddingFarm(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="small" color={uiTheme.colors.primary} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>{t("farmerProfileNotFound")}</Text>
      </View>
    );
  }

  const initials = profile.full_name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <View style={styles.profileScreen}>
      <View style={[styles.hero, { height: heroHeight }]}>
        {profile.cover_url ? (
          <Image
            source={{ uri: profile.cover_url }}
            style={styles.heroImage}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.heroEmpty}>
            <Ionicons
              name="image-outline"
              size={40}
              color={uiTheme.colors.primary}
            />
          </View>
        )}

        <View style={styles.heroScrim} />

      </View>

      <ScrollView
        style={styles.sheetScroll}
        contentContainerStyle={[
          styles.sheetScrollContent,
          {
            paddingBottom: Math.max(insets.bottom, 16) + 24,
          },
        ]}
        onScroll={(event) => {
          const shouldShow =
            event.nativeEvent.contentOffset.y < heroHeight - SHEET_OVERLAP;

          setShowHeroInteractions((current) =>
            current === shouldShow ? current : shouldShow
          );
        }}
        scrollEventThrottle={16}
      >
        <View
          pointerEvents="box-none"
          style={{ height: heroHeight - SHEET_OVERLAP }}
        >
          <View style={[styles.heroIdentity, { bottom: 16 }]}>

            <View style={styles.heroInfo}>
              <Text style={styles.heroName}>{profile.full_name}</Text>

              {activeFarm?.region ||
              profile.region ||
              activeFarm?.altitude_m != null ? (
                <View style={styles.heroRegionRow}>
                  {activeFarm?.region || profile.region ? (
                    <>
                      <Ionicons
                        name="location-outline"
                        size={15}
                        color={uiTheme.colors.surface}
                      />
                      <Text style={styles.heroRegion}>
                        {activeFarm?.region ?? profile.region}
                      </Text>
                    </>
                  ) : null}

                  {activeFarm?.altitude_m != null ? (
                    <>
                      <MaterialCommunityIcons
                        name="image-filter-hdr"
                        size={16}
                        color={uiTheme.colors.surface}
                      />
                      <Text style={styles.heroRegion}>
                        {activeFarm.altitude_m} m
                      </Text>
                    </>
                  ) : null}

                  {isOwner && activeFarm ? (
                    <Pressable
                      style={styles.heroFarmEditBtn}
                      onPress={handleOpenEditFarm}
                      accessibilityRole="button"
                      accessibilityLabel={t("editFarmAccessibility")}
                      hitSlop={8}
                    >
                      <Ionicons
                        name="pencil"
                        size={14}
                        color={uiTheme.colors.primary}
                      />
                    </Pressable>
                  ) : null}

                </View>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.contentSheet}>
          <View style={styles.farmSection}>
            <View style={styles.chromeBar}>
              {profile.farms.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chromeTabsRow}
                  style={styles.tabsScroll}
                >
                  {profile.farms.map((farm) => {
                    const isSelected = farm.id === activeFarm?.id;

                    return (
                      <View
                        key={farm.id}
                        style={[
                          styles.chromeTab,
                          isSelected && styles.chromeTabActive,
                        ]}
                      >
                        <Pressable
                          style={styles.chromeTabLabel}
                          onPress={() => setSelectedFarmId(farm.id)}
                          accessibilityRole="button"
                        >
                          <Text
                            style={[
                              styles.chromeTabText,
                              isSelected && styles.chromeTabTextActive,
                            ]}
                            numberOfLines={1}
                          >
                            {farm.name}
                          </Text>
                        </Pressable>

                      </View>
                    );
                  })}
                </ScrollView>
              ) : (
                <Text style={[styles.emptyText, styles.tabsScroll]}>
                  {t("noFarmAddedYet")}
                </Text>
              )}

              {isOwner ? (
                <Pressable
                  style={[
                    styles.chromeAddBtn,
                    showAddFarm && styles.chromeAddBtnActive,
                  ]}
                  onPress={() => setShowAddFarm((previous) => !previous)}
                  accessibilityLabel={t("addFarmAccessibility")}
                >
                  <Text
                    style={[
                      styles.chromeAddText,
                      showAddFarm && styles.chromeAddTextActive,
                    ]}
                  >
                    {showAddFarm ? "×" : "+"}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {isOwner && showAddFarm ? (
              <View style={styles.farmFormCard}>
                <Text style={styles.cardTitle}>{t("newFarmTitle")}</Text>

                <TextInput
                  style={styles.input}
                  placeholder={t("farmNamePlaceholder")}
                  value={farmName}
                  onChangeText={setFarmName}
                />

                <GreekRegionalUnitDropdown
                  value={farmRegion}
                  onChange={(unit) => setFarmRegion(unit)}
                  placeholder={t("regionalUnitPlaceholder")}
                />

                <TextInput
                  style={styles.input}
                  placeholder={t("altitudeOptionalLabel")}
                  value={farmAltitude}
                  onChangeText={setFarmAltitude}
                  keyboardType="numeric"
                />

                <Pressable
                  style={[styles.primaryBtn, addingFarm && styles.btnDisabled]}
                  onPress={handleCreateFarm}
                  disabled={addingFarm}
                >
                  <Text style={styles.primaryBtnText}>
                    {addingFarm ? t("saving") : t("saveFarmButton")}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {isOwner && showEditFarm && activeFarm ? (
              <View style={styles.farmFormCard}>
                <Text style={styles.cardTitle}>
                  {t("editFarmAccessibility")}
                </Text>

                <TextInput
                  style={styles.input}
                  placeholder={t("farmNamePlaceholder")}
                  value={editFarmName}
                  onChangeText={setEditFarmName}
                />

                <GreekRegionalUnitDropdown
                  value={editFarmRegion}
                  onChange={(unit) => setEditFarmRegion(unit)}
                  placeholder={t("regionalUnitPlaceholder")}
                />

                <TextInput
                  style={styles.input}
                  placeholder={t("municipalityPlaceholder")}
                  value={editFarmMunicipality}
                  onChangeText={setEditFarmMunicipality}
                />

                <TextInput
                  style={styles.input}
                  placeholder={t("altitudeOptionalLabel")}
                  value={editFarmAltitude}
                  onChangeText={setEditFarmAltitude}
                  keyboardType="numeric"
                />

                <TextInput
                  style={styles.input}
                  placeholder={t("certificationsPlaceholder")}
                  value={editFarmCertifications}
                  onChangeText={setEditFarmCertifications}
                />

                <TextInput
                  style={styles.input}
                  placeholder={t("collectionPointPlaceholder")}
                  value={editFarmHubName}
                  onChangeText={setEditFarmHubName}
                />

                <View style={styles.editFarmActions}>
                  <Pressable
                    style={styles.cancelFarmBtn}
                    onPress={() => setShowEditFarm(false)}
                    disabled={savingFarm}
                  >
                    <Text style={styles.cancelFarmBtnText}>{t("cancel")}</Text>
                  </Pressable>

                  <Pressable
                    style={[styles.primaryBtn, savingFarm && styles.btnDisabled]}
                    onPress={handleSaveFarm}
                    disabled={savingFarm}
                  >
                    <Text style={styles.primaryBtnText}>
                      {savingFarm ? t("saving") : t("saveAction")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>

          <View style={styles.addedProductsCard}>
            <View style={styles.productsHeaderRow}>
              <Text style={styles.productsHeading}>
                {t("farmProductsTitle")}
              </Text>

              {isOwner ? (
                <View style={styles.productHeaderActions}>
                  {activeFarm ? (
                    <Pressable
                      style={styles.addProductHeaderBtn}
                      onPress={handleOpenAddProduct}
                      accessibilityRole="button"
                      accessibilityLabel={t("addProductAccessibility")}
                    >
                      <Ionicons
                        name="add"
                        size={22}
                        color={uiTheme.colors.primary}
                      />
                    </Pressable>
                  ) : null}

                  <Pressable
                    style={[
                      styles.editProductsTopRightBtn,
                      editProductsMode && styles.editProductsTopRightBtnActive,
                    ]}
                    onPress={() =>
                      setEditProductsMode((previous) => !previous)
                    }
                    accessibilityRole="button"
                    accessibilityLabel={t("editProductsAccessibility")}
                  >
                    <Ionicons
                      name={editProductsMode ? "checkmark" : "menu-outline"}
                      size={18}
                      color={uiTheme.colors.primary}
                    />
                  </Pressable>
                </View>
              ) : null}
            </View>

            {activeFarm?.products && activeFarm.products.length > 0 ? (
              <View style={styles.verticalList}>
                {activeFarm.products.map((product) => {
                  const isDeleting = deletingProductId === product.id;

                  return (
                    <View key={product.id} style={styles.productRow}>
                      <View style={styles.productIconBox}>
                        <Text style={styles.productIconText}>
                          {getProductEmoji(product.name)}
                        </Text>
                      </View>

                      <View style={styles.productTextCol}>
                        <Text style={styles.productName}>
                          {product.name}
                          {product.variety ? ` · ${product.variety}` : ""}
                        </Text>
                        {product.description ? (
                          <Text style={styles.productDesc}>
                            {product.description}
                          </Text>
                        ) : null}
                      </View>

                      {isOwner ? (
                        editProductsMode ? (
                          <Pressable
                            style={[
                              styles.deleteProductBtn,
                              isDeleting && styles.btnDisabled,
                            ]}
                            disabled={isDeleting}
                            onPress={() =>
                              handleDeleteProduct(
                                activeFarm.id,
                                product.id,
                                product.name
                              )
                            }
                            accessibilityLabel={`${t(
                              "deleteProductAccessibilityPrefix"
                            )} ${product.name}`}
                          >
                            <Text style={styles.deleteProductText}>
                              {isDeleting ? "…" : "×"}
                            </Text>
                          </Pressable>
                        ) : (
                          <Pressable
                            style={styles.addCropBtn}
                            onPress={() => handleOpenAddBatch(product)}
                            accessibilityLabel={`${t(
                              "addHarvestAccessibilityPrefix"
                            )} ${product.name}`}
                          >
                            <Ionicons
                              name="leaf-outline"
                              size={18}
                              color={uiTheme.colors.primary}
                            />
                          </Pressable>
                        )
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.emptyText}>
                {activeFarm
                  ? t("noFarmProducts")
                  : t("selectOrCreateFarmForProducts")}
              </Text>
            )}
          </View>
        </View>
      </ScrollView>
      
      {showHeroInteractions ? (
        <View
          pointerEvents="box-none"
          style={[styles.heroInteractionLayer, { height: heroHeight }]}
        >
          <View style={[styles.heroActions, { top: Math.max(insets.top, 12) }]}>
            {isOwner ? (
              <Pressable
                style={styles.heroActionBtn}
                onPress={handleChangeCover}
                disabled={uploadingCover}
                accessibilityRole="button"
                accessibilityLabel={t("changeFarmerCoverPhoto")}
              >
                {uploadingCover ? (
                  <ActivityIndicator size="small" color={uiTheme.colors.primary} />
                ) : (
                  <Ionicons
                    name="camera-outline"
                    size={20}
                    color={uiTheme.colors.primary}
                  />
                )}
              </Pressable>
            ) : null}

            {onOpenSettings ? (
              <Pressable
                style={styles.heroActionBtn}
                onPress={onOpenSettings}
                accessibilityRole="button"
                accessibilityLabel={t("settings")}
                hitSlop={8}
              >
                <Ionicons
                  name="person-outline"
                  size={20}
                  color={uiTheme.colors.primary}
                />
              </Pressable>
            ) : null}
          </View>

          {!isOwner && currentUserId ? (
            <Pressable
              style={styles.heroSaveOverlay}
              onPress={handleToggleSaveFarmer}
              accessibilityLabel={
                isSaved ? t("removeSavedFarmer") : t("farmerSaveAccessibility")
              }
            >
              <Ionicons
                name={isSaved ? "heart" : "heart-outline"}
                size={22}
                color={isSaved ? "#dc2626" : uiTheme.colors.primary}
              />
            </Pressable>
          ) : null}
        </View>
      ) : null}

    </View>
  );
}

const styles = StyleSheet.create({
  profileScreen: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  hero: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    overflow: "hidden",
    backgroundColor: uiTheme.colors.primarySoft,
  },
  heroImage: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  heroEmpty: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: uiTheme.colors.primarySoft,
  },
  heroScrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(17, 24, 39, 0.28)",
  },
  heroActions: {
    position: "absolute",
    right: 16,
    flexDirection: "row",
    gap: 8,
  },
  heroActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroIdentity: {
    position: "absolute",
    left: 20,
    right: 20,
    bottom: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    justifyContent: "flex-start",
  },
  heroInfo: {
    maxWidth: "85%",
    flexShrink: 1,
    gap: 4,
  },
  heroName: {
    fontFamily:
      Platform.OS === "ios" ? "AvenirNext-DemiBold" : "sans-serif",
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.surface,
    textAlign: "left",
  },
  heroRegion: {
    fontFamily:
      Platform.OS === "ios" ? "AvenirNext-Medium" : "sans-serif",
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.surface,
    textAlign: "left",
  },
  sheetScroll: {
    flex: 1,
    backgroundColor: "transparent",
  },
  sheetScrollContent: {
    flexGrow: 1,
  },
  contentSheet: {
    flexGrow: 1,
    backgroundColor: uiTheme.colors.background,
    borderTopLeftRadius: uiTheme.radius.card,
    borderTopRightRadius: uiTheme.radius.card,
    paddingHorizontal: 16,
    paddingTop: 20,
    gap: 12,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    backgroundColor: uiTheme.colors.background,
  },
  headerCard: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    paddingHorizontal: 18,
    paddingVertical: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
  },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 20,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  headerInfo: {
    flex: 1,
    gap: 3,
  },
  farmerName: {
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  logoutIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  farmSection: {
    backgroundColor: uiTheme.colors.background,
    borderRadius: uiTheme.radius.card,
    padding: 12,
    gap: 12,
  },
  chromeBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "transparent",
    paddingHorizontal: 0,
    paddingTop: 4,
  },
  tabsScroll: {
    flex: 1,
  },
  chromeTabsRow: {
    gap: 8,
    alignItems: "center",
  },
  chromeTab: {
    maxWidth: 160,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: uiTheme.colors.background,
    borderRadius: uiTheme.radius.pill,
    flexDirection: "row"
  },
  chromeTabActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  chromeTabText: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  chromeTabTextActive: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
  },
  chromeAddBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginLeft: 8,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  chromeAddBtnActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  chromeAddText: {
    fontSize: 20,
    lineHeight: 23,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  chromeAddTextActive: {
    color: uiTheme.colors.primary,
  },
  farmFormCard: {
    backgroundColor: uiTheme.colors.surface,
    borderRadius: uiTheme.radius.control,
    padding: 16,
    gap: 10,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  editFarmBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: uiTheme.colors.surface,
    borderWidth: 1,
    borderColor: uiTheme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  editFarmActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 10,
  },
  cancelFarmBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cancelFarmBtnText: {
    color: uiTheme.colors.muted,
    fontWeight: "600",
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  primaryBtn: {
    backgroundColor: uiTheme.colors.primarySoft,
    paddingVertical: 12,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
  },
  primaryBtnText: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
    fontSize: 15,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  addedProductsCard: {
    backgroundColor: "transparent",
    padding: 0,
    gap: 10,
  },
  productsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  productsHeading: {
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  productHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addProductHeaderBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  editProductsTopRightBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  editProductsTopRightBtnActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  verticalList: {
    gap: 0,
    marginTop: 2,
  },
  productRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.surfaceSoft,
    backgroundColor: "transparent",
  },
  productIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  productIconText: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  productTextCol: {
    flex: 1,
  },
  productName: {
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  productDesc: {
    fontSize: 13,
    color: uiTheme.colors.muted,
    marginTop: 2,
  },
  addCropBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteProductBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#fee2e2",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteProductText: {
    fontSize: 16,
    lineHeight: 18,
    fontWeight: "700",
    color: "#b91c1c",
  },
  emptyText: {
    fontSize: 14,
    color: uiTheme.colors.muted,
  },
  saveFarmerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarWrapper: {
    width: 68,
    height: 68,
    position: "relative",
  },
  heroInteractionLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    elevation: 10,
  },
  heroAvatarEditOverlay: {
    position: "absolute",
    left: 66,
    bottom: SHEET_OVERLAP + 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  heroSaveOverlay: {
    position: "absolute",
    right: 20,
    bottom: SHEET_OVERLAP + 30,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroRegionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 5,
  },
  chromeTabLabel: {
    flexShrink: 1,
  },
  chromeTabEditBtn: {
    alignItems: "center",
    justifyContent: "center",
    padding: 2,
  },
  heroFarmEditBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
});