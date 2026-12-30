import { count } from "./coreCommon";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export const papeleraId = (value: unknown): value is number | string =>
  count(value) || (typeof value === "string" && uuid.test(value));

export const papeleraPathId = (value: string) => /^[0-9]+$/.test(value) || uuid.test(value);
