"use server";

import { redirect } from "next/navigation";

import { isStrongPassword } from "@/lib/auth/password";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthActionState = {
  error?: string;
  message?: string;
};

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function signUp(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const emailValue = formData.get("email");
  const passwordValue = formData.get("password");
  const confirmPasswordValue = formData.get("confirmPassword");

  if (
    typeof emailValue !== "string" ||
    typeof passwordValue !== "string" ||
    typeof confirmPasswordValue !== "string"
  ) {
    return { error: "Enter a valid email address and both password fields." };
  }

  const email = emailValue.trim();
  if (!isEmail(email)) {
    return { error: "Enter a valid email address." };
  }

  if (!isStrongPassword(passwordValue)) {
    return {
      error:
        "Choose a password that meets every requirement shown below the password field.",
    };
  }

  if (passwordValue !== confirmPasswordValue) {
    return { error: "The passwords do not match." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signUp({
    email,
    password: passwordValue,
  });

  if (error) {
    return {
      error:
        "Unable to create an account with those details. Check the information and try again.",
    };
  }

  return {
    message:
      "If this address can be registered, a confirmation email has been sent. Confirm it to continue to your dashboard.",
  };
}

export async function logIn(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const emailValue = formData.get("email");
  const passwordValue = formData.get("password");

  if (typeof emailValue !== "string" || typeof passwordValue !== "string") {
    return { error: "Enter your email address and password." };
  }

  const email = emailValue.trim();
  if (!isEmail(email) || passwordValue.length === 0) {
    return { error: "Enter a valid email address and password." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: passwordValue,
  });

  if (error) {
    return {
      error:
        "Login failed. Check your email and password, and confirm your email before trying again.",
    };
  }

  redirect("/dashboard");
}

export async function logOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw new Error("Unable to log out. Please try again.");
  }

  redirect("/login");
}
