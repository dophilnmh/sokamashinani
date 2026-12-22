import { accountCanSignIn } from "./access-policy.mjs";
import { USER_ROLES } from "./roles.js";

export function getLoginErrorCode(user, passwordMatches) {
  if (!user || !Object.values(USER_ROLES).includes(user.role) || !passwordMatches) {
    return "credentials";
  }
  if (user.accountStatus === "suspended") return "account_suspended";
  if (!user.emailVerifiedAt) return "email_unverified";
  if (!accountCanSignIn(user)) return "account_inactive";
  return null;
}

export function getLoginErrorMessage(result) {
  if (result?.error === "CredentialsSignin") {
    switch (result.code) {
      case "credentials":
        return "Invalid email or password.";
      case "account_suspended":
        return "Your account has been suspended. Contact an administrator.";
      case "email_unverified":
        return "Verify your email address before signing in.";
      case "account_inactive":
        return "Your account is not active. Contact an administrator.";
      default:
        return "Sign in failed. Please try again.";
    }
  }
  return "Unable to sign in due to a server or connection error. Please try again.";
}
