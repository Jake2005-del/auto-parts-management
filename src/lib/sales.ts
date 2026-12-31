export type SalePriceItem = {
  id: string;
  quantity: number;
  selling_price: number | string | null;
};

export type SalePreviewLine = {
  item_id: string;
  quantity: number;
};

export type SaleFieldErrors = Record<string, string[]>;

export type SaleDraftValidationLine = {
  variantId: string | null;
  quantity: string | null;
};

const MAX_TOTAL_CENTS = 999999999999;

export function validateSaleDraft(
  customerId: string | null,
  discountAmount: string | null,
  lines: SaleDraftValidationLine[],
  validCustomerIds?: readonly string[],
  validVariantIds?: readonly string[],
): SaleFieldErrors {
  const errors: SaleFieldErrors = {};
  const addError = (field: string, message: string) => {
    errors[field] = [...(errors[field] ?? []), message];
  };

  if (customerId === null) {
    addError("customerId", "Choose a valid customer.");
  } else if (
    customerId.trim() &&
    (!Number.isSafeInteger(Number(customerId)) ||
      Number(customerId) <= 0 ||
      (validCustomerIds &&
        !validCustomerIds.includes(customerId.trim())))
  ) {
    addError("customerId", "Choose a valid customer.");
  }

  if (discountAmount === null) {
    addError(
      "discountAmount",
      "Enter a non-negative discount with up to two decimal places.",
    );
  } else {
    const normalizedDiscount = discountAmount.trim() || "0";
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(normalizedDiscount)) {
      addError(
        "discountAmount",
        "Enter a non-negative discount with up to two decimal places.",
      );
    }
  }

  const lineCount = Math.max(lines.length, 1);
  for (let index = 0; index < lineCount; index += 1) {
    const line = lines[index];
    const variantField = `variantId-${index}`;
    const quantityField = `quantity-${index}`;

    if (line?.variantId === null || !line?.variantId.trim()) {
      addError(variantField, "Select a part.");
    } else if (
      !Number.isSafeInteger(Number(line.variantId)) ||
      Number(line.variantId) <= 0 ||
      (validVariantIds && !validVariantIds.includes(line.variantId))
    ) {
      addError(variantField, "Select a valid stock part.");
    }

    if (line?.quantity === null || !line?.quantity.trim()) {
      addError(quantityField, "Enter a quantity.");
      continue;
    }

    if (!/^\d+$/.test(line.quantity.trim())) {
      addError(quantityField, "Enter a whole-number quantity.");
      continue;
    }

    const quantity = Number(line.quantity);
    if (
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      quantity > 2_147_483_647
    ) {
      addError(
        quantityField,
        "Quantity must be a positive whole number within the supported limit.",
      );
    }
  }

  return errors;
}

export function parsePkrCents(value: number | string | null) {
  if (value === null || value === "") return null;
  const match = String(value).trim().match(/^(\d{1,10})(?:\.(\d{1,2}))?$/);
  if (!match) return null;

  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const cents = whole * 100 + fraction;
  return Number.isSafeInteger(cents) && cents <= MAX_TOTAL_CENTS
    ? cents
    : null;
}

export function formatPkrCents(cents: number) {
  const safeCents = Number.isSafeInteger(cents) && cents >= 0 ? cents : 0;
  const whole = Math.floor(safeCents / 100);
  const fractional = String(safeCents % 100).padStart(2, "0");
  return `PKR ${whole.toLocaleString("en-PK")}.${fractional}`;
}

export function formatPkrPrice(value: number | string | null) {
  const cents = parsePkrCents(value);
  return cents === null ? "Not set" : formatPkrCents(cents);
}

export function calculateSalePreview(
  lines: SalePreviewLine[],
  items: SalePriceItem[],
  discountValue: number | string,
) {
  const itemById = new Map(items.map((item) => [item.id, item]));
  let subtotalCents = 0;
  let hasMissingPrice = false;
  let hasInsufficientStock = false;
  let hasInvalidLine = lines.length === 0;
  let exceedsMaximum = false;

  for (const line of lines) {
    const item = itemById.get(line.item_id);
    if (!item || !Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
      hasInvalidLine = true;
      continue;
    }

    if (line.quantity > item.quantity) hasInsufficientStock = true;
    const priceCents = parsePkrCents(item.selling_price);
    if (priceCents === null) {
      hasMissingPrice = true;
      continue;
    }

    const lineTotalCents = priceCents * line.quantity;
    if (!Number.isSafeInteger(lineTotalCents) || lineTotalCents > MAX_TOTAL_CENTS) {
      exceedsMaximum = true;
      continue;
    }
    subtotalCents += lineTotalCents;
    if (!Number.isSafeInteger(subtotalCents) || subtotalCents > MAX_TOTAL_CENTS) {
      exceedsMaximum = true;
    }
  }

  const normalizedDiscount = String(discountValue).trim() || "0";
  const discountCents = parsePkrCents(normalizedDiscount);
  if (discountCents === null) hasInvalidLine = true;
  const safeDiscountCents = discountCents ?? 0;
  const discountExceedsSubtotal = safeDiscountCents > subtotalCents;

  const messages: string[] = [];
  if (hasMissingPrice) messages.push("Set a selling price before issuing this sale.");
  if (hasInsufficientStock) messages.push("One or more quantities exceed current stock.");
  if (hasInvalidLine) messages.push("Complete every part and enter a valid discount.");
  if (discountExceedsSubtotal) messages.push("Discount cannot exceed the subtotal.");
  if (exceedsMaximum) messages.push("The sale total exceeds the supported amount.");

  return {
    subtotalCents,
    discountCents: safeDiscountCents,
    grandTotalCents: Math.max(0, subtotalCents - safeDiscountCents),
    canIssue:
      !hasMissingPrice &&
      !hasInsufficientStock &&
      !hasInvalidLine &&
      !discountExceedsSubtotal &&
      !exceedsMaximum,
    messages,
  };
}
