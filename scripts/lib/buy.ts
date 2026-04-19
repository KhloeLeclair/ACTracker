/** Unified "ways to buy" list. Merges bells prices from the spreadsheet's
 *  `Buy` column, Exchange Price/Currency (Poki at Paradise Planning,
 *  Nook Miles redemptions, etc.), and Nookipedia's structured `buy[]`
 *  array into one canonical list of BuyOption entries.
 *
 *  Stored on `item.data.buy` as `BuyOption[]`. Deduped by (currency, price).
 */

import { Currency, parseEnum } from "./enums";
import { toInt, toStr } from "./coerce";

export interface BuyOption {
	/** Integer code from the Currency enum in enums.ts. */
	currency: number;
	/** Asking price. Always a positive integer; "NFS" input is excluded. */
	price: number;
	/** Optional free-form note (e.g. "Nook Shopping Promotion", "Redd's"). */
	note?: string;
}

interface NookipediaBuyEntry {
	price?: number | string;
	currency?: string;
}

interface BuyInputs {
	/** Spreadsheet `Buy` column — always Bells when non-NFS/NA. */
	sheetBuy?: unknown;
	/** Spreadsheet `Exchange Price` column (paired with currency). */
	exchangePrice?: unknown;
	/** Spreadsheet `Exchange Currency` column. */
	exchangeCurrency?: unknown;
	/** Pre-parsed Nookipedia `buy[]` array. */
	nookipediaBuy?: NookipediaBuyEntry[] | null;
}

/** Merge sheet + Nookipedia "buy" data into one list.
 *
 *  Precedence: Nookipedia entries go in first (usually more complete);
 *  sheet entries fill in missing currencies. Duplicates (same currency +
 *  price) are collapsed. */
export function parseBuy(inputs: BuyInputs, context?: string): BuyOption[] {
	const out: BuyOption[] = [];
	const seen = new Set<string>();

	const push = (currency: number | null, price: number | null, note?: string | null) => {
		if (currency === null || price === null || price <= 0) return;
		const key = `${currency}|${price}`;
		if (seen.has(key)) return;
		seen.add(key);
		const entry: BuyOption = { currency, price };
		if (note) entry.note = note;
		out.push(entry);
	};

	for (const raw of inputs.nookipediaBuy ?? []) {
		const price = toInt(raw.price);
		const currency = parseEnum("Currency", raw.currency, context);
		push(currency, price);
	}

	const sheetPrice = toInt(inputs.sheetBuy);
	if (sheetPrice !== null && sheetPrice > 0) push(Currency.bells, sheetPrice);

	const exPrice = toInt(inputs.exchangePrice);
	if (exPrice !== null && exPrice > 0) {
		const exCurrency = parseEnum("Currency", inputs.exchangeCurrency, context);
		push(exCurrency, exPrice);
	}

	return out;
}

/** Pull the bells-denominated price out of a BuyOption list, if any.
 *  Some UI surfaces show "X bells" specifically; this saves callers from
 *  reimplementing the filter. */
export function bellsPriceFrom(buy: BuyOption[] | null | undefined): number | null {
	if (!buy) return null;
	const entry = buy.find((b) => b.currency === Currency.bells);
	return entry ? entry.price : null;
}
