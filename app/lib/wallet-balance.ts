import { cache } from "react";
import { getWalletBalance } from "./wallet";

/**
 * Saldo wallet (IDR), dibaca paling banyak sekali per request. Layout dan
 * halaman bisa sama-sama memanggilnya tanpa menambah query ke pool yang kecil.
 */
export const getRequestBalance = cache((userId: string) => getWalletBalance(userId));
