import React, { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, View } from "react-native";
import { Text, TextInput } from "../../components/FixedText";
import BirthDateField from "../../components/BirthDateField";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { api } from "../../api/client";
import { getGreekRegionalUnit, type GreekRegionalUnit } from "../../data/greeceRegions";
import { useLanguage } from "../../i18n/LanguageContext";
import type { User } from "../../types";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { errorText, formStyles as s } from "./formStyles";

type Props = {
  user: User;
  onSaved: (user: User) => void;
};

function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const clean = (value: string) => value.trim() || null;

/** The user edits their own name, contact, business and delivery details. */
export default function PersonalInfoScreen({ user, onSaved }: Props) {
  const { t } = useLanguage();
  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [birthDate, setBirthDate] = useState<Date | null>(
    user.birth_date ? new Date(`${user.birth_date}T00:00:00`) : null
  );
  const [businessName, setBusinessName] = useState(user.business_name ?? "");
  const [vatNumber, setVatNumber] = useState(user.vat_number ?? "");
  const [region, setRegion] = useState<GreekRegionalUnit | "">(getGreekRegionalUnit(user.region));
  const [address, setAddress] = useState(user.delivery_address ?? "");
  const [city, setCity] = useState(user.delivery_city ?? "");
  const [postalCode, setPostalCode] = useState(user.delivery_postal_code ?? "");
  const [hasSorter, setHasSorter] = useState(user.has_sorter ?? false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!fullName.trim()) {
      Alert.alert(t("error"), t("fullNameRequired"));
      return;
    }
    const vat = vatNumber.replace(/\s/g, "");
    if (vat && !/^\d{9}$/.test(vat)) {
      Alert.alert(t("error"), t("accountVatInvalid"));
      return;
    }

    setSaving(true);
    try {
      const updated: User = await api.updateMe({
        full_name: fullName.trim(),
        phone: clean(phone),
        birth_date: birthDate ? toIsoDate(birthDate) : null,
        business_name: clean(businessName),
        vat_number: vat || null,
        region: region || null,
        delivery_address: clean(address),
        delivery_city: clean(city),
        delivery_postal_code: clean(postalCode),
        ...(user.farmer_enabled ? { has_sorter: hasSorter } : {}),
      });
      onSaved(updated);
      Alert.alert(t("accountSavedTitle"), t("accountSaved"));
    } catch (err) {
      Alert.alert(t("error"), errorText(err, t("error")));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.content} {...KEYBOARD_SCROLL_PROPS}>
      <Text style={s.section}>{t("accountSection")}</Text>
      <Text style={s.label}>{t("fullNamePlaceholder")}</Text>
      <TextInput
        style={s.input}
        value={fullName}
        onChangeText={setFullName}
        autoCapitalize="words"
        textContentType="name"
      />
      <Text style={s.label}>{t("emailPlaceholder")}</Text>
      <TextInput style={[s.input, s.inputReadOnly]} value={user.email} editable={false} />
      <Text style={s.hint}>{t("accountEmailHint")}</Text>
      <Text style={s.label}>{t("deliveryPhone")}</Text>
      <TextInput
        style={s.input}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
      />
      <Text style={s.label}>{t("birthDatePlaceholder")}</Text>
      <BirthDateField value={birthDate} onChange={setBirthDate} placeholder={t("birthDateAdd")} />

      <Text style={s.section}>{t("accountBusinessSection")}</Text>
      <Text style={s.label}>{t("accountBusinessName")}</Text>
      <TextInput
        style={s.input}
        value={businessName}
        onChangeText={setBusinessName}
        placeholder={t("businessNamePlaceholder")}
      />
      <Text style={s.label}>{t("accountVatNumber")}</Text>
      <TextInput
        style={s.input}
        value={vatNumber}
        onChangeText={setVatNumber}
        keyboardType="number-pad"
        maxLength={11}
      />
      <Text style={s.label}>{t("region")}</Text>
      <GreekRegionalUnitDropdown
        value={region}
        onChange={setRegion}
        placeholder={t("regionalUnitPlaceholder")}
      />

      {user.farmer_enabled ? (
        <>
          <Text style={s.section}>{t("sorterSection")}</Text>
          <View style={[s.row, { alignItems: "center" }]}>
            <Text style={[s.label, s.grow]}>{t("sorterLabel")}</Text>
            <Switch value={hasSorter} onValueChange={setHasSorter} accessibilityLabel={t("sorterLabel")} />
          </View>
          <Text style={s.hint}>{t("sorterHint")}</Text>
        </>
      ) : null}

      <Text style={s.section}>{t("accountDeliverySection")}</Text>
      <TextInput
        style={s.input}
        value={address}
        onChangeText={setAddress}
        placeholder={t("deliveryAddressPlaceholder")}
        textContentType="fullStreetAddress"
      />
      <View style={s.row}>
        <TextInput
          style={[s.input, s.grow]}
          value={city}
          onChangeText={setCity}
          placeholder={t("deliveryCity")}
          textContentType="addressCity"
        />
        <TextInput
          style={[s.input, s.postal]}
          value={postalCode}
          onChangeText={setPostalCode}
          placeholder={t("deliveryPostalCode")}
          keyboardType="number-pad"
          maxLength={5}
        />
      </View>

      <Pressable
        style={[s.primaryBtn, saving && s.btnDisabled]}
        onPress={() => void handleSave()}
        disabled={saving}
        accessibilityRole="button"
      >
        {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>{t("accountSave")}</Text>}
      </Pressable>
    </ScrollView>
  );
}
