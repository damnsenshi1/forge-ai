/** Yeni projelerin modeli. Boşsa sunucunun varsayılanı kullanılır. */
import { storage } from "@/src/utils/storage";

const KEY = "forge_model";

export const getModel = () => storage.getItem(KEY, null) as Promise<string | null>;
export const saveModel = (key: string) => storage.setItem(KEY, key);
