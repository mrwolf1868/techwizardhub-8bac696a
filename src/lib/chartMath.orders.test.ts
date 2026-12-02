import { describe, expect, it } from "vitest";
import { accountSummary, orderSide, pendingPriceError } from "./chartMath";

describe("pending orders", () => {
  const bid = 99.97, ask = 100.03;
  it("needs a Buy Limit below the buy price and a Buy Stop above it", () => {
    expect(pendingPriceError("buy_limit", 99, bid, ask)).toBeNull();
    expect(pendingPriceError("buy_limit", 101, bid, ask)).not.toBeNull();
    expect(pendingPriceError("buy_stop", 101, bid, ask)).toBeNull();
    expect(pendingPriceError("buy_stop", 99, bid, ask)).not.toBeNull();
  });
  it("needs a Sell Limit above the sell price and a Sell Stop below it", () => {
    expect(pendingPriceError("sell_limit", 101, bid, ask)).toBeNull();
    expect(pendingPriceError("sell_limit", 99, bid, ask)).not.toBeNull();
    expect(pendingPriceError("sell_stop", 99, bid, ask)).toBeNull();
    expect(pendingPriceError("sell_stop", 101, bid, ask)).not.toBeNull();
  });
  it("reads the direction from the order type", () => {
    expect(orderSide("buy_stop")).toBe("buy");
    expect(orderSide("sell_limit")).toBe("sell");
    expect(orderSide("market")).toBeNull();
  });
});

describe("account summary", () => {
  it("adds held margin back into equity and leaves the rest as free margin", () => {
    const a = accountSummary(500, 1000, 200, -100);
    expect(a.equity).toBe(1600);
    expect(a.freeMargin).toBe(400);
    expect(a.marginLevel).toBe(160);
  });
  it("has no margin level without open trades", () => {
    expect(accountSummary(500, 0, 0, 0).marginLevel).toBeNull();
  });
});
