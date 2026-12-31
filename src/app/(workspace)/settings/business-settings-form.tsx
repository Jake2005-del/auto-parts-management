"use client";

import Image from "next/image";
import { useActionState } from "react";

import {
  removeBusinessLogo,
  saveBusinessSettings,
  type BusinessSettingsActionState,
} from "@/app/actions/business-settings";

export type BusinessSettingsValues = {
  shop_name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  currency: "PKR";
  invoice_prefix: string;
  invoice_footer: string;
  logo_object_path: string | null;
};

export function BusinessSettingsForm({
  settings,
  logoUrl,
}: {
  settings: BusinessSettingsValues;
  logoUrl: string | null;
}) {
  const [saveState, saveAction, saving] = useActionState<
    BusinessSettingsActionState,
    FormData
  >(saveBusinessSettings, {});
  const [removeState, removeAction, removing] = useActionState<
    BusinessSettingsActionState,
    FormData
  >(removeBusinessLogo, {});

  return (
    <div className="business-settings">
      <section className="stock-card" aria-labelledby="business-details-title">
        <h2 id="business-details-title">Shop details</h2>
        <form action={saveAction} className="stock-form">
          {saveState.error && (
            <p className="form-message form-message-error" role="alert">
              {saveState.error}
            </p>
          )}
          {saveState.message && (
            <p className="form-message form-message-success" role="status">
              {saveState.message}
            </p>
          )}

          <label className="stock-field" htmlFor="shop-name">
            Shop name
            <input
              autoComplete="organization"
              id="shop-name"
              maxLength={120}
              name="shopName"
              required
              defaultValue={settings.shop_name}
            />
          </label>

          <label className="stock-field" htmlFor="shop-address">
            Address <span>(optional)</span>
            <textarea
              autoComplete="street-address"
              id="shop-address"
              maxLength={500}
              name="address"
              rows={3}
              defaultValue={settings.address ?? ""}
            />
          </label>

          <div className="business-settings-contact">
            <label className="stock-field" htmlFor="shop-phone">
              Phone <span>(optional)</span>
              <input
                autoComplete="tel"
                id="shop-phone"
                maxLength={40}
                name="phone"
                type="tel"
                defaultValue={settings.phone ?? ""}
              />
            </label>
            <label className="stock-field" htmlFor="shop-email">
              Email <span>(optional)</span>
              <input
                autoComplete="email"
                id="shop-email"
                maxLength={254}
                name="email"
                type="email"
                defaultValue={settings.email ?? ""}
              />
            </label>
          </div>

          <label className="stock-field" htmlFor="shop-currency">
            Currency
            <input id="shop-currency" readOnly value={settings.currency} />
            <small>PKR is the only supported currency in this version.</small>
          </label>

          <label className="stock-field" htmlFor="invoice-prefix">
            Invoice number prefix
            <input
              autoCapitalize="characters"
              id="invoice-prefix"
              maxLength={32}
              name="invoicePrefix"
              pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*-"
              required
              title="Use letters/numbers separated by single hyphens and end with a hyphen, for example SAL-."
              defaultValue={settings.invoice_prefix}
            />
            <small>
              The date and unique sequence are added after this prefix.
            </small>
          </label>

          <label className="stock-field" htmlFor="invoice-footer">
            Invoice footer
            <textarea
              id="invoice-footer"
              maxLength={500}
              name="invoiceFooter"
              rows={3}
              defaultValue={settings.invoice_footer}
            />
          </label>

          <div className="stock-field">
            <span>Shop logo</span>
            {logoUrl ? (
              <Image
                alt={`${settings.shop_name} logo`}
                className="business-settings-logo"
                height={120}
                loading="eager"
                src={logoUrl}
                unoptimized
                width={240}
              />
            ) : (
              <p className="form-message">No active logo.</p>
            )}
            <label htmlFor="shop-logo">Upload or replace logo</label>
            <input
              accept="image/png,image/jpeg,image/webp"
              id="shop-logo"
              name="logo"
              type="file"
            />
            <small>PNG, JPEG, or WebP; maximum 5 MB. SVG is not supported.</small>
          </div>

          <button className="button" disabled={saving} type="submit">
            {saving ? "Saving…" : "Save business settings"}
          </button>
        </form>
      </section>

      {settings.logo_object_path && (
        <section className="stock-card" aria-labelledby="remove-logo-title">
          <h2 id="remove-logo-title">Remove active logo</h2>
          <p>
            This affects future invoices only. Existing invoices keep their
            original logo.
          </p>
          <form action={removeAction} className="stock-form">
            {removeState.error && (
              <p className="form-message form-message-error" role="alert">
                {removeState.error}
              </p>
            )}
            {removeState.message && (
              <p className="form-message form-message-success" role="status">
                {removeState.message}
              </p>
            )}
            <button
              className="button button-secondary"
              disabled={removing}
              type="submit"
            >
              {removing ? "Removing…" : "Remove active logo"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
