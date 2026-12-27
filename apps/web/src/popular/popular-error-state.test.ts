// @vitest-environment jsdom
import { createElement, type ComponentProps, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";

// Spec 0010 AC-5: the error state the /popular error boundary shows when a
// server render fails. next-intl and the English messages are real; the
// back button (router bound) is the mocked boundary.

vi.mock("@/components/back-button", () => ({ BackButton: () => null }));

const { PopularErrorState } = await import("./popular-error-state");
const { default: PopularError } = await import("../app/[locale]/popular/error");

const withIntl = (child: ReactNode) =>
  createElement(
    NextIntlClientProvider,
    { locale: "en", messages: en } as ComponentProps<typeof NextIntlClientProvider>,
    child,
  );

afterEach(cleanup);

describe("PopularErrorState", () => {
  it("shows the page title, the shared error title, and the popular error text (AC-5)", () => {
    render(withIntl(createElement(PopularErrorState, { onRetry: vi.fn() })));

    expect(screen.getByRole("heading", { level: 1, name: en.popular.title })).toBeTruthy();
    expect(screen.getByText(en.common.somethingWentWrong)).toBeTruthy();
    expect(screen.getByText(en.popular.errorDescription)).toBeTruthy();
  });

  it("offers a Retry button that calls onRetry once per press (AC-5)", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(withIntl(createElement(PopularErrorState, { onRetry })));

    await user.click(screen.getByRole("button", { name: en.common.retry }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("lets a keyboard user reach and press Retry", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(withIntl(createElement(PopularErrorState, { onRetry })));

    await user.tab();
    await user.keyboard("{Enter}");

    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("the /popular error boundary", () => {
  it("wires Next's retry to the Retry button so the segment renders again (AC-5)", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    const error = Object.assign(new Error("fetch failed"), { digest: "123" });
    render(withIntl(createElement(PopularError, { error, retry })));

    await user.click(screen.getByRole("button", { name: en.common.retry }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("never shows the raw error message to the visitor", () => {
    const error = Object.assign(new Error("secret upstream detail"), { digest: "123" });
    render(withIntl(createElement(PopularError, { error, retry: vi.fn() })));

    expect(screen.queryByText(/secret upstream detail/)).toBeNull();
  });
});
