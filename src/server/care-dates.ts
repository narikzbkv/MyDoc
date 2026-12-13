import { almaty } from './appointments';

/** Дата через N дней по Алматы (YYYY-MM-DD). */
export const addDays = (days: number) => almaty(Math.floor(Date.now() / 1000) + days * 86400).date;
