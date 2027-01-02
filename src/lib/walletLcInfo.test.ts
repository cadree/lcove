import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  EARNED_CREDIT_INFO_BODY,
  EARNED_CREDIT_INFO_TITLE,
  GENESIS_CREDIT_INFO_BODY,
  GENESIS_CREDIT_INFO_TITLE,
  LC_SPEND_PLACES,
  WALLET_LC_BODY,
  WALLET_LC_PARAGRAPHS,
  WALLET_LC_TITLE,
  lcSpendPlacesNamedInCopy,
} from "./walletLcInfo.ts";

const allCopy = [
  WALLET_LC_TITLE,
  WALLET_LC_BODY,
  GENESIS_CREDIT_INFO_TITLE,
  GENESIS_CREDIT_INFO_BODY,
  EARNED_CREDIT_INFO_TITLE,
  EARNED_CREDIT_INFO_BODY,
].join("\n");

describe("What is LC copy", () => {
  it("uses Cadre's barter meaning and says how LC is earned and spent", () => {
    assert.equal(WALLET_LC_TITLE, "What is LC?");
    assert.match(WALLET_LC_BODY, /barter exchange credit/);
    assert.match(WALLET_LC_BODY, /help someone without being paid in money/);
    assert.match(WALLET_LC_BODY, /pay you in LC/);
    assert.match(WALLET_LC_BODY, /spend that credit with someone else/);
    assert.match(WALLET_LC_BODY, /Send it to another person/);
    assert.match(WALLET_LC_BODY, /event tickets/);
    assert.match(WALLET_LC_BODY, /products or services in the store and mall/);
    assert.match(WALLET_LC_BODY, /priced in LC/);
  });

  it("does not claim LC is cash or that cashing out is available", () => {
    assert.match(WALLET_LC_BODY, /Cashing out is turned off/);
    assert.match(WALLET_LC_BODY, /LC is not cash/);
    assert.equal(/converts to \$/i.test(allCopy), false);
    assert.equal(/LC is money/i.test(allCopy), false);
    assert.equal(/Credits are money/i.test(allCopy), false);
    assert.equal(/withdraw|payout|paid out/i.test(WALLET_LC_BODY), false);
  });

  it("only names spend places that accept LC today, and does not claim project help or tips", () => {
    const named = lcSpendPlacesNamedInCopy().map((place) => place.id);
    assert.deepEqual(named, ["transfer", "event-tickets", "store-mall"]);
    assert.equal(/project/i.test(WALLET_LC_BODY), false);
    assert.equal(/tip/i.test(WALLET_LC_BODY), false);
    const projects = LC_SPEND_PLACES.find((place) => place.id === "projects");
    const cashOut = LC_SPEND_PLACES.find((place) => place.id === "cash-out");
    const tips = LC_SPEND_PLACES.find((place) => place.id === "stream-tips");
    assert.equal(projects?.available, "no");
    assert.equal(cashOut?.available, "no");
    assert.equal(tips?.available, "web-android");
  });

  it("has no decorative emoji", () => {
    assert.equal(/\p{Extended_Pictographic}/u.test(allCopy), false);
  });

  it("keeps the explainer to three short paragraphs", () => {
    assert.equal(WALLET_LC_PARAGRAPHS.length, 3);
    for (const paragraph of WALLET_LC_PARAGRAPHS) {
      assert.ok(paragraph.split(/\s+/).length <= 50, paragraph);
    }
  });
});

describe("Genesis and Earned info copy", () => {
  it("describes Genesis as starter credit that burns on send and cannot be cashed out", () => {
    assert.equal(GENESIS_CREDIT_INFO_TITLE, "Genesis Credit");
    assert.match(GENESIS_CREDIT_INFO_BODY, /Starter credit/);
    assert.match(GENESIS_CREDIT_INFO_BODY, /new members/);
    assert.match(GENESIS_CREDIT_INFO_BODY, /spent first/);
    assert.match(GENESIS_CREDIT_INFO_BODY, /burned/);
    assert.match(GENESIS_CREDIT_INFO_BODY, /Earned Credit/);
    assert.match(GENESIS_CREDIT_INFO_BODY, /cannot be cashed out/i);
  });

  it("describes Earned as contribution-backed and spendable, without offering a payout", () => {
    assert.equal(EARNED_CREDIT_INFO_TITLE, "Earned Credit");
    assert.match(EARNED_CREDIT_INFO_BODY, /Contribution-backed/);
    assert.match(EARNED_CREDIT_INFO_BODY, /verified contributions/);
    assert.match(EARNED_CREDIT_INFO_BODY, /send it and spend it/);
    assert.match(EARNED_CREDIT_INFO_BODY, /Cashing out is turned off/);
    assert.equal(/withdraw|paid out|payout/i.test(EARNED_CREDIT_INFO_BODY), false);
  });
});

describe("Wallet info buttons use a tap sheet, not a hover tooltip", () => {
  const card = readFileSync(new URL("../components/credits/CreditBalanceCard.tsx", import.meta.url), "utf8");
  const wallet = readFileSync(new URL("../pages/Wallet.tsx", import.meta.url), "utf8");

  it("opens Genesis and Earned explanations from a labeled 44px button into a sheet", () => {
    assert.match(card, /data-testid=\{isGenesis \? "genesis-credit-info" : "earned-credit-info"\}/);
    assert.match(card, /aria-label=\{`About \$\{infoTitle\}`\}/);
    assert.match(card, /type="button"/);
    assert.match(card, /h-11 w-11/);
    assert.match(card, /onClick=\{\(\) => setInfoOpen\(true\)\}/);
    assert.match(card, /<Sheet /);
    assert.match(card, /<SheetContent[\s\S]*?side="bottom"/);
    assert.match(card, /GENESIS_CREDIT_INFO_BODY/);
    assert.match(card, /EARNED_CREDIT_INFO_BODY/);
    assert.equal(/TooltipTrigger/.test(card), false);
  });

  it("shows the What is LC explainer on the wallet page", () => {
    assert.match(wallet, /data-testid="what-is-lc"/);
    assert.match(wallet, /WALLET_LC_TITLE/);
    assert.match(wallet, /WALLET_LC_PARAGRAPHS/);
  });
});
