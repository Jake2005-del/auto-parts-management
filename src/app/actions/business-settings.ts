"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

const logoBucket = "business-logos";
const maxLogoBytes = 5 * 1024 * 1024;
const maxLogoDimension = 4096;

export type BusinessSettingsActionState = {
  error?: string;
  message?: string;
};

type LogoImage = {
  bytes: Uint8Array;
  contentType: "image/png" | "image/jpeg" | "image/webp";
  extension: "png" | "jpg" | "webp";
};

function readImageDimensions(
  bytes: Uint8Array,
  contentType: LogoImage["contentType"],
) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (contentType === "image/png" && bytes.length >= 24) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }

  if (contentType === "image/jpeg") {
    let offset = 2;
    while (offset + 3 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      while (bytes[offset] === 0xff) offset += 1;
      const marker = bytes[offset];
      offset += 1;

      if (
        marker === 0x00 ||
        marker === 0x01 ||
        marker === 0xd8 ||
        marker === 0xd9 ||
        (marker >= 0xd0 && marker <= 0xd7)
      ) {
        continue;
      }
      if (offset + 1 >= bytes.length) return null;

      const segmentLength = view.getUint16(offset);
      if (segmentLength < 2 || offset + segmentLength > bytes.length) {
        return null;
      }
      if (
        [
          0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd,
          0xce, 0xcf,
        ].includes(marker)
      ) {
        if (segmentLength < 7) return null;
        return {
          height: view.getUint16(offset + 3),
          width: view.getUint16(offset + 5),
        };
      }
      offset += segmentLength;
    }
    return null;
  }

  if (contentType === "image/webp" && bytes.length >= 20) {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const chunkType = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3],
      );
      const chunkLength = view.getUint32(offset + 4, true);
      const dataOffset = offset + 8;
      if (dataOffset + chunkLength > bytes.length) return null;

      if (chunkType === "VP8X" && chunkLength >= 10) {
        return {
          width:
            1 +
            bytes[dataOffset + 4] +
            (bytes[dataOffset + 5] << 8) +
            (bytes[dataOffset + 6] << 16),
          height:
            1 +
            bytes[dataOffset + 7] +
            (bytes[dataOffset + 8] << 8) +
            (bytes[dataOffset + 9] << 16),
        };
      }
      if (
        chunkType === "VP8 " &&
        chunkLength >= 10 &&
        bytes[dataOffset + 3] === 0x9d &&
        bytes[dataOffset + 4] === 0x01 &&
        bytes[dataOffset + 5] === 0x2a
      ) {
        return {
          width:
            (bytes[dataOffset + 6] | (bytes[dataOffset + 7] << 8)) & 0x3fff,
          height:
            (bytes[dataOffset + 8] | (bytes[dataOffset + 9] << 8)) & 0x3fff,
        };
      }
      if (
        chunkType === "VP8L" &&
        chunkLength >= 5 &&
        bytes[dataOffset] === 0x2f
      ) {
        return {
          width:
            1 + bytes[dataOffset + 1] + ((bytes[dataOffset + 2] & 0x3f) << 8),
          height:
            1 +
            ((bytes[dataOffset + 2] >> 6) |
              (bytes[dataOffset + 3] << 2) |
              ((bytes[dataOffset + 4] & 0x0f) << 10)),
        };
      }
      offset = dataOffset + chunkLength + (chunkLength % 2);
    }
  }

  return null;
}

async function requireBusinessSettingsOwner() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { supabase, error: "Sign in again before managing business settings." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Unable to verify business settings permissions.", {
      code: profileError.code,
    });
    return { supabase, error: "Unable to verify your permissions. Try again." };
  }
  if (profile?.role !== "owner") {
    return {
      supabase,
      error: "Only an Owner can manage business settings.",
    };
  }

  return { supabase, error: null };
}

function readText(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : null;
}

function validateSettings(values: {
  shopName: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  invoicePrefix: string | null;
  invoiceFooter: string | null;
}) {
  if (!values.shopName || values.shopName.length > 120) {
    return "Enter a shop name of 1 to 120 characters.";
  }
  if (values.address && values.address.length > 500) {
    return "Address must be 500 characters or fewer.";
  }
  if (values.phone && values.phone.length > 40) {
    return "Phone must be 40 characters or fewer.";
  }
  if (
    values.email &&
    (values.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))
  ) {
    return "Enter a valid email address.";
  }
  if (
    !values.invoicePrefix ||
    values.invoicePrefix.length > 32 ||
    !/^[A-Z0-9]+(?:-[A-Z0-9]+)*-$/.test(values.invoicePrefix.toUpperCase())
  ) {
    return "Use a prefix of letters/numbers separated by single hyphens and ending in a hyphen (for example, SAL-).";
  }
  if (values.invoiceFooter === null || values.invoiceFooter.length > 500) {
    return "Invoice footer must be 500 characters or fewer.";
  }
  return null;
}

async function inspectLogo(file: File): Promise<LogoImage | string> {
  if (file.size <= 0 || file.size > maxLogoBytes) {
    return "Choose a logo image that is 5 MB or smaller.";
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const isJpeg =
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;
  const isWebp =
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";

  const image: LogoImage | null = isPng
    ? { bytes, contentType: "image/png", extension: "png" }
    : isJpeg
      ? { bytes, contentType: "image/jpeg", extension: "jpg" }
      : isWebp
        ? { bytes, contentType: "image/webp", extension: "webp" }
        : null;
  if (!image) {
    return "Logo must be a valid PNG, JPEG, or WebP image. SVG files are not supported.";
  }

  const dimensions = readImageDimensions(bytes, image.contentType);
  if (
    !dimensions ||
    dimensions.width < 1 ||
    dimensions.height < 1 ||
    dimensions.width > maxLogoDimension ||
    dimensions.height > maxLogoDimension
  ) {
    return "Logo image dimensions must be valid and no larger than 4096 × 4096 pixels.";
  }
  return image;
}

export async function saveBusinessSettings(
  _previousState: BusinessSettingsActionState,
  formData: FormData,
): Promise<BusinessSettingsActionState> {
  const values = {
    shopName: readText(formData, "shopName"),
    address: readText(formData, "address"),
    phone: readText(formData, "phone"),
    email: readText(formData, "email")?.toLowerCase() ?? null,
    invoicePrefix: readText(formData, "invoicePrefix")?.toUpperCase() ?? null,
    invoiceFooter: readText(formData, "invoiceFooter"),
  };
  const validationError = validateSettings(values);
  if (validationError) return { error: validationError };

  const authorized = await requireBusinessSettingsOwner();
  if (authorized.error) return { error: authorized.error };

  const uploadedValue = formData.get("logo");
  const logoFile =
    uploadedValue instanceof File && uploadedValue.size > 0
      ? uploadedValue
      : null;
  const logoImage = logoFile ? await inspectLogo(logoFile) : null;
  if (typeof logoImage === "string") return { error: logoImage };

  const { data: currentSettings, error: settingsError } = await authorized.supabase
    .from("business_settings")
    .select("logo_object_path")
    .eq("id", 1)
    .maybeSingle();
  if (settingsError || !currentSettings) {
    console.error("Unable to load current business settings.", {
      code: settingsError?.code,
    });
    return { error: "Unable to load current settings. Try again." };
  }

  let logoObjectPath = currentSettings.logo_object_path;
  if (logoFile && logoImage && typeof logoImage !== "string") {
    logoObjectPath = `logos/${randomUUID()}.${logoImage.extension}`;
    const { error: uploadError } = await authorized.supabase.storage
      .from(logoBucket)
      .upload(logoObjectPath, logoImage.bytes, {
        cacheControl: "31536000",
        contentType: logoImage.contentType,
        upsert: false,
      });
    if (uploadError) {
      console.error("Unable to upload business logo.", {
        code: uploadError.name,
      });
      return { error: "Unable to upload the logo. Check the image and try again." };
    }
  }

  const { error: saveError } = await authorized.supabase.rpc(
    "save_business_settings",
    {
      p_shop_name: values.shopName,
      p_address: values.address || null,
      p_phone: values.phone || null,
      p_email: values.email || null,
      p_currency: "PKR",
      p_invoice_prefix: values.invoicePrefix,
      p_invoice_footer: values.invoiceFooter,
      p_logo_object_path: logoObjectPath,
    },
  );
  if (saveError) {
    console.error("Unable to save business settings.", {
      code: saveError.code,
    });
    return {
      error: logoFile
        ? "Settings were not saved. The uploaded logo is unused; retry or contact the project maintainer."
        : "Unable to save business settings. Review the values and try again.",
    };
  }

  revalidatePath("/settings");
  return { message: "Business settings saved." };
}

export async function removeBusinessLogo(
  _previousState: BusinessSettingsActionState,
  _formData: FormData,
): Promise<BusinessSettingsActionState> {
  void _previousState;
  void _formData;
  const authorized = await requireBusinessSettingsOwner();
  if (authorized.error) return { error: authorized.error };

  const { error } = await authorized.supabase.rpc("remove_business_logo");
  if (error) {
    console.error("Unable to remove active business logo.", {
      code: error.code,
    });
    return { error: "Unable to remove the active logo. Try again." };
  }

  revalidatePath("/settings");
  return { message: "Active logo removed. Issued invoices retain their saved logo." };
}
