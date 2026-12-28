import { expect, it } from "vitest";
import { readJson } from "./server";

const send = (type: string | null) =>
  readJson(
    new Request("https://jeparla.test/api/auth/login", {
      method: "POST",
      headers: type ? { "Content-Type": type } : {},
      body: new TextEncoder().encode('{"login":"a","password":"b"}'),
    }),
  );

it("reads JSON sent as JSON", async () => {
  for (const type of ["application/json", "application/json; charset=utf-8", "Application/JSON"])
    expect(await send(type), type).toEqual({ login: "a", password: "b" });
});

it("takes nothing a form on another site can send without asking first", async () => {
  for (const type of [
    "text/plain",
    "application/x-www-form-urlencoded",
    "multipart/form-data",
    null,
  ])
    expect(await send(type), String(type)).toBeNull();
});
