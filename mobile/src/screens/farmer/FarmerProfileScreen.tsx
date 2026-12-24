import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { KEYBOARD_SCROLL_PROPS, revealViewInScroll } from "../../utils/keyboard";
import { Text, TextInput } from "../../components/FixedText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { Batch, Certification, Farm, FarmerProfile, Product } from "../../types";
import RoleToggle, { type AppMode } from "../../components/RoleToggle";
import { ProductIcon } from "../../components/ProductIcon";
import { batchClassText, batchQualityText, harvestAge, harvestGroups, harvestLabel, qualityGroups, sizeInline } from "../../utils/batchLabels";
import { getProductVarieties } from "../../data/earthProductVarieties";
import { isFarmerSaved, toggleSavedFarmer } from "../buyer/MyFarmersScreen";
import * as ImagePicker from "expo-image-picker";
import VerifiedBadge from "../../components/VerifiedBadge";
import CooperativeBadge from "../../components/CooperativeBadge";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { getMunicipalities, placeLabel } from "../../data/greeceMunicipalities";
import { formatArea, parseArea } from "../../utils/farmArea";
import CertificationBadges from "../../components/CertificationBadges";
import {
  CERTIFICATIONS,
  CERTIFICATION_STYLE,
  toggleCertification,
} from "../../data/certifications";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { getGreekRegionalUnit } from "../../data/greeceRegions";
import type { GreekRegionalUnit } from "../../data/greeceRegions";
import { uiTheme } from "../../theme/uiTheme";
import StarRating from "../../components/StarRating";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";

const SHEET_OVERLAP = 28;
const PRODUCT_ICON_SIZE = 110;

/** Box colours by available kilos: the same green, stronger the more there is
 * (under 1000, 1000 to 2000, 2000 and up). */
function stockColors(kg: number): { border: string; background: string; text: string } {
  const strength = kg < 1000 ? 0 : kg < 2000 ? 1 : 2;
  return {
    border: ["rgba(21, 128, 61, 0.35)", "rgba(21, 128, 61, 0.65)", "rgb(21, 128, 61)"][strength],
    background: ["rgba(21, 128, 61, 0.08)", "rgba(21, 128, 61, 0.2)", "rgba(21, 128, 61, 0.36)"][strength],
    text: uiTheme.colors.text,
  };
}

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
  /** Shown as a round back button over the cover photo. */
  onBack?: () => void;
  /** Buyers: open a lot to buy it. Shows the open lots under each product. */
  onSelectBatch?: (batchId: number) => void;
  /** Given only on the farmer's own tab: shows the buyer/farmer switch. */
  mode?: AppMode;
  onChangeMode?: (mode: AppMode) => void;
  /** Tapping the stars: the farmer's reviews. */
  onOpenReviews?: (farmerId: number) => void;
}

export default function FarmerProfileScreen({
  farmerId,
  initialFarmId = null,
  currentUserId = null,
  isOwner = false,
  onNavigateAddProduct,
  onNavigateAddBatch,
  onOpenSettings,
  onSelectBatch,
  onBack,
  mode,
  onChangeMode,
  onOpenReviews,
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
  // Farm whose products are in edit mode (each farm has its own ☰ button).
  const [editProductsFarmId, setEditProductsFarmId] = useState<number | null>(
    null
  );
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editProductVariety, setEditProductVariety] = useState<string | null>(
    null
  );
  const [editProductDescription, setEditProductDescription] = useState("");
  const [editProductCerts, setEditProductCerts] = useState<Certification[]>([]);
  const [savingProduct, setSavingProduct] = useState(false);

  const [showAddFarm, setShowAddFarm] = useState(false);
  const [farmName, setFarmName] = useState("");
  const [farmRegion, setFarmRegion] = useState<GreekRegionalUnit | "">("");
  const [farmMunicipality, setFarmMunicipality] = useState("");
  const [farmAltitude, setFarmAltitude] = useState("");
  const [farmArea, setFarmArea] = useState("");
  const [addingFarm, setAddingFarm] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const [editFarmId, setEditFarmId] = useState<number | null>(null);
  const [savingFarm, setSavingFarm] = useState(false);
  const [editFarmName, setEditFarmName] = useState("");
  const [editFarmRegion, setEditFarmRegion] = useState<GreekRegionalUnit | "">(
    ""
  );
  const [editFarmMunicipality, setEditFarmMunicipality] = useState("");
  const [editFarmAltitude, setEditFarmAltitude] = useState("");
  const [editFarmArea, setEditFarmArea] = useState("");

  // Lots buyers can buy, shown under each product.
  const showLots = !isOwner && !!onSelectBatch;
  const [openBatches, setOpenBatches] = useState<Batch[]>([]);
  useEffect(() => {
    if (!showLots) return;
    let cancelled = false;
    api
      .getBatches()
      .then((all) => {
        if (cancelled) return;
        setOpenBatches(
          all.filter((b) => b.status === "OPEN" && Number(b.remaining_quantity_kg) > 0)
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showLots, farmerId]);

  /** "+": open the lot to choose the quantity; with several lots, ask which. */
  const handleAddLot = (product: Product, lots: Batch[]) => {
    if (!onSelectBatch) return;
    if (lots.length === 1) {
      onSelectBatch(lots[0].id);
      return;
    }
    // The harvest date only helps when the choice spans more than one harvest.
    const severalHarvests = new Set(lots.map((lot) => lot.harvest_date)).size > 1;
    Alert.alert(product.name, t("chooseLot"), [
      ...lots.map((lot) => ({
        text: `${batchQualityText(lot, t) || t("batch")}${severalHarvests && lot.harvest_date ? ` · ${harvestLabel(lot, t)}` : ""} · ${Number(
          lot.remaining_quantity_kg
        )} kg · ${Number(lot.starting_price_per_kg).toFixed(2)} €/kg`,
        onPress: () => onSelectBatch(lot.id),
      })),
      { text: t("cancel"), style: "cancel" as const },
    ]);
  };

  const lotsFor = (farmId: number, product: Product) =>
    openBatches.filter(
      (b) =>
        b.farm_id === farmId &&
        b.product_name === product.name &&
        (!product.variety || !b.variety || b.variety === product.variety)
    );

  useEffect(() => {
    if (!currentUserId || isOwner) return;
    isFarmerSaved(currentUserId, farmerId).then(setIsSaved);
  }, [currentUserId, farmerId, isOwner]);

  const activeFarm: Farm | undefined = profile?.farms.find(
    (farm) => farm.id === selectedFarmId
  );

  // --- Scroll-spy: one list with every farm's products; the farm tabs
  // follow the scroll position, and tapping a tab scrolls to its farm. ---
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const tabsScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollYRef = useRef(0);
  const tabsHeightRef = useRef(0);
  const sheetYRef = useRef<number | null>(null);
  const productsCardYRef = useRef<number | null>(null);
  const productsListYRef = useRef<number | null>(null);
  const farmSectionYRef = useRef<Record<number, number>>({});
  const tabXRef = useRef<Record<number, number>>({});
  const spyLockUntilRef = useRef(0);
  const pendingScrollFarmIdRef = useRef<number | null>(initialFarmId);
  const stickAt = heroHeight - SHEET_OVERLAP - insets.top;
  const scrollY = useRef(new Animated.Value(0)).current;
  // Pulling down past the top stretches the cover so it always sits behind the
  // name; scaling by (1 + pull/H) and shifting by pull/2 keeps its top pinned.
  const heroStretchStyle = {
    transform: [
      {
        translateY: scrollY.interpolate({
          inputRange: [-heroHeight, 0],
          outputRange: [heroHeight / 2, 0],
          extrapolateRight: "clamp" as const,
        }),
      },
      {
        scale: scrollY.interpolate({
          inputRange: [-heroHeight, 0],
          outputRange: [2, 1],
          extrapolateRight: "clamp" as const,
        }),
      },
    ],
  };
  // Fade the name out before it scrolls past the top of the cover.
  const heroIdentityOpacity = scrollY.interpolate({
    inputRange: [Math.max(0, stickAt - 140), Math.max(1, stickAt - 50)],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });

  const getFarmSectionTop = (farmId: number): number | null => {
    const sectionY = farmSectionYRef.current[farmId];
    if (
      sheetYRef.current == null ||
      productsCardYRef.current == null ||
      productsListYRef.current == null ||
      sectionY == null
    ) {
      return null;
    }
    return (
      sheetYRef.current +
      productsCardYRef.current +
      productsListYRef.current +
      sectionY
    );
  };

  const scrollToFarm = (farmId: number, animated: boolean): boolean => {
    const top = getFarmSectionTop(farmId);
    if (top == null) return false;

    let target = Math.max(0, top - tabsHeightRef.current - 4);
    // The first farm is already on screen at the top: don't hide the hero.
    if (profile?.farms[0]?.id === farmId) {
      target = Math.min(target, scrollYRef.current);
    }

    spyLockUntilRef.current = Date.now() + 700;
    scrollRef.current?.scrollTo({ y: target, animated });
    return true;
  };

  const tryPendingFarmScroll = () => {
    const pendingId = pendingScrollFarmIdRef.current;
    if (pendingId == null || !profile) return;
    if (profile.farms[0]?.id === pendingId) {
      pendingScrollFarmIdRef.current = null;
      return;
    }
    if (scrollToFarm(pendingId, false)) {
      pendingScrollFarmIdRef.current = null;
    }
  };

  const handleSelectFarmTab = (farmId: number) => {
    setSelectedFarmId(farmId);
    scrollToFarm(farmId, true);
  };

  const syncActiveFarmWithScroll = (
    y: number,
    viewportHeight: number,
    contentHeight: number
  ) => {
    if (!profile || profile.farms.length < 2) return;
    if (Date.now() < spyLockUntilRef.current) return;

    const probe = y + tabsHeightRef.current + 12;
    let currentId = profile.farms[0].id;

    for (const farm of profile.farms) {
      const top = getFarmSectionTop(farm.id);
      if (top != null && top <= probe) currentId = farm.id;
    }

    // When the list can't scroll any further, the last farm is the one in view.
    const atBottom = y > 0 && y + viewportHeight >= contentHeight - 24;
    if (atBottom) currentId = profile.farms[profile.farms.length - 1].id;

    setSelectedFarmId((previous) =>
      previous === currentId ? previous : currentId
    );
  };

  useEffect(() => {
    if (selectedFarmId == null) return;
    const x = tabXRef.current[selectedFarmId];
    if (x == null) return;
    tabsScrollRef.current?.scrollTo({ x: Math.max(0, x - 40), animated: true });
  }, [selectedFarmId]);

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

  const handleToggleEditFarm = (farm: Farm) => {
    if (editFarmId === farm.id) {
      setEditFarmId(null);
      return;
    }

    setEditFarmName(farm.name);
    setEditFarmRegion(getGreekRegionalUnit(farm.region));
    setEditFarmMunicipality(farm.municipality ?? "");
    setEditFarmAltitude(
      farm.altitude_m != null ? String(farm.altitude_m) : ""
    );
    setEditFarmArea(
      farm.area_stremmata != null ? formatArea(farm.area_stremmata).replace(",", ".") : ""
    );
    setShowAddFarm(false);
    handleCloseEditProduct();
    setEditFarmId(farm.id);
  };

  const handleSaveFarm = async () => {
    if (editFarmId == null) return;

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

    const area = parseArea(editFarmArea);
    if (Number.isNaN(area)) {
      Alert.alert(t("error"), t("areaInvalid"));
      return;
    }

    setSavingFarm(true);

    try {
      await api.updateFarm(editFarmId, {
        name,
        region,
        municipality: editFarmMunicipality.trim() || null,
        altitude_m: altitude,
        area_stremmata: area,
      });

      setEditFarmId(null);
      setEditProductsFarmId(null);
      await loadProfile(false);
      Alert.alert(t("success"), t("farmUpdatedMessage"));
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("farmUpdateFailed"));
    } finally {
      setSavingFarm(false);
    }
  };

  const handleOpenAddProduct = (targetFarmId: number) => {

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
    if (onNavigateAddBatch) {
      onNavigateAddBatch({
        farmId: product.farm_id,
        product,
      });
    } else {
      Alert.alert(
        t("addHarvestTitle"),
        t("addBatchNavigatorMessage")
      );
    }
  };

  const handleOpenEditProduct = (product: Product) => {
    setEditingProduct(product);
    setEditProductVariety(product.variety ?? null);
    setEditProductDescription(product.description ?? "");
    setEditProductCerts(product.certifications ?? []);
  };

  const handleCloseEditProduct = () => {
    setEditingProduct(null);
    setEditProductVariety(null);
    setEditProductDescription("");
    setEditProductCerts([]);
  };

  const handleSaveProduct = async () => {
    if (!editingProduct) return;

    setSavingProduct(true);

    try {
      await api.updateFarmProduct(editingProduct.farm_id, editingProduct.id, {
        variety: editProductVariety,
        description: editProductDescription.trim() || null,
        certifications: editProductCerts,
      });
      handleCloseEditProduct();
      await loadProfile(false);
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("productUpdateFailed"));
    } finally {
      setSavingProduct(false);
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

    const parsedArea = parseArea(farmArea);
    if (Number.isNaN(parsedArea)) {
      Alert.alert(t("error"), t("areaInvalid"));
      return;
    }

    setAddingFarm(true);

    try {
      const created = await api.createFarm({
        name: cleanName,
        region: cleanRegion,
        municipality: farmMunicipality || undefined,
        altitude_m: parsedAltitude,
        area_stremmata: parsedArea,
      });

      setFarmName("");
      setFarmRegion("");
      setFarmMunicipality("");
      setFarmAltitude("");
      setFarmArea("");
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
      <Animated.View style={[styles.hero, { height: heroHeight }, heroStretchStyle]}>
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

      </Animated.View>

      <Animated.ScrollView
        ref={scrollRef}
        style={[styles.sheetScroll, { marginTop: insets.top }]}
        contentContainerStyle={[
          styles.sheetScrollContent,
          {
            paddingBottom: Math.max(insets.bottom, 16) + 24,
          },
        ]}
        stickyHeaderIndices={[1]}
        {...KEYBOARD_SCROLL_PROPS}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          {
            useNativeDriver: true,
            listener: (event: any) => {
          const y = event.nativeEvent.contentOffset.y;
          scrollYRef.current = y;
          const shouldShow = y < stickAt;

          setShowHeroInteractions((current) =>
            current === shouldShow ? current : shouldShow
          );
          syncActiveFarmWithScroll(
            y,
            event.nativeEvent.layoutMeasurement.height,
            event.nativeEvent.contentSize.height
          );
            },
          }
        )}
        scrollEventThrottle={16}
      >
        <View
          pointerEvents="box-none"
          style={{ height: stickAt }}
        >
          <Animated.View
            style={[
              styles.heroIdentity,
              { bottom: 16, opacity: heroIdentityOpacity },
            ]}
          >

            <View style={styles.heroInfo}>
              <Text style={styles.heroName}>{profile.full_name}</Text>
              {profile.is_verified ? (
                <VerifiedBadge
                  cooperative={profile.seller_type === "COOPERATIVE"}
                  style={styles.heroVerified}
                />
              ) : profile.seller_type === "COOPERATIVE" ? (
                <CooperativeBadge style={styles.heroVerified} />
              ) : null}

              <Pressable
                style={styles.heroRatingRow}
                onPress={onOpenReviews ? () => onOpenReviews(farmerId) : undefined}
                disabled={!onOpenReviews}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("reviewsTitle")}
              >
                <StarRating
                  value={profile.rating_average ?? 0}
                  size={17}
                  emptyColor="rgba(255, 255, 255, 0.75)"
                />
                <Text style={styles.heroRatingText}>
                  {profile.rating_count
                    ? `${(profile.rating_average ?? 0).toFixed(1)} (${profile.rating_count})`
                    : t("noRatingsYet")}
                </Text>
                {onOpenReviews ? (
                  <Ionicons name="chevron-forward" size={16} color="rgba(255, 255, 255, 0.85)" />
                ) : null}
              </Pressable>
            </View>
          </Animated.View>
        </View>

        <View
          style={styles.stickyTabs}
          onLayout={(event) => {
            tabsHeightRef.current = event.nativeEvent.layout.height;
          }}
        >
          <View style={styles.chromeBar}>
            {profile.farms.length > 0 ? (
              <ScrollView
                ref={tabsScrollRef}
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
                      onLayout={(event) => {
                        tabXRef.current[farm.id] = event.nativeEvent.layout.x;
                      }}
                      style={[
                        styles.chromeTab,
                        isSelected && styles.chromeTabActive,
                      ]}
                    >
                      <Pressable
                        style={styles.chromeTabLabel}
                        onPress={() => handleSelectFarmTab(farm.id)}
                        accessibilityRole="button"
                      >
                        <Text
                          style={[
                            styles.chromeTabText,
                            isSelected && styles.chromeTabTextActive,
                          ]}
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
        </View>

        <View
          style={styles.contentSheet}
          onLayout={(event) => {
            sheetYRef.current = event.nativeEvent.layout.y;
            tryPendingFarmScroll();
          }}
        >
          <View style={styles.farmSection}>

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
                  onChange={(unit) => {
                    if (unit !== farmRegion) setFarmMunicipality("");
                    setFarmRegion(unit);
                  }}
                  placeholder={t("regionalUnitPlaceholder")}
                  onOpen={(view) =>
                    revealViewInScroll(
                      scrollRef.current,
                      scrollYRef.current,
                      view,
                      insets.top + 80
                    )
                  }
                />

                {farmRegion ? (
                  <GreekRegionalUnitDropdown
                    value={farmMunicipality}
                    onChange={setFarmMunicipality}
                    options={getMunicipalities(farmRegion)}
                    placeholder={t("municipalityPlaceholder")}
                    emptyText={t("noMunicipalitiesFound")}
                    onOpen={(view) =>
                      revealViewInScroll(
                        scrollRef.current,
                        scrollYRef.current,
                        view,
                        insets.top + 80
                      )
                    }
                  />
                ) : null}

                <TextInput
                  style={styles.input}
                  placeholder={t("altitudeOptionalLabel")}
                  value={farmAltitude}
                  onChangeText={setFarmAltitude}
                  keyboardType="numeric"
                />

                <TextInput
                  style={styles.input}
                  placeholder={t("areaOptionalLabel")}
                  value={farmArea}
                  onChangeText={(text) => setFarmArea(sanitizeDecimalInput(text))}
                  keyboardType="decimal-pad"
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

          </View>

          <View
            style={styles.addedProductsCard}
            onLayout={(event) => {
              productsCardYRef.current = event.nativeEvent.layout.y;
              tryPendingFarmScroll();
            }}
          >
            {profile.farms.length > 0 ? (
              <View
                style={styles.verticalList}
                onLayout={(event) => {
                  productsListYRef.current = event.nativeEvent.layout.y;
                  tryPendingFarmScroll();
                }}
              >
                {profile.farms.map((farm, farmIndex) => {
                  const farmProducts = farm.products ?? [];
                  const isLastFarm = farmIndex === profile.farms.length - 1;

                  return (
                <View
                  key={farm.id}
                  style={
                    isLastFarm && profile.farms.length > 1
                      ? { minHeight: windowHeight * 0.75 }
                      : undefined
                  }
                  onLayout={(event) => {
                    farmSectionYRef.current[farm.id] =
                      event.nativeEvent.layout.y;
                    tryPendingFarmScroll();
                  }}
                >
                  <View
                    style={[
                      styles.productsHeaderRow,
                      farmIndex > 0 && styles.farmSectionHeaderSpaced,
                    ]}
                  >
                    <View style={styles.farmHeadingCol}>
                      <Text style={styles.productsHeading} numberOfLines={1}>
                        {farm.name}
                      </Text>

                      {farm.region || farm.altitude_m != null || farm.area_stremmata != null ? (
                        <View style={styles.farmMetaRow}>
                          {farm.region ? (
                            <>
                              <Ionicons
                                name="location-outline"
                                size={16}
                                color={uiTheme.colors.muted}
                              />
                              <Text style={styles.farmMetaText} numberOfLines={1}>
                                {placeLabel(farm.region, farm.municipality)}
                              </Text>
                            </>
                          ) : null}

                          {farm.altitude_m != null ? (
                            <>
                              <MaterialCommunityIcons
                                name="image-filter-hdr"
                                size={16}
                                color={uiTheme.colors.muted}
                                style={farm.region ? styles.farmMetaGap : undefined}
                              />
                              <Text style={styles.farmMetaText}>
                                {farm.altitude_m} m
                              </Text>
                            </>
                          ) : null}

                          {farm.area_stremmata != null ? (
                            <>
                              <MaterialCommunityIcons
                                name="texture-box"
                                size={16}
                                color={uiTheme.colors.muted}
                                style={
                                  farm.region || farm.altitude_m != null
                                    ? styles.farmMetaGap
                                    : undefined
                                }
                              />
                              <Text style={styles.farmMetaText}>
                                {formatArea(farm.area_stremmata)} {t("stremmataShort")}
                              </Text>
                            </>
                          ) : null}
                        </View>
                      ) : null}
                    </View>

                    {isOwner ? (
                      <View style={styles.productHeaderActions}>
                        {editProductsFarmId === farm.id ? (
                          <Pressable
                            style={[
                              styles.editProductsTopRightBtn,
                              editFarmId === farm.id &&
                                styles.editFarmHeaderBtnActive,
                            ]}
                            onPress={() => handleToggleEditFarm(farm)}
                            accessibilityRole="button"
                            accessibilityLabel={`${t("editFarmAccessibility")}: ${farm.name}`}
                          >
                            <Ionicons
                              name="create-outline"
                              size={26}
                              color={
                                editFarmId === farm.id
                                  ? uiTheme.colors.surface
                                  : uiTheme.colors.primary
                              }
                            />
                          </Pressable>
                        ) : null}

                        <Pressable
                          style={[
                            styles.editProductsTopRightBtn,
                            editProductsFarmId === farm.id &&
                              styles.editProductsTopRightBtnActive,
                          ]}
                          onPress={() => {
                            handleCloseEditProduct();
                            setEditFarmId(null);
                            setEditProductsFarmId((previous) =>
                              previous === farm.id ? null : farm.id
                            );
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`${t("editProductsAccessibility")}: ${farm.name}`}
                        >
                          <Ionicons
                            name={
                              editProductsFarmId === farm.id
                                ? "checkmark"
                                : "menu-outline"
                            }
                            size={30}
                            color={uiTheme.colors.primary}
                          />
                        </Pressable>
                      </View>
                    ) : null}
                  </View>

                  {isOwner && editFarmId === farm.id ? (
                    <View style={[styles.farmFormCard, styles.inlineFarmForm]}>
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
                        onChange={(unit) => {
                          if (unit !== editFarmRegion) setEditFarmMunicipality("");
                          setEditFarmRegion(unit);
                        }}
                        placeholder={t("regionalUnitPlaceholder")}
                        onOpen={(view) =>
                          revealViewInScroll(
                            scrollRef.current,
                            scrollYRef.current,
                            view,
                            insets.top + 80
                          )
                        }
                      />

                      {editFarmRegion ? (
                        <GreekRegionalUnitDropdown
                          value={editFarmMunicipality}
                          onChange={setEditFarmMunicipality}
                          options={getMunicipalities(editFarmRegion)}
                          placeholder={t("municipalityPlaceholder")}
                          emptyText={t("noMunicipalitiesFound")}
                          onOpen={(view) =>
                            revealViewInScroll(
                              scrollRef.current,
                              scrollYRef.current,
                              view,
                              insets.top + 80
                            )
                          }
                        />
                      ) : null}

                      <TextInput
                        style={styles.input}
                        placeholder={t("altitudeOptionalLabel")}
                        value={editFarmAltitude}
                        onChangeText={setEditFarmAltitude}
                        keyboardType="numeric"
                      />

                      <TextInput
                        style={styles.input}
                        placeholder={t("areaOptionalLabel")}
                        value={editFarmArea}
                        onChangeText={(text) => setEditFarmArea(sanitizeDecimalInput(text))}
                        keyboardType="decimal-pad"
                      />

                      <View style={styles.editFarmActions}>
                        <Pressable
                          style={styles.cancelFarmBtn}
                          onPress={() => setEditFarmId(null)}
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

                  {farmProducts.length === 0 ? (
                    <Text style={[styles.emptyText, styles.farmSectionEmpty]}>
                      {t("noFarmProducts")}
                    </Text>
                  ) : null}

                {farmProducts.map((product) => {
                  const isDeleting = deletingProductId === product.id;
                  const isEditing =
                    editProductsFarmId === farm.id &&
                    editingProduct?.id === product.id;
                  const varietyOptions = getProductVarieties(product.name);

                  return (
                    <React.Fragment key={product.id}>
                    <View style={styles.productRow}>
                      <View style={styles.productIconBox}>
                        <ProductIcon name={product.name} style={styles.productIconText} />
                      </View>

                      <View style={styles.productTextCol}>
                        <View style={styles.productHeadRow}>
                          <View style={styles.productTextCol}>
                            {/* The certification sits next to the name, not on a line of its own. */}
                            <View style={styles.productNameRow}>
                              <Text style={styles.productName}>
                                {product.name}
                              </Text>
                              <CertificationBadges codes={product.certifications} />
                            </View>
                            {product.variety ? (
                              <Text style={styles.productVariety} numberOfLines={1}>
                                {product.variety}
                              </Text>
                            ) : null}
                          </View>
                          {showLots && lotsFor(farm.id, product).length > 0 ? (
                            <Pressable
                              style={styles.addLotBtn}
                              onPress={() => handleAddLot(product, lotsFor(farm.id, product))}
                              accessibilityRole="button"
                              accessibilityLabel={`${t("addToCart")}: ${product.name}`}
                            >
                              <Ionicons name="add" size={26} color={uiTheme.colors.primary} />
                            </Pressable>
                          ) : null}
                        </View>
                        {product.description ? (
                          <Text style={styles.productDesc}>
                            {product.description}
                          </Text>
                        ) : null}
                        {showLots && lotsFor(farm.id, product).length === 0 ? (
                          <Text style={styles.noLotsText}>
                            {t("noLotsForProduct")}
                          </Text>
                        ) : null}
                          {showLots && lotsFor(farm.id, product).length > 0
                            ? harvestGroups(lotsFor(farm.id, product)).map((harvest) => (
                            <View key={harvest.key}>
                            {harvest.harvestDate ? (
                              <Text style={styles.harvestTitle}>
                                {harvestLabel({ harvest_date: harvest.harvestDate }, t)}
                                {harvestAge(harvest.harvestDate, t) ? (
                                  <Text style={styles.harvestAge}> · {harvestAge(harvest.harvestDate, t)}</Text>
                                ) : null}
                              </Text>
                            ) : null}
                            <View style={styles.gradeRow}>
                              {qualityGroups(harvest.lots).map(({ key, lots }) => {
                                // One box per quality of this harvest (at most three); its sizes are
                                // chosen after tapping it. One size: its own price; several: "Από".
                                const label = batchClassText(lots[0], t) || t("batch");
                                const qualityLine = label;
                                const sizeLine =
                                  lots.length === 1
                                    ? sizeInline(lots[0].size_label, t)
                                    : t("sizesCount").replace("{n}", String(lots.length));
                                const price = Math.min(...lots.map((lot) => Number(lot.starting_price_per_kg)));
                                const pricePrefix = lots.length > 1 ? `${t("priceFrom")} ` : "";
                                const kg = lots.reduce((sum, lot) => sum + Number(lot.remaining_quantity_kg), 0);
                                return (
                                  <Pressable
                                    key={key}
                                    style={[
                                      styles.gradeBox,
                                      {
                                        borderColor: stockColors(kg).border,
                                        backgroundColor: stockColors(kg).background,
                                      },
                                    ]}
                                    onPress={() => handleAddLot(product, lots)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`${product.name}, ${label}, ${price.toFixed(2)} €/kg, ${kg} kg`}
                                  >
                                    <Text
                                      style={[styles.gradeTitle, { color: stockColors(kg).text }]}
                                      numberOfLines={1}
                                      adjustsFontSizeToFit
                                    >
                                      {qualityLine}
                                    </Text>
                                    {sizeLine ? (
                                      <Text
                                        style={[styles.gradeSize, { color: stockColors(kg).text }]}
                                        numberOfLines={1}
                                        adjustsFontSizeToFit
                                      >
                                        {sizeLine}
                                      </Text>
                                    ) : null}
                                    <Text
                                      style={[styles.gradePrice, { color: stockColors(kg).text }]}
                                      numberOfLines={1}
                                      adjustsFontSizeToFit
                                    >
                                      {pricePrefix}{price.toFixed(2)} €/kg
                                    </Text>
                                    <Text
                                      style={[styles.gradeKg, { color: stockColors(kg).text }]}
                                      numberOfLines={1}
                                      adjustsFontSizeToFit
                                    >
                                      {kg} kg
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                            </View>
                          ))
                          : null}
                      </View>

                      {isOwner ? (
                        editProductsFarmId === farm.id ? (
                          <View style={styles.productEditActions}>
                          <Pressable
                            style={[
                              styles.editProductBtn,
                              isEditing && styles.editProductBtnActive,
                            ]}
                            onPress={() =>
                              isEditing
                                ? handleCloseEditProduct()
                                : handleOpenEditProduct(product)
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`${t("editProductTitle")}: ${
                              product.name
                            }`}
                          >
                            <Ionicons
                              name="create-outline"
                              size={24}
                              color={
                                isEditing
                                  ? uiTheme.colors.surface
                                  : uiTheme.colors.primary
                              }
                            />
                          </Pressable>
                          <Pressable
                            style={[
                              styles.deleteProductBtn,
                              isDeleting && styles.btnDisabled,
                            ]}
                            disabled={isDeleting}
                            onPress={() =>
                              handleDeleteProduct(
                                farm.id,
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
                          </View>
                        ) : (
                          <Pressable
                            style={styles.addCropBtn}
                            onPress={() => handleOpenAddBatch(product)}
                            accessibilityLabel={`${t(
                              "addHarvestAccessibilityPrefix"
                            )} ${product.name}`}
                          >
                            <Ionicons
                              name="add-circle-outline"
                              size={27}
                              color={uiTheme.colors.primary}
                            />
                          </Pressable>
                        )
                      ) : null}
                    </View>

                    {isOwner && isEditing ? (
                      <View style={styles.farmFormCard}>
                        <Text style={styles.cardTitle}>
                          {t("editProductTitle")}: {product.name}
                        </Text>

                        {varietyOptions.length > 0 ? (
                          <>
                            <Text style={styles.formLabel}>
                              {t("varietyOptional")}
                            </Text>
                            <View style={styles.varietyChips}>
                              {[null, ...varietyOptions].map((option) => {
                                const active = editProductVariety === option;

                                return (
                                  <Pressable
                                    key={option ?? "__none__"}
                                    style={[
                                      styles.varietyChip,
                                      active && styles.varietyChipActive,
                                    ]}
                                    onPress={() =>
                                      setEditProductVariety(option)
                                    }
                                  >
                                    <Text
                                      style={[
                                        styles.varietyChipText,
                                        active && styles.varietyChipTextActive,
                                      ]}
                                    >
                                      {option ?? t("noVariety")}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          </>
                        ) : null}

                        <Text style={styles.formLabel}>
                          {t("certificationsLabel")}
                        </Text>
                        <View style={styles.varietyChips}>
                          {CERTIFICATIONS.map((code) => {
                            const active = editProductCerts.includes(code);

                            return (
                              <Pressable
                                key={code}
                                style={[
                                  styles.varietyChip,
                                  active && styles.varietyChipActive,
                                ]}
                                onPress={() =>
                                  setEditProductCerts((current) =>
                                    toggleCertification(current, code)
                                  )
                                }
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: active }}
                              >
                                <Text
                                  style={[
                                    styles.varietyChipText,
                                    active && styles.varietyChipTextActive,
                                  ]}
                                >
                                  {active ? "✓ " : ""}
                                  {t(CERTIFICATION_STYLE[code].label)}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        <Text style={styles.certHint}>{t("certificationsHint")}</Text>

                        <Text style={styles.formLabel}>
                          {t("descriptionOptional")}
                        </Text>
                        <TextInput
                          style={[styles.input, styles.multilineInput]}
                          placeholder={t("descriptionPlaceholder")}
                          value={editProductDescription}
                          onChangeText={setEditProductDescription}
                          multiline
                        />

                        <View style={styles.editFarmActions}>
                          <Pressable
                            style={styles.cancelFarmBtn}
                            onPress={handleCloseEditProduct}
                            disabled={savingProduct}
                          >
                            <Text style={styles.cancelFarmBtnText}>
                              {t("cancel")}
                            </Text>
                          </Pressable>

                          <Pressable
                            style={[
                              styles.primaryBtn,
                              savingProduct && styles.btnDisabled,
                            ]}
                            onPress={handleSaveProduct}
                            disabled={savingProduct}
                          >
                            <Text style={styles.primaryBtnText}>
                              {savingProduct ? t("saving") : t("saveAction")}
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : null}
                    </React.Fragment>
                  );
                })}

                  {isOwner ? (
                    <Pressable
                      style={({ pressed }) => [
                        styles.addProductRow,
                        pressed && styles.addProductRowPressed,
                      ]}
                      onPress={() => handleOpenAddProduct(farm.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${t("addProductAccessibility")}: ${farm.name}`}
                    >
                      <View style={styles.addProductIconBox}>
                        <Ionicons
                          name="add"
                          size={34}
                          color={uiTheme.colors.primary}
                        />
                      </View>
                      <Text style={styles.addProductRowText}>
                        {t("addProductTitle")}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.emptyText}>
                {t("selectOrCreateFarmForProducts")}
              </Text>
            )}
          </View>
        </View>
      </Animated.ScrollView>

      {!showHeroInteractions ? (
        <View
          pointerEvents="none"
          style={[styles.statusBand, { height: insets.top }]}
        />
      ) : null}

      {showHeroInteractions ? (
        <View
          pointerEvents="box-none"
          style={[styles.heroInteractionLayer, { height: heroHeight }]}
        >
          {mode && onChangeMode ? (
            <View style={[styles.heroModeToggle, { top: Math.max(insets.top, 12) + 2 }]}>
              <RoleToggle mode={mode} onChange={onChangeMode} />
            </View>
          ) : null}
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

      {/* Always on top, also once the photo has scrolled away. */}
      {onBack ? (
        <Pressable
          style={[styles.heroActionBtn, styles.heroBackBtn, { top: Math.max(insets.top, 12) }]}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t("back")}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={24} color={uiTheme.colors.primary} />
        </Pressable>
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
  heroBackBtn: {
    position: "absolute",
    left: 16,
  },
  heroModeToggle: {
    position: "absolute",
    left: 16,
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
  heroVerified: {
    marginTop: 4,
    backgroundColor: "rgba(255, 255, 255, 0.92)",
  },
  heroName: {
    fontFamily:
      Platform.OS === "ios" ? "AvenirNext-DemiBold" : "sans-serif",
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.surface,
    textAlign: "left",
  },
  heroRatingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  heroRatingText: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.surface,
  },
  sheetScroll: {
    flex: 1,
    backgroundColor: "transparent",
  },
  sheetScrollContent: {
    flexGrow: 1,
  },
  stickyTabs: {
    backgroundColor: uiTheme.colors.background,
    borderTopLeftRadius: uiTheme.radius.card,
    borderTopRightRadius: uiTheme.radius.card,
    paddingHorizontal: 28,
    paddingTop: 12,
    paddingBottom: 10,
  },
  statusBand: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: uiTheme.colors.background,
  },
  farmSectionHeaderSpaced: {
    marginTop: 22,
  },
  farmSectionEmpty: {
    paddingVertical: 12,
  },
  contentSheet: {
    flexGrow: 1,
    backgroundColor: uiTheme.colors.background,
    paddingHorizontal: 16,
    paddingTop: 0,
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
    paddingHorizontal: 12,
    paddingTop: 0,
    paddingBottom: 12,
  },
  chromeBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "transparent",
    paddingHorizontal: 0,
    paddingTop: 0,
  },
  tabsScroll: {
    flex: 1,
  },
  chromeTabsRow: {
    gap: 8,
    alignItems: "center",
  },
  chromeTab: {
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
    fontSize: 15,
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
  editFarmHeaderBtnActive: {
    backgroundColor: uiTheme.colors.primary,
  },
  inlineFarmForm: {
    marginTop: 4,
    marginBottom: 8,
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
  farmHeadingCol: {
    flexShrink: 1,
    marginRight: 8,
  },
  farmMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 3,
    marginTop: 3,
  },
  productNameRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  certHint: {
    fontSize: 12,
    color: uiTheme.colors.muted,
    marginTop: -2,
  },
  farmMetaGap: {
    marginLeft: 8,
  },
  farmMetaText: {
    flexShrink: 1,
    fontSize: 14,
    color: uiTheme.colors.muted,
  },
  productsHeading: {
    flexShrink: 1,
    fontSize: 20,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  productHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addProductRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
  },
  addProductRowPressed: {
    opacity: 0.6,
  },
  addProductIconBox: {
    width: 92,
    height: 92,
    borderRadius: 22,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: uiTheme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  addProductRowText: {
    fontSize: 16,
    fontWeight: "600",
    color: uiTheme.colors.primary,
  },
  editProductsTopRightBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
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
  noLotsText: {
    fontSize: 13,
    color: uiTheme.colors.muted,
    marginTop: 4,
  },
  productHeadRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  addLotBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  harvestTitle: {
    marginTop: 18,
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.muted,
  },
  harvestAge: {
    fontWeight: "600",
    color: uiTheme.colors.primary,
  },
  gradeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 8,
  },
  gradeBox: {
    flexGrow: 1,
    flexBasis: "30%",
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: uiTheme.colors.primary,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    gap: 1,
  },
  gradeTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  gradeSize: {
    fontSize: 10,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  gradePrice: {
    fontSize: 13,
    fontWeight: "800",
    color: uiTheme.colors.text,
  },
  gradeKg: {
    fontSize: 12,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  productRow: {
    flexDirection: "row",
    // The fruit icon starts level with the product name, not in the middle of the harvests.
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.surfaceSoft,
    backgroundColor: "transparent",
  },
  productIconBox: {
    width: PRODUCT_ICON_SIZE,
    height: PRODUCT_ICON_SIZE,
    borderRadius: 26,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  productIconText: {
    fontSize: 70,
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
  // Same look as the subtitle on the home screen harvest cards.
  productVariety: {
    fontSize: 14,
    color: "#6b7280",
    marginTop: 1,
  },
  productDesc: {
    fontSize: 13,
    color: uiTheme.colors.muted,
    marginTop: 2,
  },
  addCropBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  productEditActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  editProductBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  editProductBtnActive: {
    backgroundColor: uiTheme.colors.primary,
  },
  formLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  multilineInput: {
    minHeight: 72,
    textAlignVertical: "top",
  },
  varietyChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  varietyChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: uiTheme.radius.pill,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    backgroundColor: uiTheme.colors.surface,
  },
  varietyChipActive: {
    backgroundColor: uiTheme.colors.primarySoft,
    borderColor: uiTheme.colors.primarySoft,
  },
  varietyChipText: {
    fontSize: 13,
    color: uiTheme.colors.text,
  },
  varietyChipTextActive: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
  },
  deleteProductBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#fee2e2",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteProductText: {
    fontSize: 25,
    lineHeight: 27,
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
  chromeTabLabel: {
    flexShrink: 0,
  },
  chromeTabEditBtn: {
    alignItems: "center",
    justifyContent: "center",
    padding: 2,
  },
});