import { describe, expect, it } from "vitest";
import { validateAuth } from "./auth-validate";

describe("validateAuth", () => {
  it("accepts a good registration", () => {
    expect(validateAuth({ username: "hq_yoto42", password: "12345678" }, "register")).toEqual({});
  });
  it("uses the server's codes for registration rules", () => {
    expect(validateAuth({ username: "ab", password: "1234567" }, "register")).toEqual({
      username: "invalid_username",
      password: "weak_password",
    });
    expect(validateAuth({ username: "миша", password: "12345678" }, "register").username).toBe("invalid_username");
    expect(validateAuth({ username: "a".repeat(21), password: "12345678" }, "register").username).toBe("invalid_username");
  });
  it("only requires non-empty fields on login (the server decides the rest)", () => {
    expect(validateAuth({ username: "ab", password: "1" }, "login")).toEqual({});
    expect(validateAuth({ username: " ", password: "" }, "login")).toEqual({ username: "required", password: "required" });
  });
  it("flags empty fields as required in both modes", () => {
    expect(validateAuth({ username: "", password: "" }, "register")).toEqual({ username: "required", password: "required" });
  });
});
