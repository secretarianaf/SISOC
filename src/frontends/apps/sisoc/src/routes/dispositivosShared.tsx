import { internal, record, text } from "./cdfFrame";
import type { Favorites } from "./cdfFilters";

export const favoritesValid = (v: unknown): v is Favorites => record(v) && text(v.section) && internal(v.url) && internal(v.detail_url_template);

/** Link to the Mapa de dispositivos focused on one dispositivo. */
export const mapLink = (mapUrl: string, id: number) => `${mapUrl}${mapUrl.includes("?") ? "&" : "?"}dispositivo=${id}`;
