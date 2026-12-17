export function isValidPassword(password) {
  return (
    typeof password === "string" &&
    password.length >= 8 &&
    password.length <= 128 &&
    Buffer.byteLength(password, "utf8") <= 72
  );
}
