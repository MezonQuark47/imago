import { shared } from "./shared.ts";

export type Panel = "cart" | "news" | "search" | "wallet";

/** Which panel is open over the page, if any. */
export const panel = shared<Panel | undefined>(undefined);
