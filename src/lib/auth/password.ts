const allowedSymbols = "!@#$%^&*()_+-=[]{};':\"\\|<>?,./`~";

export const passwordRequirements = [
  { id: "length", label: "At least 10 characters" },
  { id: "uppercase", label: "An uppercase letter" },
  { id: "lowercase", label: "A lowercase letter" },
  { id: "number", label: "A number" },
  { id: "symbol", label: "A symbol" },
] as const;

export function getPasswordRequirementStatus(password: string) {
  return {
    length: [...password].length >= 10,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    symbol: [...password].some((character) =>
      allowedSymbols.includes(character),
    ),
  };
}

export function isStrongPassword(password: string): boolean {
  return Object.values(getPasswordRequirementStatus(password)).every(Boolean);
}
