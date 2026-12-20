import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PasswordInput } from "./password-input";

describe("PasswordInput", () => {
  it("shows and hides what was typed, without submitting the form or losing the text", () => {
    const submit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={submit}>
        <PasswordInput aria-label="Şifrə" showLabel="Göstər" hideLabel="Gizlət" />
      </form>,
    );
    const field = screen.getByLabelText("Şifrə");
    fireEvent.change(field, { target: { value: "typed-text" } });
    expect(field).toHaveProperty("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Göstər" }));
    expect(field).toHaveProperty("type", "text");
    expect(field).toHaveProperty("value", "typed-text");

    fireEvent.click(screen.getByRole("button", { name: "Gizlət" }));
    expect(field).toHaveProperty("type", "password");
    expect(submit).not.toHaveBeenCalled();
  });
});
