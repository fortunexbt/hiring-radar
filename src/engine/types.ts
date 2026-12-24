import type { Family } from './functions.ts';

export type Stage = 'pre_seed' | 'seed' | 'series_a';

export interface Round {
  id: string;
  key: string; // company, shared by a company's rounds
  company: string;
  ticker: string | null;
  stage: Stage | null;
  stage_text: string;
  amount_usd: number | null;
  amount_text: string;
  date: string; // YYYY-MM-DD, or YYYY-MM when the source gives only the month
  investors: string[];
  investors_more: number;
  source_url: string;
}

export interface Posting {
  title: string;
  family: Family;
  location: string;
  posted: string | null; // YYYY-MM-DD, as the board reports it
  url: string;
}

export interface Pay {
  low: number;
  high: number;
  currency: string;
  per: 'year' | 'month' | 'hour';
}
/** An opening as the hourly run reads it. */
export interface Job {
  title: string;
  family: Family;
  place: string;
  posted: string | null; // the day the board says it went up
  url: string;
  remote: boolean;
  pay: Pay | null;
}
